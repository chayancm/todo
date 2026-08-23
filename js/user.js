import { createUser } from "./state.js";
import { getProfiles, getCurrentUser, addUser, switchUser } from "./storage.js";

export function initUser(onUserReady) {
  const profiles = getProfiles();

  if (profiles.currentUserId && getCurrentUser()) {
    onUserReady(getCurrentUser());
    return;
  }

  if (Object.keys(profiles.users).length) {
    openUserPicker(onUserReady);
  } else {
    showProfileGate(name => {
      const user = createUser(name);
      addUser(user);
      onUserReady(user);
    });
  }
}

export function showProfileGate(onSubmit) {
  const gate = document.getElementById("profileGate");
  const app = document.getElementById("app");
  gate.classList.remove("hidden");
  app.classList.add("hidden");

  document.getElementById("nameInput").focus();

  const form = document.getElementById("profileForm");
  form.onsubmit = e => {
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

  Object.values(profiles.users).forEach(user => {
    const row = document.createElement("div");
    row.className = `user-row ${profiles.currentUserId === user.id ? "active" : ""}`;
    row.innerHTML = `<span>👤 ${user.name}</span><button type="button">Open</button>`;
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
  document.getElementById("userButton").onclick = () => openUserPicker(onUserReady);
  document.getElementById("closeUserSheet").onclick = () => document.getElementById("userSheet").classList.add("hidden");
  document.getElementById("addUserButton").onclick = () => {
    document.getElementById("userSheet").classList.add("hidden");
    showProfileGate(name => {
      const user = createUser(name);
      addUser(user);
      onUserReady(user);
    });
  };
}
