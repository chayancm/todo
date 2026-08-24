import { dateFromKey } from "./utils.js";

/*
 * A completion value is one of:
 *   false / undefined  → not done
 *   true               → done, timestamp unknown (legacy data)
 *   "2026-08-24T09:12" → done at this instant (current format)
 *
 * Everything truthy counts as done, so `!!value` stays correct across all
 * three. Only the time-of-day analytics care about the difference.
 */
export function isDone(value) {
  return !!value;
}

export function completedAtOf(value) {
  return typeof value === "string" ? new Date(value) : null;
}

/*
 * Read-only day lookup. Never touch user.days here — an accessor that
 * materializes entries turns every analytics pass into a write, which
 * bloats localStorage and the synced payload.
 */
export function peekDay(user, date) {
  return user.days[date] || {};
}

export function setCompletion(user, date, taskId, done) {
  if (!user.days[date]) user.days[date] = {};

  if (done) {
    user.days[date][taskId] = new Date().toISOString();
  } else {
    delete user.days[date][taskId];
    if (!Object.keys(user.days[date]).length) delete user.days[date];
  }
}

/*
 * Drops the `false` entries that older versions of getDay() wrote for every
 * task on every date it was asked about. Absent means not done, so these
 * carry no information and only inflate the payload.
 */
export function pruneEmptyDays(user) {
  let removed = 0;

  Object.keys(user.days || {}).forEach((date) => {
    const day = user.days[date];

    Object.keys(day).forEach((taskId) => {
      if (!day[taskId]) {
        delete day[taskId];
        removed++;
      }
    });

    if (!Object.keys(day).length) delete user.days[date];
  });

  return removed;
}

export function tasksForDate(user, date) {
  return user.tasks.filter((t) => {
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
  return user.tasks.filter((t) => t.active !== false);
}

export function archivedTasks(user) {
  return user.tasks.filter((t) => t.active === false);
}

export function recurringTasks(user) {
  return activeTasks(user).filter((t) => t.scheduleType !== "scheduled");
}

export function sortForDisplay(tasks, day) {
  return tasks
    .map((t, i) => ({ t, i, done: isDone(day[t.id]) }))
    .sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return (a.t.order ?? a.i) - (b.t.order ?? b.i);
    })
    .map((x) => x.t);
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
