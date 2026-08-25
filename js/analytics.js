import { offsetKey, keyFromDate, todayKey, dateFromKey, percentage } from "./utils.js";
import { tasksForDate, peekDay, isDone, isFailed, completedAtOf, recurringTasks, activeTasks } from "./task.js";

function dayStats(user, key) {
  const tasks = tasksForDate(user, key);
  const day = peekDay(user, key);
  const done = tasks.filter((t) => isDone(day[t.id])).length;
  const failed = tasks.filter((t) => isFailed(day[t.id])).length;
  return { total: tasks.length, done, failed };
}

/*
 * A failure is a deliberate "I'm not doing this", which is a different signal
 * from a task that just sat there untouched. Counting them separately is the
 * point of the button.
 */
export function failureRange(user, fromOffset, toOffset) {
  let failed = 0;
  let total = 0;

  for (let i = fromOffset; i <= toOffset; i++) {
    const s = dayStats(user, offsetKey(-i));
    failed += s.failed;
    total += s.total;
  }

  return { failed, total, rate: percentage(failed, total) };
}

export function failureLeaders(user, lookbackDays = 30, limit = 6) {
  const tasks = activeTasks(user);

  return tasks
    .map((task) => {
      let failed = 0;
      let scheduled = 0;
      let lastFailed = null;

      for (let i = 0; i < lookbackDays; i++) {
        const key = offsetKey(-i);
        if (!tasksForDate(user, key).some((t) => t.id === task.id)) continue;

        scheduled++;

        if (isFailed(peekDay(user, key)[task.id])) {
          failed++;
          if (!lastFailed) lastFailed = key;
        }
      }

      return { task, failed, scheduled, rate: percentage(failed, scheduled), lastFailed };
    })
    .filter((row) => row.failed > 0)
    .sort((a, b) => b.failed - a.failed || b.rate - a.rate)
    .slice(0, limit);
}

/* Failures bucketed by weekday, to show when you tend to give up. */
export function failuresByWeekday(user, lookbackDays = 84) {
  const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const buckets = labels.map((label) => ({ label, failed: 0, total: 0 }));

  for (let i = 0; i < lookbackDays; i++) {
    const key = offsetKey(-i);
    const s = dayStats(user, key);
    const bucket = buckets[dateFromKey(key).getDay()];
    bucket.total += s.total;
    bucket.failed += s.failed;
  }

  return buckets.map((b) => ({ label: b.label, total: b.total, rate: percentage(b.failed, b.total) }));
}

export function rangeRate(user, fromOffset, toOffset) {
  let done = 0;
  let total = 0;

  for (let i = fromOffset; i <= toOffset; i++) {
    const s = dayStats(user, offsetKey(-i));
    done += s.done;
    total += s.total;
  }

  return { done, total, rate: percentage(done, total) };
}

export function weekdayStats(user, lookbackDays = 84) {
  const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const buckets = labels.map((label) => ({ label, done: 0, total: 0 }));

  for (let i = 0; i < lookbackDays; i++) {
    const key = offsetKey(-i);
    const s = dayStats(user, key);
    const bucket = buckets[dateFromKey(key).getDay()];
    bucket.total += s.total;
    bucket.done += s.done;
  }

  return buckets.map((b) => ({ label: b.label, total: b.total, rate: percentage(b.done, b.total) }));
}

export function monthlyTrend(user, months = 6) {
  const result = [];
  const today = todayKey();

  for (let m = months - 1; m >= 0; m--) {
    const anchor = new Date();
    anchor.setDate(1);
    anchor.setMonth(anchor.getMonth() - m);

    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    let done = 0;
    let total = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const key = keyFromDate(new Date(year, month, d));
      if (key > today) continue;

      const s = dayStats(user, key);
      done += s.done;
      total += s.total;
    }

    result.push({
      label: anchor.toLocaleDateString(undefined, { month: "short" }),
      rate: percentage(done, total),
      total,
    });
  }

  return result;
}

/*
 * Completion rate of each trailing 7-day window, one point per day. Smooths
 * out the daily noise that makes a raw per-day chart unreadable.
 */
export function rollingAverage(user, points = 14, window = 7) {
  const series = [];

  for (let p = points - 1; p >= 0; p--) {
    const { rate, total } = rangeRate(user, p, p + window - 1);
    series.push({
      label: dateFromKey(offsetKey(-p)).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      rate,
      total,
    });
  }

  return series;
}

