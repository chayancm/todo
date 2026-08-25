import { dateFromKey } from "./utils.js";

/*
 * A day entry is one of:
 *   absent                   → never recorded
 *   true                     → done, timestamp unknown (legacy data)
 *   "2026-08-24T09:12:…"     → done at this instant
 *   "failed@2026-08-24T…"    → marked failed at this instant
 *   "open@2026-08-24T…"      → explicitly cleared at this instant
 *
 * Clearing writes a stamped "open" rather than deleting the key. Deleting it
 * makes "I unticked this on my phone" indistinguishable from "this device has
 * never heard of it", so a second device holding a stale tick would keep
 * reviving it. Every entry carrying a timestamp is what lets two devices
 * merge by last-writer-wins instead of one of them winning wholesale.
 */
const FAILED = "failed@";
const CLEARED = "open@";

export function statusOf(value) {
  if (!value) return "open";
  if (typeof value !== "string") return "done";
  if (value.startsWith(FAILED)) return "failed";
  if (value.startsWith(CLEARED)) return "open";
  return "done";
}

export function isDone(value) {
  return statusOf(value) === "done";
}

export function isFailed(value) {
  return statusOf(value) === "failed";
}

/* The instant an entry was recorded, whatever its status. Merge key. */
export function stampOf(value) {
  if (typeof value !== "string") return null;

  const iso = value.startsWith(FAILED)
    ? value.slice(FAILED.length)
    : value.startsWith(CLEARED)
      ? value.slice(CLEARED.length)
      : value;

  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : at;
}

export function completedAtOf(value) {
  return isDone(value) ? stampOf(value) : null;
}

export function failedAtOf(value) {
  return isFailed(value) ? stampOf(value) : null;
}

export function encodeStatus(status) {
  const now = new Date().toISOString();
  if (status === "done") return now;
  if (status === "failed") return `${FAILED}${now}`;
  return `${CLEARED}${now}`;
}

/*
 * Read-only day lookup. Never touch user.days here — an accessor that
 * materializes entries turns every analytics pass into a write, which
 * bloats localStorage and the synced payload.
 */
export function peekDay(user, date) {
  return user.days[date] || {};
}

export function setStatus(user, date, taskId, status) {
  if (!user.days[date]) user.days[date] = {};
  user.days[date][taskId] = encodeStatus(status);
}

export function setCompletion(user, date, taskId, done) {
  setStatus(user, date, taskId, done ? "done" : "open");
}

/*
 * Drops the `false` entries that older versions of getDay() wrote for every
 * task on every date it was asked about, and stamped "open" entries old
 * enough that no other device could still be holding a conflicting tick.
 */
const CLEARED_TTL_DAYS = 60;

export function pruneEmptyDays(user) {
  let removed = 0;
  const cutoff = Date.now() - CLEARED_TTL_DAYS * 86400000;

  Object.keys(user.days || {}).forEach((date) => {
    const day = user.days[date];

    Object.keys(day).forEach((taskId) => {
      const value = day[taskId];
      const stale =
        statusOf(value) === "open" && (stampOf(value)?.getTime() ?? 0) < cutoff;

      if (!value || stale) {
        delete day[taskId];
        removed++;
      }
    });

    if (!Object.keys(day).length) delete user.days[date];
  });

  return removed;
}

/* --------------------------------------------------------------- deadlines */

/*
 * A deadline is a time of day, nothing more. It repeats with the task: a
 * recurring task's deadline is that time on whichever day it's showing, and a
 * one-time task's own scheduled time is already its deadline, so it doesn't
 * get a second one.
 */
export function deadlineFor(task, date) {
  if (task.scheduleType === "scheduled") {
    return task.scheduledDate && task.scheduledTime
      ? new Date(`${task.scheduledDate}T${task.scheduledTime}:00`)
      : null;
  }

  return task.dueTime ? new Date(`${date}T${task.dueTime}:00`) : null;
}

export function isOverdue(task, date, value) {
  if (statusOf(value) !== "open") return false;

  const deadline = deadlineFor(task, date);
  return !!deadline && deadline.getTime() < Date.now();
}

/*
 * Accepts either a clock time ("9pm", "21:00", "9:30 pm") or a duration from
 * now ("4h", "90m", "1h30"). A duration is resolved to a clock time straight
 * away, so "4h" typed at 5pm means "by 9pm", every day, rather than a
 * countdown that quietly means something different tomorrow.
 *
 * Returns "HH:MM", or null if the text isn't a time.
 */
