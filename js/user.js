import { createUser, normalizeUserName } from "./state.js";
import { getProfiles, getCurrentUser, addUser, switchUser } from "./storage.js";
import { escapeHTML } from "./utils.js";

export function initUser(onUserReady) {
  const currentUser = getCurrentUser();

  // Existing user on this browser → don't ask for name
  if (currentUser) {
    onUserReady(currentUser);
    return;
  }

  // No current user, but there are existing profiles
  const profiles = getProfiles();

  if (Object.keys(profiles.users).length > 0) {
    openUserPicker(onUserReady);
    return;
  }

  // Completely new browser
  showProfileGate((name) => {
    const normalized = normalizeUserName(name);

    const existing = Object.values(getProfiles().users).find(
      (user) => user.id === normalized,
    );

    if (existing) {
      switchUser(existing.id);
      onUserReady(existing);
      return;
    }

    const user = createUser(name);
    addUser(user);
    onUserReady(user);
  });
}

export function showProfileGate(onSubmit) {
  const gate = document.getElementById("profileGate");
  const app = document.getElementById("app");

  gate.classList.remove("hidden");
  app.classList.add("hidden");

  document.getElementById("nameInput").focus();

  const form = document.getElementById("profileForm");

  form.onsubmit = (e) => {
    e.preventDefault();

    const name = document.getElementById("nameInput").value.trim();

    if (!name) return;

    form.reset();
    gate.classList.add("hidden");

    onSubmit(name);
  };
}

export function openUserPicker(onUserReady) {
  const profiles = getProfiles();
  const sheet = document.getElementById("userSheet");
  const list = document.getElementById("userList");

  list.innerHTML = "";

  Object.values(profiles.users).forEach((user) => {
    const row = document.createElement("div");

    row.className = `user-row ${
      profiles.currentUserId === user.id ? "active" : ""
    }`;

    row.innerHTML = `
      <span>👤 ${escapeHTML(user.name)}</span>
      <button type="button">Open</button>
    `;

    row.querySelector("button").onclick = () => {
      switchUser(user.id);

      sheet.classList.add("hidden");

      onUserReady(user);
    };

    list.appendChild(row);
  });

  sheet.classList.remove("hidden");
}

export function setupUserUI(onUserReady) {
  document.getElementById("userButton").onclick = () =>
    openUserPicker(onUserReady);

  document.getElementById("closeUserSheet").onclick = () =>
    document.getElementById("userSheet").classList.add("hidden");

  document.getElementById("addUserButton").onclick = () => {
    document.getElementById("userSheet").classList.add("hidden");

    showProfileGate((name) => {
      const normalized = normalizeUserName(name);

      const existing = Object.values(getProfiles().users).find(
        (user) => user.id === normalized,
      );

      if (existing) {
        switchUser(existing.id);
        onUserReady(existing);
        return;
      }

      const user = createUser(name);
      addUser(user);

      onUserReady(user);
    });
  };
}
