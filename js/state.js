export const STORAGE_KEY = "daily-v4-users";

export function loadProfiles() {
  try {
    return (
      JSON.parse(localStorage.getItem(STORAGE_KEY)) || {
        currentUserId: null,
        users: {},
      }
    );
  } catch {
    return { currentUserId: null, users: {} };
  }
}

export function saveProfiles(profiles) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
}

export function normalizeUserName(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function createUser(name) {
  const normalizedName = normalizeUserName(name);

  return {
    id: normalizedName,
    name: name.trim().replace(/\s+/g, " "),
    tasks: [],
    days: {},
    createdAt: new Date().toISOString(),
    // Local-change and last-confirmed-sync timestamps. syncedAt === null
    // means "never synced". A user is "ahead of the server" whenever
    // updatedAt is newer than syncedAt.
    updatedAt: new Date().toISOString(),
    syncedAt: null,
  };
}

export function markChanged(user) {
  user.updatedAt = new Date().toISOString();
}

export function isAheadOfServer(user) {
  if (!user.syncedAt) return true;
  return new Date(user.updatedAt).getTime() > new Date(user.syncedAt).getTime();
}
