export const STORAGE_KEY = "daily-v4-users";

export function loadProfiles() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { currentUserId: null, users: {} };
  } catch {
    return { currentUserId: null, users: {} };
  }
}

export function saveProfiles(profiles) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
}

export function createUser(name) {
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    name: name.trim(),
    tasks: [],
    days: {},
    createdAt: new Date().toISOString()
  };
}
