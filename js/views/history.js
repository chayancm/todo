import { offsetKey, dateFromKey, keyFromDate, todayKey, percentage } from "../utils.js";
import { tasksForDate, peekDay, isDone } from "../task.js";

let viewMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

export function renderHistory(user, onOpenDate) {
  renderCalendar(user, onOpenDate);
  renderList(user, onOpenDate);
}

function rateFor(user, date) {
  const tasks = tasksForDate(user, date);
  const day = peekDay(user, date);
  const done = tasks.filter(t => isDone(day[t.id])).length;
  return { tasks: tasks.length, done, rate: percentage(done, tasks.length) };
}

function renderList(user, onOpenDate) {
  const container = document.getElementById("history");
  const rows = Array.from({length:30},(_,i)=>offsetKey(-i));

  container.innerHTML = rows.map(date => {
    const { tasks, done, rate } = rateFor(user, date);
    const label = dateFromKey(date).toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});

    return `<button class="history-row" data-date="${date}" type="button">
      <span class="history-date">${label}</span>
      <span class="history-summary">${tasks?`${done}/${tasks}`:"—"}</span>
      <div class="history-bar"><div class="history-fill" style="width:${rate}%"></div></div>
      <span class="history-percent">${tasks?`${rate}%`:"—"}</span><span class="arrow">›</span>
    </button>`;
  }).join("");

  container.querySelectorAll("[data-date]").forEach(b=>b.onclick=()=>onOpenDate(b.dataset.date));
}

function levelFor(tasks, rate) {
  if (!tasks) return 0;
  if (rate === 100) return 4;
  if (rate >= 67) return 3;
  if (rate >= 34) return 2;
  if (rate > 0) return 1;
  return 0;
}

function renderCalendar(user, onOpenDate) {
  const grid = document.getElementById("calendarGrid");
  const heading = document.getElementById("calendarTitle");
  if (!grid) return;

  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = todayKey();

  heading.textContent = firstDay.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  let html = ["S","M","T","W","T","F","S"]
    .map(d => `<div class="calendar-weekday">${d}</div>`).join("");

  for (let i = 0; i < firstDay.getDay(); i++) {
    html += `<div class="calendar-cell empty"></div>`;
  }

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const key = keyFromDate(new Date(year, month, dayNum));
    const { tasks, done, rate } = rateFor(user, key);
    const isFuture = key > todayStr;
    const level = levelFor(tasks, rate);
    const tip = isFuture ? "Upcoming" : tasks ? `${done}/${tasks} completed` : "No tasks";

    // Future days aren't navigable, so render them as inert divs rather than
    // buttons that look disabled but still respond to clicks.
    html += isFuture
      ? `<div class="calendar-cell future" title="${tip}">${dayNum}</div>`
      : `<button type="button" class="calendar-cell l${level}${key === todayStr ? " today" : ""}" data-date="${key}" title="${tip}">${dayNum}</button>`;
  }

  grid.innerHTML = html;

  grid.querySelectorAll("[data-date]").forEach(cell => {
    cell.onclick = () => onOpenDate(cell.dataset.date);
  });

  const prev = document.getElementById("calPrev");
  const next = document.getElementById("calNext");

  if (prev) prev.onclick = () => { viewMonth = new Date(year, month - 1, 1); renderCalendar(user, onOpenDate); };
  if (next) next.onclick = () => { viewMonth = new Date(year, month + 1, 1); renderCalendar(user, onOpenDate); };
}
