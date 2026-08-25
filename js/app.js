import { pullUser, pushUser } from "./api.js";
import { saveCurrentUser } from "./storage.js";
import { markChanged, isAheadOfServer } from "./state.js";
import { initUser, setupUserUI } from "./user.js";
import { formatDate, todayKey, formatRelativeTime, escapeHTML } from "./utils.js";
import {
  pruneEmptyDays, archivedTasks, newTaskId, scheduleLabel, ensureOrders,
  touchTask, parseDeadline, describeDeadline,
} from "./task.js";
import { mergeTasks, mergeDays, purgeTombstones } from "./merge.js";
import { renderDay } from "./views/day.js";
import { renderHistory } from "./views/history.js";
import { renderInsights } from "./views/insights.js";
import { currentStreak } from "./streak.js";
import { exportJSON, exportCSV } from "./export.js";

let user = null;
let viewedDate = todayKey();
let activeTab = "today";
let syncTimer = null;

function classifyStatus(text) {
  const lower = text.toLowerCase();
  if (lower.includes("pending") || lower.includes("syncing") || lower.includes("sending") || lower.includes("verifying") || lower.includes("loading")) return "pending";
  if (lower.includes("could not") || lower.includes("error") || lower.includes("fail") || lower.includes("offline") || lower.includes("unconfirmed")) return "error";
  if (lower.includes("synced")) return "ok";
  return "idle";
}

const status = (text) => {
  const kind = classifyStatus(text);

  ["syncStatus", "mobileSyncStatus"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  });

  ["syncDot", "mobileSyncDot"].forEach((id) => {
    const dot = document.getElementById(id);
    if (!dot) return;
    dot.classList.remove("dot-ok", "dot-pending", "dot-error", "dot-idle");
    dot.classList.add(`dot-${kind}`);
  });
};

function updateSyncMeta() {
  const label = user?.syncedAt ? `Last synced ${formatRelativeTime(user.syncedAt)}` : "Never synced";

  ["syncMeta", "mobileSyncMeta"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = label;
  });
}

setInterval(updateSyncMeta, 30000);

const toast = (message) => {
  const t = document.getElementById("toast");
  t.textContent = message;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 1800);
};

/*
 * Undo is a stack, not a single slot: deleting two things quickly used to
 * make the first one unrecoverable because the second toast replaced it.
 */
const undoStack = [];
let undoTimer = null;

function pushUndo(message, restore) {
  undoStack.push({ message, restore });
  showUndoToast();
}

function showUndoToast() {
  const t = document.getElementById("toast");
  clearTimeout(undoTimer);

  if (!undoStack.length) {
    t.classList.remove("show");
    return;
  }

  const top = undoStack[undoStack.length - 1];
  const suffix = undoStack.length > 1 ? ` (${undoStack.length})` : "";

  t.innerHTML = `${escapeHTML(top.message)}${suffix} <button type="button" id="toastUndoBtn">Undo</button>`;
  t.classList.add("show");

  document.getElementById("toastUndoBtn").onclick = () => {
    undoStack.pop().restore();
    showUndoToast();
  };

  undoTimer = setTimeout(() => {
    undoStack.length = 0;
    t.classList.remove("show");
  }, 6000);
}

/*
 * Promise-based confirm sheet. window.confirm() is blocking, unstyled and
 * suppressible in some mobile browsers, which is no good for the one action
 * in the app that throws away history.
 */
function confirmAction({ title, body, okLabel = "Delete" }) {
  return new Promise((resolve) => {
    const sheet = document.getElementById("confirmSheet");
    const ok = document.getElementById("confirmOk");
    const cancel = document.getElementById("confirmCancel");

    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmBody").textContent = body;
    ok.textContent = okLabel;

    const close = (answer) => {
      sheet.classList.add("hidden");
      ok.onclick = null;
      cancel.onclick = null;
      sheet.onclick = null;
      document.removeEventListener("keydown", onKey);
      resolve(answer);
    };

    const onKey = (e) => {
      if (e.key === "Escape") close(false);
    };

    ok.onclick = () => close(true);
    cancel.onclick = () => close(false);
    sheet.onclick = (e) => {
      if (e.target === sheet) close(false);
    };

    document.addEventListener("keydown", onKey);

    sheet.classList.remove("hidden");
    cancel.focus();
  });
}

