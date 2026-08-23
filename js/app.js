import { pullUser, pushUser } from "./api.js";
import { saveCurrentUser } from "./storage.js";
import { initUser, setupUserUI } from "./user.js";
import { formatDate, todayKey } from "./utils.js";
import { renderDay } from "./views/day.js";
import { renderHistory } from "./views/history.js";
import { renderInsights } from "./views/insights.js";

let user = null;
let viewedDate = todayKey();
let activeTab = "today";
let syncTimer = null;

const status = (text) => {
  const desktop = document.getElementById("syncStatus");
  const mobile = document.getElementById("mobileSyncStatus");

  if (desktop) desktop.textContent = text;
  if (mobile) mobile.textContent = text;
};

const toast = (message) => {
  const t = document.getElementById("toast");
  t.textContent = message;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 1800);
};

function showApp() {
  document.getElementById("profileGate").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  document.getElementById("mobileNav").classList.remove("hidden");
  document.getElementById("userName").textContent = user.name;
}

function save() {
  saveCurrentUser(user);

  clearTimeout(syncTimer);

  status("Saving...");

  syncTimer = setTimeout(() => {
    pushUser(user, () => {
      status("Synced");
    });
  }, 900);
}

function renderAll() {
  showApp();

  document.getElementById("dateLabel").textContent =
    viewedDate === todayKey()
      ? formatDate(viewedDate)
      : `Viewing ${formatDate(viewedDate)}`;

  document.getElementById("streak").textContent = getStreak();

  if (activeTab === "today") {
    renderDay(user, viewedDate, { save });
  }

  if (activeTab === "history") {
    renderHistory(user, openDate);
  }

  if (activeTab === "insights") {
    renderInsights(user);
  }
}

function getStreak() {
  let streak = 0;

  for (let i = 0; i < 365; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);

    const key = d.toISOString().slice(0, 10);

    const tasks = user.tasks.filter(
      (t) =>
        t.active !== false &&
        (t.scheduleType !== "scheduled" || t.scheduledDate === key),
    );

    const day = user.days[key] || {};

    if (tasks.length && tasks.every((t) => day[t.id])) {
      streak++;
    } else if (i > 0) {
      break;
    }
  }

  return streak;
}

function switchTab(tab) {
  activeTab = tab;

  document.querySelectorAll(".tab").forEach((s) => s.classList.add("hidden"));

  document.getElementById(`${tab}Tab`).classList.remove("hidden");

  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));

  document.getElementById("pageTitle").textContent =
    tab[0].toUpperCase() + tab.slice(1);

  renderAll();
}

function openDate(date) {
  viewedDate = date;
  activeTab = "today";

  document.querySelectorAll(".tab").forEach((s) => s.classList.add("hidden"));

  document.getElementById("todayTab").classList.remove("hidden");

  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === "today"));

  document.getElementById("pageTitle").textContent = "Today";

  renderAll();

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
}

function resetUser(nextUser) {
  user = nextUser;
  viewedDate = todayKey();
  activeTab = "today";
  renderAll();
}

function addTask(e) {
  e.preventDefault();

  const title = document.getElementById("taskInput").value.trim();

  if (!title) return;

  const scheduled = !document
    .getElementById("scheduleOptions")
    .classList.contains("hidden");

  if (scheduled) {
    const date = document.getElementById("taskDate").value;

    const time = document.getElementById("taskTime").value;

    if (!date || date < todayKey()) {
      toast("Choose today or a future date");
      return;
    }

    if (
      date === todayKey() &&
      time &&
      new Date(`${date}T${time}:00`) <= new Date()
    ) {
      toast("That time has already passed");
      return;
    }

    user.tasks.push({
      id: crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`,

      title,

      active: true,

      scheduleType: "scheduled",

      scheduledDate: date,

      scheduledTime: time || null,

      createdAt: new Date().toISOString(),
    });

    toast(time ? "Timed task added" : "Future task added");
  } else {
    user.tasks.push({
      id: crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`,

      title,

      active: true,

      scheduleType: "daily",

      scheduledDate: null,

      scheduledTime: null,

      createdAt: new Date().toISOString(),
    });

    toast("Daily task added");
  }

  save();

  closeAddForm();

  renderAll();
}

function closeAddForm() {
  const form = document.getElementById("addForm");

  form.reset();

  form.classList.add("hidden");

  document.getElementById("scheduleOptions").classList.add("hidden");

  document.getElementById("scheduleToggle").textContent = "+ Schedule";

  document
    .getElementById("scheduleToggle")
    .setAttribute("aria-expanded", "false");
}

function syncNow() {
  if (!user) return;

  status("Syncing...");

  pushUser(user, () => {
    status("Synced");
    toast("Saved to Google Sheets");
  });

  setTimeout(() => {
    pullUser(user, status, (data) => {
      if (!data || !data.user) {
        status("Offline");
        return;
      }

      user.tasks = data.tasks || [];

      user.days = data.days || {};

      saveCurrentUser(user);

      status("Synced");

      renderAll();

      toast("Synced");
    });
  }, 700);
}

function initEvents() {
  document.querySelectorAll("[data-tab]").forEach((b) => {
    b.onclick = () => {
      if (b.dataset.tab === "today") {
        openDate(todayKey());
      } else {
        switchTab(b.dataset.tab);
      }
    };
  });

  document.getElementById("addTaskButton").onclick = () =>
    document.getElementById("addForm").classList.remove("hidden");

  document.getElementById("cancelTask").onclick = closeAddForm;

  document.getElementById("addForm").onsubmit = addTask;

  document.getElementById("scheduleToggle").onclick = () => {
    const options = document.getElementById("scheduleOptions");

    const open = options.classList.contains("hidden");

    options.classList.toggle("hidden", !open);

    document.getElementById("scheduleToggle").textContent = open
      ? "− Scheduled task"
      : "+ Schedule";

    document
      .getElementById("scheduleToggle")
      .setAttribute("aria-expanded", String(open));

    if (open) {
      document.getElementById("taskDate").value = todayKey();

      document.getElementById("taskDate").min = todayKey();
    }
  };

  document.getElementById("backToday").onclick = () => openDate(todayKey());

  /*
   * Both desktop and mobile
   * buttons use the SAME sync function.
   */

  document.getElementById("syncButton").onclick = syncNow;

  document.getElementById("mobileSyncButton").onclick = syncNow;
}

function start(nextUser) {
  user = nextUser;

  showApp();

  setupUserUI(resetUser);

  initEvents();

  /*
   * Show local data immediately.
   */

  renderAll();

  /*
   * Then silently fetch cloud data.
   */

  status("Syncing...");

  pullUser(user, status, (data) => {
    if (!data || !data.user) {
      status("Local");
      return;
    }

    user.tasks = data.tasks || [];

    user.days = data.days || {};

    saveCurrentUser(user);

    status("Synced");

    renderAll();
  });
}

initUser(start);
