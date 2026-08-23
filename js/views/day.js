import { todayKey, formatDate, formatTime, formatRemaining, escapeHTML, percentage } from "../utils.js";

let countdownTimer = null;

export function renderDay(user, date, hooks) {
  const day = getDay(user, date);
  const tasks = tasksForDate(user, date);
  const completed = tasks.filter(t => day[t.id]).length;
  const progress = percentage(completed, tasks.length);
  const isToday = date === todayKey();

  document.getElementById("progressLabel").textContent = isToday ? "Today's progress" : "Progress for this day";
  document.getElementById("taskHeading").textContent = isToday ? "Tasks" : formatDate(date,{weekday:"long",month:"short",day:"numeric"});
  document.getElementById("noteLabel").textContent = isToday ? "TODAY'S NOTE" : "DAY NOTE";
  document.getElementById("doneCount").textContent = completed;
  document.getElementById("taskCount").textContent = tasks.length;
  document.getElementById("progressPercent").textContent = `${progress}%`;
  document.getElementById("progressRing").style.setProperty("--progress",`${progress}%`);

  const list = document.getElementById("taskList");

  if (!tasks.length) {
    list.innerHTML = `<div class="panel"><p style="color:#8b8478;margin:0">No tasks scheduled for this day.</p></div>`;
  } else {
    list.innerHTML = tasks.map(task => {
      const done = !!day[task.id];
      const target = task.scheduledDate && task.scheduledTime
        ? new Date(`${task.scheduledDate}T${task.scheduledTime}:00`) : null;
      const meta = task.scheduleType === "scheduled"
        ? `${formatDate(task.scheduledDate,{month:"short",day:"numeric"})}${task.scheduledTime ? ` · ${formatTime(task.scheduledTime)}` : ""}`
        : "Every day";

      return `<div class="task ${done?"done":""}" data-task="${task.id}">
        <input type="checkbox" ${done?"checked":""} aria-label="Complete task">
        <div class="task-main">
          <span class="task-title">${escapeHTML(task.title)}</span>
          <div class="task-meta"><span>${escapeHTML(meta)}</span>${target?`<span class="countdown" data-countdown="${task.id}"></span>`:""}</div>
        </div>
        <button class="delete-task" type="button" aria-label="Delete task">×</button>
      </div>`;
    }).join("");
  }

  list.querySelectorAll(".task").forEach(el => {
    const id = el.dataset.task;
    el.querySelector("input").onchange = e => {
      getDay(user,date)[id] = e.target.checked;
      hooks.save();
      renderDay(user,date,hooks);
    };
    el.querySelector(".delete-task").onclick = () => {
      user.tasks = user.tasks.filter(t => t.id !== id);
      Object.values(user.days).forEach(d => delete d[id]);
      hooks.save();
      renderDay(user,date,hooks);
    };
  });

  const note = document.getElementById("todayNote");
  if (!tasks.length) note.textContent = "Nothing scheduled for this day.";
  else if (completed === tasks.length) note.textContent = "Everything is done for this day. Clean slate. ✨";
  else {
    const remaining = tasks.length-completed;
    note.textContent = isToday
      ? `${remaining} task${remaining===1?"":"s"} left. Keep the list small and finish the important ones.`
      : `${remaining} task${remaining===1?"":"s"} were not completed on this day.`;
  }

  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(updateCountdowns.bind(null,user),1000);
  updateCountdowns(user);
}

export function getDay(user,date) {
  if (!user.days[date]) user.days[date] = {};
  user.tasks.forEach(t => { if (!(t.id in user.days[date])) user.days[date][t.id] = false; });
  return user.days[date];
}

export function tasksForDate(user,date) {
  return user.tasks.filter(t => {
    if (t.active === false) return false;
    return t.scheduleType === "scheduled" ? t.scheduledDate === date : true;
  });
}

function updateCountdowns(user) {
  document.querySelectorAll("[data-countdown]").forEach(el => {
    const task = user.tasks.find(t => t.id === el.dataset.countdown);
    if (!task?.scheduledTime) return;
    const target = new Date(`${task.scheduledDate}T${task.scheduledTime}:00`);
    const diff = target.getTime()-Date.now();
    if (diff <= 0) {
      el.textContent = "Time reached";
      el.classList.add("overdue");
    } else {
      el.textContent = `in ${formatRemaining(diff)}`;
      el.classList.remove("overdue");
    }
  });
}