function showApp() {
  document.getElementById("profileGate").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  document.getElementById("mobileNav").classList.remove("hidden");
  document.getElementById("userName").textContent = user.name;
}

function save() {
  markChanged(user);
  saveCurrentUser(user);

  clearTimeout(syncTimer);
  status("Saved locally — syncing…");

  syncTimer = setTimeout(pushToServer, 900);
}

/*
 * Tracked so a pull that lands mid-push can't adopt server data that the
 * in-flight push is about to make stale.
 */
let pushInFlight = false;

/*
 * The push used to finish with `user.syncedAt = user.updatedAt`, reading
 * updatedAt fresh at that moment. Any edit made while the request was in
 * flight had already bumped updatedAt, so those edits got stamped as synced
 * without ever reaching the server. isAheadOfServer() then said "in sync",
 * the next pull adopted the older server copy, and the new task vanished.
 *
 * Snapshotting updatedAt before the request and only trusting it if nothing
 * changed in the meantime fixes that; anything that did change re-queues.
 */
function pushToServer() {
  if (pushInFlight) return;

  const snapshot = user.updatedAt;
  pushInFlight = true;

  pushUser(user, {
    onStatus: status,
    onDone: ({ verified }) => {
      pushInFlight = false;

      const changedDuringPush = user.updatedAt !== snapshot;

      if (verified && !changedDuringPush) {
        user.syncedAt = snapshot;
        saveCurrentUser(user);
        updateSyncMeta();
        return;
      }

      if (changedDuringPush) {
        status("More local changes — sending to cloud…");
        clearTimeout(syncTimer);
        syncTimer = setTimeout(pushToServer, 600);
      }
    },
  });
}

/*
 * Decides what to do with data pulled from the server:
 * - nothing there yet for this user → push local data up
 * - local has unsynced edits (made since the last confirmed sync) → don't
 *   clobber them, push local up instead
 * - otherwise the server is authoritative → adopt it
 */
function reconcile(data) {
  if (!data) return;

  if (pushInFlight) {
    status("Local changes pending — sending to cloud…");
    return;
  }

  if (!data.found) {
    status("New to cloud — sending local data…");
    pushToServer();
    return;
  }

  /*
   * Merge, never adopt. "Whoever synced last wins the account" is what let a
   * second device that was a few days behind wipe out everything created on
   * the first. Conflicts are now resolved per task and per day entry, so the
   * worst a stale device can do is lose an argument about a row it knows.
   */
  const wasAhead = isAheadOfServer(user); // captured before syncedAt is rewritten
  const before = JSON.stringify({ t: user.tasks, d: user.days });

  user.tasks = purgeTombstones(mergeTasks(user.tasks, data.tasks || []));
  user.days = mergeDays(user.days, data.days || {});

  ensureOrders(user);
  pruneEmptyDays(user);

  const localDiffers = JSON.stringify({ t: user.tasks, d: user.days }) !== before;

  user.syncedAt = data.updatedAt || new Date().toISOString();
  saveCurrentUser(user);

  updateSyncMeta();
  renderAll();

  /*
   * The merge can produce something neither side had — local rows the server
   * has never seen, plus whatever it just sent us. If so this device is now
   * the most complete copy and owes the server a push.
   */
  const serverIds = new Set((data.tasks || []).map((t) => t.id));
  const hasUnsentRows = user.tasks.some((t) => !serverIds.has(t.id));

  if (wasAhead || (localDiffers && hasUnsentRows)) {
    markChanged(user);
    saveCurrentUser(user);
    status("Merging local changes into cloud…");
    pushToServer();
    return;
  }

  status("Synced");
}

