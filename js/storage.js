import { loadProfiles, saveProfiles } from "./state.js";

let profiles = loadProfiles();

export function getProfiles() {
  return profiles;
}

export function getCurrentUser() {
  return profiles.currentUserId ? profiles.users[profiles.currentUserId] : null;
}

export function setProfiles(next) {
  profiles = next;
  saveProfiles(profiles);
}

export function saveCurrentUser(user) {
  profiles.users[user.id] = user;
  saveProfiles(profiles);
}

export function switchUser(id) {
  profiles.currentUserId = id;
  saveProfiles(profiles);
}

export function addUser(user) {
  profiles.users[user.id] = user;
  profiles.currentUserId = user.id;
  saveProfiles(profiles);
}

export function hasUsers() {
  return Object.keys(profiles.users).length > 0;
}
