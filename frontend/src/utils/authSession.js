const AUTH_CHANNEL_NAME = "dhanamitra-auth";
const AUTH_STORAGE_KEY = "dhanamitra-auth-event";

let activeExpectedUserId = null;
let onSessionChangedHandler = null;

export function setExpectedUserId(userId) {
  activeExpectedUserId = userId || null;
}

export function setSessionChangedHandler(handler) {
  onSessionChangedHandler = handler;
}

export function broadcastAuthEvent(type, userId = null) {
  const payload = { type, userId, ts: Date.now() };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel failures
  }
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage failures
  }
}

export function subscribeAuthEvents(callback) {
  let channel = null;
  const onStorage = (event) => {
    if (event.key === AUTH_STORAGE_KEY && event.newValue) {
      callback();
    }
  };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.onmessage = () => callback();
    }
  } catch {
    channel = null;
  }
  window.addEventListener("storage", onStorage);
  return () => {
    if (channel) channel.close();
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Wrapper around fetch that:
 *  - always sends cookies (credentials: "include")
 *  - attaches X-Expected-User-Id on write requests so the server rejects stale-tab writes
 *  - triggers a session recheck if the server returns 409 SESSION_USER_MISMATCH
 */
export async function apiFetch(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const isWrite = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  const headers = new Headers(options.headers || {});
  if (isWrite && activeExpectedUserId && !headers.has("X-Expected-User-Id")) {
    headers.set("X-Expected-User-Id", activeExpectedUserId);
  }

  const res = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

  if (res.status === 409) {
    try {
      const clone = await res.clone().json();
      if (clone?.code === "SESSION_USER_MISMATCH") {
        onSessionChangedHandler?.(clone.currentUser || null);
      }
    } catch {
      // ignore non-JSON 409
    }
  }

  return res;
}
