import { todayKey, formatDate, formatTime, formatRemaining, escapeHTML, percentage } from "../utils.js";
import { peekDay, setCompletion, tasksForDate, sortForDisplay, isDone, scheduleLabel } from "../task.js";

let countdownTimer = null;

export function renderDay(user, date, hooks) {
  const day = peekDay(user, date);
  const tasks = sortForDisplay(tasksForDate(user, date), day);
  const completed = tasks.filter(t => isDone(day[t.id])).length;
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
    list.innerHTML = isToday
      ? `<div class="empty-state">
          <p>No tasks yet</p>
          <span>Add your first task to start your streak.</span>
          <button type="button" id="emptyAddTask">+ Add a task</button>
        </div>`
      : `<div class="empty-state"><p>Nothing scheduled</p><span>No tasks were scheduled for this day.</span></div>`;

    const emptyAdd = document.getElementById("emptyAddTask");
    if (emptyAdd) emptyAdd.onclick = () => document.getElementById("addTaskButton").click();
  } else {
    list.innerHTML = tasks.map(task => {
      const done = isDone(day[task.id]);
      const target = task.scheduledDate && task.scheduledTime
        ? new Date(`${task.scheduledDate}T${task.scheduledTime}:00`) : null;
      const meta = task.scheduleType === "scheduled"
        ? `${formatDate(task.scheduledDate,{month:"short",day:"numeric"})}${task.scheduledTime ? ` · ${formatTime(task.scheduledTime)}` : ""}`
        : scheduleLabel(task);

      return `<div class="task ${done?"done":""}" data-task="${escapeHTML(task.id)}">
        <span class="drag-handle" title="Drag to reorder" aria-hidden="true">⠿</span>
        <input type="checkbox" ${done?"checked":""} aria-label="Complete task">
        <div class="task-main">
          <span class="task-title">${escapeHTML(task.title)}</span>
          <div class="task-meta">
            ${task.category?`<span class="tag">${escapeHTML(task.category)}</span>`:""}
            <span>${escapeHTML(meta)}</span>
            ${target?`<span class="countdown" data-countdown="${escapeHTML(task.id)}"></span>`:""}
          </div>
        </div>
        <button class="archive-task" type="button" aria-label="Archive task" title="Archive">🗄</button>
        <button class="delete-task" type="button" aria-label="Delete task" title="Delete">×</button>
      </div>`;
    }).join("");
  }

  list.querySelectorAll(".task").forEach(el => {
    const id = el.dataset.task;

    el.querySelector("input").onchange = e => {
      setCompletion(user, date, id, e.target.checked);
      hooks.save();
      renderDay(user, date, hooks);
    };

    el.querySelector(".delete-task").onclick = () => hooks.deleteTask(id);
    el.querySelector(".archive-task").onclick = () => hooks.archiveTask(id);

    attachDrag(el, list, user, date, hooks);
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

/*
 * Pointer events instead of HTML5 drag-and-drop: native DnD has no touch
 * equivalent, so the old implementation silently did nothing on a phone.
 * Pointer events cover mouse, touch and pen with one code path.
 */
function attachDrag(el, list, user, date, hooks) {
  const handle = el.querySelector(".drag-handle");
  if (!handle) return;

  handle.onpointerdown = (down) => {
    down.preventDefault();
    handle.setPointerCapture(down.pointerId);
    el.classList.add("dragging");

    const move = (ev) => {
      const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".task");
      if (!under || under === el || under.parentElement !== list) return;

      const rect = under.getBoundingClientRect();
      const after = ev.clientY > rect.top + rect.height / 2;
      list.insertBefore(el, after ? under.nextSibling : under);
    };

    const up = () => {
      handle.releasePointerCapture(down.pointerId);
      handle.onpointermove = null;
      handle.onpointerup = null;
      handle.onpointercancel = null;
      el.classList.remove("dragging");

      commitOrder(list, user);
      hooks.save();
      renderDay(user, date, hooks);
    };

    handle.onpointermove = move;
    handle.onpointerup = up;
    handle.onpointercancel = up;
  };
}

function commitOrder(list, user) {
  Array.from(list.querySelectorAll(".task")).forEach((el, i) => {
    const task = user.tasks.find(t => t.id === el.dataset.task);
    if (task) task.order = i;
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
