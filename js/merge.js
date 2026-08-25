import { stampOf } from "./task.js";

/*
 * Two-device merge.
 *
 * The old model was "whoever pushes last wins the whole account". A phone that
 * hadn't synced in a week would push its stale list and wipe out everything
 * created on the laptop since. Nothing about a full-document overwrite can be
 * made safe, so the unit of conflict is now the individual task and the
 * individual day entry, and the loser of a conflict is only ever one field.
 *
 * Deletion is a tombstone (deletedAt) rather than an absence, because an
 * absence is indistinguishable from "this device never knew about it" — which
 * is exactly the case that used to resurrect deleted tasks forever.
 */

function taskStamp(task) {
  const iso = task.updatedAt || task.deletedAt || task.archivedAt || task.createdAt;
  const at = iso ? new Date(iso).getTime() : 0;
  return Number.isNaN(at) ? 0 : at;
}

export function mergeTasks(localTasks = [], remoteTasks = []) {
  const byId = new Map();

  const consider = (task) => {
    if (!task || !task.id) return;

    const existing = byId.get(task.id);
    if (!existing) {
      byId.set(task.id, task);
      return;
    }

    // A tie goes to the copy already held, so a pull can't reshuffle the
    // local list just by re-reading the same data back.
    if (taskStamp(task) > taskStamp(existing)) byId.set(task.id, task);
  };

  localTasks.forEach(consider);
  remoteTasks.forEach(consider);

  return Array.from(byId.values());
}

/*
 * Every entry written since day statuses got timestamps carries one, so the
 * later write wins. Legacy `true` entries have no timestamp and lose to any
 * stamped entry, which is right: the stamped one is by definition newer.
 */
export function mergeDays(localDays = {}, remoteDays = {}) {
  const merged = {};

  const consider = (date, taskId, value) => {
    if (!value) return;
    if (!merged[date]) merged[date] = {};

    const existing = merged[date][taskId];
    if (existing === undefined) {
      merged[date][taskId] = value;
      return;
    }

    const a = stampOf(existing)?.getTime() ?? 0;
    const b = stampOf(value)?.getTime() ?? 0;

    if (b > a) merged[date][taskId] = value;
  };

  [localDays, remoteDays].forEach((source) => {
    Object.keys(source || {}).forEach((date) => {
      Object.keys(source[date] || {}).forEach((taskId) => {
        consider(date, taskId, source[date][taskId]);
      });
    });
  });

  return merged;
}

/*
 * Tombstones can't be kept forever or the payload grows without bound. Once
 * every device has plausibly seen the deletion, the row can go for real.
 */
const TOMBSTONE_TTL_DAYS = 90;

export function purgeTombstones(tasks, ttlDays = TOMBSTONE_TTL_DAYS) {
  const cutoff = Date.now() - ttlDays * 86400000;

  return tasks.filter((t) => {
    if (!t.deletedAt) return true;
    const at = new Date(t.deletedAt).getTime();
    return Number.isNaN(at) || at >= cutoff;
  });
}