function renderAll() {
  showApp();

  const isToday = viewedDate === todayKey();

  document.getElementById("dateLabel").textContent = isToday
    ? formatDate(viewedDate)
    : `Viewing ${formatDate(viewedDate)}`;

  // This bar exists in the markup but nothing ever unhid it, so there was no
  // visible way back to today after opening a day from History.
  const context = document.getElementById("dateContext");
  context.classList.toggle("hidden", isToday || activeTab !== "today");
  document.getElementById("viewingDate").textContent = isToday ? "" : formatDate(viewedDate);

  document.getElementById("streak").textContent = currentStreak(user);
  document.getElementById("archiveCount").textContent = archivedTasks(user).length;

  if (activeTab === "today") renderDay(user, viewedDate, { save, deleteTask, archiveTask, toast });
  if (activeTab === "history") renderHistory(user, openDate);
  if (activeTab === "insights") renderInsights(user, { archiveTask });
}

function archiveTask(id) {
  const task = user.tasks.find((t) => t.id === id);
  if (!task || task.active === false) return;

  task.active = false;
  task.archivedAt = new Date().toISOString();
  touchTask(task);

  save();
  renderAll();

  pushUndo("Task archived", () => {
    task.active = true;
    delete task.archivedAt;
    touchTask(task);
    save();
    renderAll();
  });
}

function restoreTask(id) {
  const task = user.tasks.find((t) => t.id === id);
  if (!task) return;

  task.active = true;
  delete task.archivedAt;
  touchTask(task);

  save();
  renderAll();
  renderArchive();
  toast("Task restored");
}

async function deleteTask(id) {
  const task = user.tasks.find((t) => t.id === id);
  if (!task) return;

  const historyCount = Object.values(user.days).filter((day) => id in day).length;

  const confirmed = await confirmAction({
    title: `Delete "${task.title}"?`,
    body: historyCount
      ? `It disappears from every day, including the ${historyCount} day${historyCount === 1 ? "" : "s"} it already has history on, and from your other devices. Archiving keeps it out of your list without hiding the history.`
      : "It disappears from your list and from your other devices. Archiving keeps it instead.",
    okLabel: "Delete task",
  });

  if (!confirmed) return;

  /*
   * Deletion is a tombstone, not a splice. Dropping the row outright means
   * every other device sees only an absence, which is indistinguishable from
   * "never heard of it" — so it would helpfully sync the task back. The
   * tombstone is what makes the delete stick, and it's dropped for real after
   * 90 days by purgeTombstones().
   */
  task.deletedAt = new Date().toISOString();
  touchTask(task);

  save();
  renderAll();
  renderArchive();

  pushUndo("Task deleted", () => {
    delete task.deletedAt;
    touchTask(task);
    save();
    renderAll();
    renderArchive();
  });
}

function renderArchive() {
  const list = document.getElementById("archiveList");
  if (!list) return;

  const archived = archivedTasks(user);

  if (!archived.length) {
    list.innerHTML = `<p class="muted-note">Nothing archived. Archiving keeps a task's history while taking it off your daily list.</p>`;
    return;
  }

  list.innerHTML = archived.map((t) => `
    <div class="archive-row">
      <div>
        <span>${escapeHTML(t.title)}</span>
        <small>${escapeHTML(scheduleLabel(t))}${t.category ? ` · ${escapeHTML(t.category)}` : ""}</small>
      </div>
      <button type="button" class="link-button" data-restore="${escapeHTML(t.id)}">Restore</button>
      <button type="button" class="link-button danger" data-purge="${escapeHTML(t.id)}">Delete</button>
    </div>
  `).join("");

  list.querySelectorAll("[data-restore]").forEach((b) => (b.onclick = () => restoreTask(b.dataset.restore)));
  list.querySelectorAll("[data-purge]").forEach((b) => (b.onclick = () => deleteTask(b.dataset.purge)));
}

