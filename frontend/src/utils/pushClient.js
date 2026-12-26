export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function getNotificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

export async function getExistingSubscription() {
  if (!isPushSupported()) return null;
  const registration = await registerServiceWorker();
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

export async function subscribeToPush(apiBase = "") {
  if (!isPushSupported()) {
    throw new Error("Push notifications are not supported in this browser.");
  }

  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission === "denied") {
    const err = new Error(
      "Notifications are blocked. Allow notifications in your browser or phone settings to receive reminders.",
    );
    err.code = "PERMISSION_DENIED";
    throw err;
  }
  if (permission !== "granted") {
    throw new Error("Notification permission was not granted.");
  }

  const registration = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
  const keyRes = await fetch(`${apiBase}/api/push/public-key`, {
    credentials: "include",
  });
  if (!keyRes.ok) {
    throw new Error("Could not fetch server push key.");
  }
  const { publicKey } = await keyRes.json();

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const subRes = await fetch(`${apiBase}/api/push/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ subscription }),
  });

  if (!subRes.ok) {
    const data = await subRes.json().catch(() => ({}));
    throw new Error(data.error || "Could not save push subscription on server.");
  }

  return subscription;
}
