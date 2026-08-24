/*
 * Put the deployed Apps Script /exec URL here.
 */
export const APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbwqcIyECzjB_fRvTtyUKXNH4nvoHKuf7K28M911tFpst-2OLIQy0Miq7knbfRrszK5QBA/exec";

function hasUrl() {
  return APPS_SCRIPT_URL && !APPS_SCRIPT_URL.includes("PASTE_YOUR");
}

function countDays(days) {
  return Object.values(days || {}).reduce(
    (sum, tasksForDay) => sum + Object.keys(tasksForDay || {}).length,
    0,
  );
}

/*
 * Apps Script web apps deployed as "Anyone" don't send CORS headers, so a
 * normal cross-origin fetch() can't read the response body for POST. The
 * browser still delivers the request with mode:"no-cors", but the response
 * is opaque — we only learn whether the network request itself succeeded,
 * not whether the server actually wrote the data.
 *
 * To get a real confirmation, we follow every push with a read (which DOES
 * work cross-origin, via a JSONP <script> tag) and compare what came back
 * against what we sent.
 */
export function pushUser(user, { onStatus, onDone, onError } = {}) {
  const status = onStatus || (() => {});

  if (!hasUrl()) {
    status("Local only");
    onDone?.({ verified: false, reason: "no-backend-configured" });
    return;
  }

  status("Sending to cloud…");

  const tasksSent = user.tasks.length;
  const daysSent = countDays(user.days);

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
      status("Verifying…");

      readFromServer_(user.id)
        .then((data) => {
          if (!data.ok || !data.found) {
            status("Sync unconfirmed");
            onDone?.({ verified: false, reason: "not-found-after-save" });
            return;
          }

          const verified =
            data.tasks.length === tasksSent && countDays(data.days) === daysSent;

          if (verified) {
            status("Synced");
            onDone?.({ verified: true, data });
          } else {
            status("Sync unconfirmed");
            onDone?.({ verified: false, reason: "mismatch", data });
          }
        })
        .catch(() => {
          status("Sync unconfirmed");
          onDone?.({ verified: false, reason: "verify-failed" });
        });
    })
    .catch(() => {
      status("Sync failed — offline?");
      onError?.("network-error");
      onDone?.({ verified: false, reason: "network-error" });
    });
}

const READ_TIMEOUT_MS = 15000;

/*
 * If Apps Script returns an error page the <script> still loads fine, so
 * onerror never fires and the callback never runs. Without a timer the
 * promise would hang forever and the UI would sit on "Loading from cloud…".
 */
function readFromServer_(userId) {
  return new Promise((resolve, reject) => {
    const callback = `daily_${Date.now()}_${Math.random().toString(36).slice(2)}`;

    let timer = null;

    const cleanup = () => {
      clearTimeout(timer);
      delete window[callback];
      script.remove();
    };

    window[callback] = (data) => {
      cleanup();
      resolve(data);
    };

    const script = document.createElement("script");
    script.src = `${APPS_SCRIPT_URL}?action=read&userId=${encodeURIComponent(userId)}&callback=${callback}`;
    script.onerror = () => {
      cleanup();
      reject(new Error("script-load-failed"));
    };

    timer = setTimeout(() => {
      cleanup();
      reject(new Error("timeout"));
    }, READ_TIMEOUT_MS);

    document.body.appendChild(script);
  });
}

export function pullUser(user, { onStatus, onData, onError } = {}) {
  const status = onStatus || (() => {});

  if (!hasUrl()) {
    status("Local only");
    onData?.(null);
    return;
  }

  status("Loading from cloud…");

  readFromServer_(user.id)
    .then((data) => {
      if (!data.ok) {
        status("Cloud error");
        onError?.(data.error?.message || "unknown-error");
        onData?.(null);
        return;
      }

      onData?.(data);
    })
    .catch(() => {
      status("Offline — showing local data");
      onError?.("network-error");
      onData?.(null);
    });
}
