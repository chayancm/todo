import { offsetKey } from "./utils.js";
import { tasksForDate, peekDay, isDone } from "./task.js";

function isComplete(user, key) {
  const tasks = tasksForDate(user, key);
  if (!tasks.length) return false;

  const day = peekDay(user, key);
  return tasks.every((t) => isDone(day[t.id]));
}

export function currentStreak(user, lookbackDays = 365) {
  let streak = 0;

  for (let i = 0; i < lookbackDays; i++) {
    if (isComplete(user, offsetKey(-i))) streak++;
    else if (i > 0) break;
  }

  return streak;
}

export function longestStreak(user, lookbackDays = 365) {
  let longest = 0;
  let run = 0;

  for (let i = lookbackDays - 1; i >= 0; i--) {
    if (isComplete(user, offsetKey(-i))) {
      run++;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }

  return longest;
}

/*
 * Every completed run in the window, newest first, with the day that ended
 * it. Useful for "what broke the streak" rather than just a single number.
 */
export function streakHistory(user, lookbackDays = 365, limit = 5) {
  const runs = [];
  let run = null;

  for (let i = lookbackDays - 1; i >= 0; i--) {
    const key = offsetKey(-i);

    if (isComplete(user, key)) {
      if (!run) run = { start: key, end: key, length: 0 };
      run.end = key;
      run.length++;
    } else if (run) {
      run.brokenOn = key;
      runs.push(run);
      run = null;
    }
  }

  if (run) runs.push(run);

  return runs
    .filter((r) => r.length >= 2)
    .sort((a, b) => b.length - a.length)
    .slice(0, limit);
}