function switchTab(tab) {
  activeTab = tab;

  document.querySelectorAll(".tab").forEach((s) => s.classList.add("hidden"));
  document.getElementById(`${tab}Tab`).classList.remove("hidden");

  document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.getElementById("pageTitle").textContent = tab[0].toUpperCase() + tab.slice(1);

  renderAll();
}

function openDate(date) {
  viewedDate = date;
  activeTab = "today";

  document.querySelectorAll(".tab").forEach((s) => s.classList.add("hidden"));
  document.getElementById("todayTab").classList.remove("hidden");

  document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === "today"));
  document.getElementById("pageTitle").textContent = "Today";

  renderAll();

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetUser(nextUser) {
  user = nextUser;
  viewedDate = todayKey();
  activeTab = "today";
  prepareUser();
  renderAll();
  bootstrapSync();
}

/*
 * A user created before v5 won't have updatedAt/syncedAt yet — treat them
 * as freshly changed so the first sync pushes their existing local data
 * instead of silently comparing against nothing.
 */
function ensureSyncFields(u) {
  if (!u.updatedAt) u.updatedAt = u.createdAt || new Date().toISOString();
  if (u.syncedAt === undefined) u.syncedAt = null;
}

function prepareUser() {
  ensureSyncFields(user);

  // Clears the "false" entries older builds wrote for every task on every
  // date they rendered. Absent already means not done. ensureOrders gives
  // every task a distinct order so drag-to-reorder has something stable to
  // permute — previously most tasks had no order at all.
  const before = user.tasks.length;
  user.tasks = purgeTombstones(user.tasks);

  const cleaned = pruneEmptyDays(user);
  const ordered = ensureOrders(user);

  if (cleaned || ordered || user.tasks.length !== before) {
    markChanged(user);
    saveCurrentUser(user);
  }
}

function bootstrapSync() {
  status(isAheadOfServer(user) ? "Local changes pending" : "Local");
  updateSyncMeta();

  pullUser(user, { onStatus: status, onData: reconcile });
}

function selectedWeekdays() {
  return Array.from(document.querySelectorAll("[data-weekday]:checked")).map((el) => Number(el.dataset.weekday));
}

function addTask(e) {
  e.preventDefault();

  const title = document.getElementById("taskInput").value.trim();
  if (!title) return;

  const category = document.getElementById("taskCategory").value.trim() || null;
  const mode = document.querySelector("[name=scheduleMode]:checked").value;

  /*
   * One-time tasks already have a date and a time; that time is the deadline.
   * Only repeating tasks need one of their own.
   */
  const deadlineText = mode === "scheduled"
    ? ""
    : document.getElementById("deadlineInput").value.trim();

  const dueTime = deadlineText ? parseDeadline(deadlineText) : null;

  if (deadlineText && !dueTime) {
    toast("Try a time like 9pm or 21:00, or a length like 4h");
    return;
  }

  const base = {
    id: newTaskId(),
    title,
    category,
    active: true,
    scheduledDate: null,
    scheduledTime: null,
    dueTime,
    order: user.tasks.length,
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };

  if (mode === "scheduled") {
    const date = document.getElementById("taskDate").value;
    const time = document.getElementById("taskTime").value;

    if (!date || date < todayKey()) {
      toast("Choose today or a future date");
      return;
    }

    if (date === todayKey() && time && new Date(`${date}T${time}:00`) <= new Date()) {
      toast("That time has already passed");
      return;
    }

    user.tasks.push({ ...base, scheduleType: "scheduled", scheduledDate: date, scheduledTime: time || null });
    toast(time ? "Timed task added" : "Future task added");
  } else if (mode === "weekly") {
    const weekdays = selectedWeekdays();

    if (!weekdays.length) {
      toast("Pick at least one day of the week");
      return;
    }

    user.tasks.push({ ...base, scheduleType: "weekly", weekdays });
    toast("Weekly task added");
  } else {
    user.tasks.push({ ...base, scheduleType: "daily" });
    toast("Daily task added");
  }

  save();
  closeAddForm();
  renderAll();
}

