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
  };
}