export function perfectDaysCount(user, lookbackDays = 30) {
  let count = 0;

  for (let i = 0; i < lookbackDays; i++) {
    const s = dayStats(user, offsetKey(-i));
    if (s.total && s.done === s.total) count++;
  }

  return count;
}

const SLOTS = [
  { label: "Morning", from: 5, to: 11 },
  { label: "Midday", from: 11, to: 17 },
  { label: "Evening", from: 17, to: 22 },
  { label: "Night", from: 22, to: 5 },
];

function slotFor(hour) {
  return SLOTS.find((s) => (s.from < s.to ? hour >= s.from && hour < s.to : hour >= s.from || hour < s.to));
}

/*
 * Only completions recorded after timestamps were introduced carry an hour,
 * so `untimed` is reported separately rather than silently skewing the split.
 */
export function timeOfDayStats(user, lookbackDays = 90) {
  const counts = Object.fromEntries(SLOTS.map((s) => [s.label, 0]));
  let timed = 0;
  let untimed = 0;

  for (let i = 0; i < lookbackDays; i++) {
    const day = peekDay(user, offsetKey(-i));

    Object.values(day).forEach((value) => {
      if (!isDone(value)) return;

      const at = completedAtOf(value);
      if (!at || Number.isNaN(at.getTime())) {
        untimed++;
        return;
      }

      counts[slotFor(at.getHours()).label]++;
      timed++;
    });
  }

  return {
    timed,
    untimed,
    slots: SLOTS.map((s) => ({ label: s.label, count: counts[s.label], rate: percentage(counts[s.label], timed) })),
  };
}

export function averageCompletionHour(user, fromOffset, toOffset) {
  let sum = 0;
  let n = 0;

  for (let i = fromOffset; i <= toOffset; i++) {
    Object.values(peekDay(user, offsetKey(-i))).forEach((value) => {
      const at = completedAtOf(value);
      if (!at || Number.isNaN(at.getTime())) return;
      sum += at.getHours() + at.getMinutes() / 60;
      n++;
    });
  }

  return n ? sum / n : null;
}

export function taskConsistency(user, lookbackDays = 30) {
  return recurringTasks(user).map((task) => {
    let done = 0;
    let scheduled = 0;
    let lastDone = null;

    for (let i = 0; i < lookbackDays; i++) {
      const key = offsetKey(-i);
      if (!tasksForDate(user, key).some((t) => t.id === task.id)) continue;

      scheduled++;

      if (isDone(peekDay(user, key)[task.id])) {
        done++;
        if (!lastDone) lastDone = key;
      }
    }

    return { task, done, scheduled, rate: percentage(done, scheduled), lastDone };
  });
}

/*
 * Tasks still on the list that haven't been completed in a while — the
 * candidates for archiving rather than guiltily carrying forward.
 */
export function staleTasks(user, minDays = 14, lookbackDays = 90) {
  const today = todayKey();

  return recurringTasks(user)
    .map((task) => {
      let lastDone = null;

      for (let i = 0; i < lookbackDays; i++) {
        const key = offsetKey(-i);
        if (isDone(peekDay(user, key)[task.id])) {
          lastDone = key;
          break;
        }
      }

      const since = lastDone
        ? Math.round((dateFromKey(today) - dateFromKey(lastDone)) / 86400000)
        : lookbackDays;

      return { task, lastDone, since };
    })
    .filter((s) => s.since >= minDays)
    .sort((a, b) => b.since - a.since);
}

export function categoryStats(user, lookbackDays = 30) {
  const buckets = new Map();

  for (let i = 0; i < lookbackDays; i++) {
    const key = offsetKey(-i);
    const day = peekDay(user, key);

    tasksForDate(user, key).forEach((task) => {
      const name = task.category || "Uncategorised";
      if (!buckets.has(name)) buckets.set(name, { label: name, done: 0, total: 0 });

      const bucket = buckets.get(name);
      bucket.total++;
      if (isDone(day[task.id])) bucket.done++;
    });
  }

  return Array.from(buckets.values())
    .map((b) => ({ ...b, rate: percentage(b.done, b.total) }))
    .sort((a, b) => b.total - a.total);
}
