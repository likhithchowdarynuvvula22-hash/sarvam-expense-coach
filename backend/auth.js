import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "dm_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashSessionToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function timingSafeEqualString(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function parseCookies(cookieHeader = "") {
  const cookies = {};
  for (const part of String(cookieHeader).split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) cookies[key] = val;
  }
  return cookies;
}

export function setSessionCookie(req, res, token) {
  const isProd = process.env.NODE_ENV === "production";
  const secure = isProd || Boolean(req?.secure);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
}

export function clearSessionCookie(req, res) {
  const isProd = process.env.NODE_ENV === "production";
  const secure = isProd || Boolean(req?.secure);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
  });
}

export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
  ).run(tokenHash, userId, expiresAt, now.toISOString());
  return { token, expiresAt };
}

export function getUserFromSessionToken(db, token) {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.created_at,
  };
}

export function revokeSession(db, token) {
  if (!token) return;
  const tokenHash = hashSessionToken(token);
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
}

/**
 * Limits repeated failed login attempts per IP + email key.
 */
export function createAuthAttemptLimiter({ maxAttempts = 5, windowMs = 15 * 60_000 } = {}) {
  const failures = new Map();

  function keyOf(req, identifier = "") {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    return `${ip}:${String(identifier).trim().toLowerCase()}`;
  }

  return {
    check(req, res, identifier = "") {
      const key = keyOf(req, identifier);
      const now = Date.now();
      const recent = (failures.get(key) || []).filter((ts) => now - ts < windowMs);
      failures.set(key, recent);
      if (recent.length >= maxAttempts) {
        const retryAfter = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
        res.set("Retry-After", String(retryAfter));
        res.status(429).json({
          error: `Too many failed attempts. Please wait ${Math.ceil(retryAfter / 60)} min and try again.`,
        });
        return false;
      }
      return true;
    },
    recordFailure(req, identifier = "") {
      const key = keyOf(req, identifier);
      const now = Date.now();
      const recent = (failures.get(key) || []).filter((ts) => now - ts < windowMs);
      recent.push(now);
      failures.set(key, recent);
    },
    clear(req, identifier = "") {
      failures.delete(keyOf(req, identifier));
    },
  };
}