function applyScheduleMode() {
  const mode = document.querySelector("[name=scheduleMode]:checked").value;

  document.getElementById("scheduledFields").classList.toggle("hidden", mode !== "scheduled");
  document.getElementById("weeklyFields").classList.toggle("hidden", mode !== "weekly");

  if (mode === "scheduled") {
    const dateField = document.getElementById("taskDate");
    if (!dateField.value) dateField.value = todayKey();
    dateField.min = todayKey();
  }

  // A one-time task's own time is already its deadline, so it doesn't get a
  // second one that could disagree with it.
  document.getElementById("deadlineFields").classList.toggle("hidden", mode === "scheduled");
}

function closeAddForm() {
  const form = document.getElementById("addForm");

  form.reset();
  form.classList.add("hidden");
  applyScheduleMode();
}

function syncNow() {
  if (!user) return;

  pullUser(user, {
    onStatus: status,
    onData: (data) => {
      reconcile(data);
      toast(data ? "Synced with cloud" : "Could not reach cloud");
    },
  });
}

function initEvents() {
  document.querySelectorAll("[data-tab]").forEach((b) => {
    b.onclick = () => (b.dataset.tab === "today" ? openDate(todayKey()) : switchTab(b.dataset.tab));
  });

  document.getElementById("addTaskButton").onclick = () =>
    document.getElementById("addForm").classList.remove("hidden");

  document.getElementById("cancelTask").onclick = closeAddForm;
  document.getElementById("addForm").onsubmit = addTask;

  document.querySelectorAll("[name=scheduleMode]").forEach((r) => (r.onchange = applyScheduleMode));

  // "4h" is only useful if you can see it means 9pm before you commit to it.
  const deadlineInput = document.getElementById("deadlineInput");
  const deadlineHelp = document.getElementById("deadlineHelp");

  deadlineInput.oninput = () => {
    const text = deadlineInput.value.trim();

    if (!text) {
      deadlineHelp.textContent = "Type a time or how long you're giving it. Repeats with the task.";
      deadlineHelp.classList.remove("bad");
      return;
    }

    const parsed = parseDeadline(text);

    deadlineHelp.textContent = parsed
      ? `Deadline ${describeDeadline(parsed)}, every day this task runs.`
      : "Not a time. Try 9pm, 21:00, 4h or 90m.";

    deadlineHelp.classList.toggle("bad", !parsed);
  };

  document.getElementById("backToday").onclick = () => openDate(todayKey());

  // Both desktop and mobile buttons use the SAME sync function.
  document.getElementById("syncButton").onclick = syncNow;
  document.getElementById("mobileSyncButton").onclick = syncNow;

  document.getElementById("archiveButton").onclick = () => {
    renderArchive();
    document.getElementById("archiveSheet").classList.remove("hidden");
  };

  document.getElementById("closeArchiveSheet").onclick = () =>
    document.getElementById("archiveSheet").classList.add("hidden");

  document.getElementById("exportJson").onclick = () => {
    exportJSON(user);
    toast("Exported JSON");
  };

  document.getElementById("exportCsv").onclick = () => {
    exportCSV(user);
    toast("Exported CSV");
  };
}

function start(nextUser) {
  user = nextUser;

  showApp();
  setupUserUI(resetUser);
  initEvents();
  prepareUser();
  applyScheduleMode();

  /*
   * Show local data immediately, then reconcile with the cloud in the
   * background without blocking or flashing the UI.
   */
  renderAll();
  bootstrapSync();
}

initUser(start);