export function parseDeadline(input, now = new Date()) {
  const text = String(input || "").trim().toLowerCase();
  if (!text) return null;

  const asClock = (h, m) =>
    h >= 0 && h < 24 && m >= 0 && m < 60
      ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
      : null;

  const fromNow = (minutes) => {
    const at = new Date(now.getTime() + minutes * 60000);
    return asClock(at.getHours(), at.getMinutes());
  };

  // 4h, 90m, 2 hours, 45 min
  const single = text.match(/^(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)$/);
  if (single) {
    const value = Number(single[1]);
    return fromNow(single[2].startsWith("h") ? value * 60 : value);
  }

  // 1h30, 1h 30m, 2hr15
  const combined = text.match(/^(\d+)\s*(?:h|hr|hrs|hour|hours)\s*(\d{1,2})\s*(?:m|min|mins|minutes)?$/);
  if (combined) return fromNow(Number(combined[1]) * 60 + Number(combined[2]));

  // 9pm, 9:30pm, 9.30 am
  const meridiem = text.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)$/);
  if (meridiem) {
    let hour = Number(meridiem[1]) % 12;
    if (meridiem[3] === "pm") hour += 12;
    return asClock(hour, Number(meridiem[2] || 0));
  }

  // 21:00, 9:05, 2100
  const clock = text.match(/^(\d{1,2})[:.](\d{2})$/) || text.match(/^(\d{2})(\d{2})$/);
  if (clock) return asClock(Number(clock[1]), Number(clock[2]));

  return null;
}

export function describeDeadline(time) {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/* ----------------------------------------------------------------- queries */

export function isDeleted(task) {
  return !!task.deletedAt;
}

export function livingTasks(user) {
  return user.tasks.filter((t) => !isDeleted(t));
}

export function tasksForDate(user, date) {
  return livingTasks(user).filter((t) => {
    if (t.active === false) return false;

    // A task can't have been missed before it existed.
    if (t.createdAt && t.createdAt.slice(0, 10) > date) return false;

    if (t.scheduleType === "scheduled") return t.scheduledDate === date;

    if (t.scheduleType === "weekly") {
      return Array.isArray(t.weekdays) && t.weekdays.includes(dateFromKey(date).getDay());
    }

    return true;
  });
}

export function activeTasks(user) {
  return livingTasks(user).filter((t) => t.active !== false);
}

export function archivedTasks(user) {
  return livingTasks(user).filter((t) => t.active === false);
}

export function recurringTasks(user) {
  return activeTasks(user).filter((t) => t.scheduleType !== "scheduled");
}

/* ------------------------------------------------------------------- order */

/*
 * Manual order used to be half-applied: tasks without an `order` fell back to
 * their index in the filtered list, so the same task got a different fallback
 * on different dates, and a drag only wrote orders for the tasks visible that
 * day — which collided with the untouched orders of everything else.
 *
 * Normalising every task to a distinct integer once, up front, makes order a
 * single global sequence that a drag can permute safely.
 */
export function ensureOrders(user) {
  let changed = false;

  user.tasks.forEach((task, index) => {
    if (typeof task.order !== "number" || Number.isNaN(task.order)) {
      task.order = index;
      changed = true;
    }
  });

  user.tasks
    .slice()
    .sort((a, b) => a.order - b.order)
    .forEach((task, index) => {
      if (task.order !== index) {
        task.order = index;
        changed = true;
      }
    });

  return changed;
}

export function sortForDisplay(tasks) {
  return tasks.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/*
 * Writes a new arrangement of `orderedIds` back into user.tasks without
 * touching any task that wasn't on screen: the visible tasks are re-dealt
 * into the same set of order slots they already occupied.
 */
export function applyOrder(user, orderedIds) {
  const tasks = orderedIds
    .map((id) => user.tasks.find((t) => t.id === id))
    .filter(Boolean);

  const slots = tasks.map((t) => t.order).sort((a, b) => a - b);

  tasks.forEach((task, i) => {
    if (task.order === slots[i]) return;
    task.order = slots[i];
    touchTask(task);
  });
}

export function touchTask(task) {
  task.updatedAt = new Date().toISOString();
  return task;
}

export function scheduleLabel(task) {
  if (task.scheduleType === "weekly") {
    const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const days = (task.weekdays || []).slice().sort().map((d) => names[d]);
    return days.length === 7 ? "Every day" : days.join(", ") || "Weekly";
  }

  return task.scheduleType === "scheduled" ? "One-time" : "Every day";
}

export function newTaskId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}
