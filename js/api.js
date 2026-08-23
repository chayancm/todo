/*
 * Put the deployed Apps Script /exec URL here.
 */
export const APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbxAuFC-jKZ2zkMzz12cilHtWUHSxUi0fhSOH_NgIOajxN4QWoY5ZOi5yoG8yd9ztnF-cw/exec";

function hasUrl() {
  return APPS_SCRIPT_URL && !APPS_SCRIPT_URL.includes("PASTE_YOUR");
}

export function pushUser(user, setStatus, done) {
  if (!hasUrl()) {
    setStatus("Local");
    done?.();
    return;
  }

  setStatus("Saving…");

  fetch(APPS_SCRIPT_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      action: "save",
      user: {
        id: user.id,
        name: user.name,
        createdAt: user.createdAt,
      },
      tasks: user.tasks,
      days: user.days,
    }),
  })
    .then(() => {
      setStatus("Saved");
      setTimeout(() => setStatus("Local"), 1500);
      done?.();
    })
    .catch(() => setStatus("Offline"));
}

export function pullUser(user, setStatus, onData) {
  if (!hasUrl()) {
    setStatus("Local");
    return;
  }

  setStatus("Loading…");
  const callback = `daily_${Date.now()}`;

  window[callback] = (data) => {
    try {
      if (!data.ok) throw new Error(data.error || "Sync failed");
      onData(data);
      setStatus("Synced");
      setTimeout(() => setStatus("Local"), 1500);
    } catch {
      setStatus("Error");
    } finally {
      delete window[callback];
      script.remove();
    }
  };

  const script = document.createElement("script");
  script.src = `${APPS_SCRIPT_URL}?action=read&userId=${encodeURIComponent(user.id)}&callback=${callback}`;
  script.onerror = () => {
    delete window[callback];
    script.remove();
    setStatus("Error");
  };
  document.body.appendChild(script);
}
