import { offsetKey, dateFromKey } from "../utils.js";
import { tasksForDate, getDay } from "./day.js";
import { percentage } from "../utils.js";

export function renderHistory(user, onOpenDate) {
  const container = document.getElementById("history");
  const rows = Array.from({length:30},(_,i)=>offsetKey(-i));

  container.innerHTML = rows.map(date => {
    const tasks = tasksForDate(user,date);
    const day = getDay(user,date);
    const done = tasks.filter(t=>day[t.id]).length;
    const rate = percentage(done,tasks.length);
    const label = dateFromKey(date).toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});

    return `<button class="history-row" data-date="${date}" type="button">
      <span class="history-date">${label}</span>
      <span class="history-summary">${tasks.length?`${done}/${tasks.length}`:"—"}</span>
      <div class="history-bar"><div class="history-fill" style="width:${rate}%"></div></div>
      <span class="history-percent">${tasks.length?`${rate}%`:"—"}</span><span class="arrow">›</span>
    </button>`;
  }).join("");

  container.querySelectorAll("[data-date]").forEach(b=>b.onclick=()=>onOpenDate(b.dataset.date));
}
