import { todayKey, formatDate, formatTime, formatRemaining, escapeHTML, percentage } from "../utils.js";
import {
  peekDay, setStatus, tasksForDate, sortForDisplay, applyOrder,
  statusOf, isDone, isFailed, scheduleLabel, deadlineFor, describeDeadline,
} from "../task.js";

let countdownTimer = null;

export function renderDay(user, date, hooks) {
  const day = peekDay(user, date);
  const tasks = sortForDisplay(tasksForDate(user, date));
  const completed = tasks.filter((t) => isDone(day[t.id])).length;
  const failed = tasks.filter((t) => isFailed(day[t.id])).length;
  const progress = percentage(completed, tasks.length);
  const isToday = date === todayKey();

  document.getElementById("progressLabel").textContent = isToday ? "Today's progress" : "Progress for this day";
  document.getElementById("taskHeading").textContent = isToday ? "Tasks" : formatDate(date, { weekday: "long", month: "short", day: "numeric" });
  document.getElementById("noteLabel").textContent = isToday ? "TODAY'S NOTE" : "DAY NOTE";
  document.getElementById("doneCount").textContent = completed;
  document.getElementById("taskCount").textContent = tasks.length;
  document.getElementById("progressPercent").textContent = `${progress}%`;
  document.getElementById("progressRing").style.setProperty("--progress", `${progress}%`);

  const failedBadge = document.getElementById("failedCount");
  if (failedBadge) {
    failedBadge.textContent = `${failed} failed`;
    failedBadge.classList.toggle("hidden", !failed);
  }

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
    list.innerHTML = tasks.map((task) => {
      const status = statusOf(day[task.id]);
      const deadline = deadlineFor(task, date);
      const overdue = status === "open" && deadline && deadline.getTime() < Date.now();

      const meta = task.scheduleType === "scheduled"
        ? `${formatDate(task.scheduledDate, { month: "short", day: "numeric" })}${task.scheduledTime ? ` · ${formatTime(task.scheduledTime)}` : ""}`
        : scheduleLabel(task);

      const due = task.dueTime && task.scheduleType !== "scheduled"
        ? `by ${describeDeadline(task.dueTime)}`
        : "";

      const failedControl = status === "failed"
        ? `<span class="failed-control">
             <span class="failed-flag">Failed</span>
             <button class="reset-task" type="button" title="Clear failed">Reset</button>
           </span>`
        : `<button class="fail-task" type="button" aria-label="Mark as failed" title="Mark as failed">Fail</button>`;

      return `<div class="task ${status}${overdue ? " overdue" : ""}" data-task="${escapeHTML(task.id)}">
        <span class="drag-handle" title="Drag to reorder" aria-hidden="true">⠿</span>
        <input type="checkbox" ${status === "done" ? "checked" : ""} aria-label="Complete task">
        <div class="task-main">
          <span class="task-title">${escapeHTML(task.title)}</span>
          <div class="task-meta">
            ${task.category ? `<span class="tag">${escapeHTML(task.category)}</span>` : ""}
            <span>${escapeHTML(meta)}</span>
            ${due ? `<span class="due ${overdue ? "overdue" : ""}">⏱ ${escapeHTML(due)}</span>` : ""}
            ${deadline && status === "open" ? `<span class="countdown" data-countdown="${escapeHTML(task.id)}" data-date="${escapeHTML(date)}"></span>` : ""}
          </div>
        </div>
        ${failedControl}
        <button class="archive-task" type="button" aria-label="Archive task" title="Archive">🗄</button>
        <button class="delete-task" type="button" aria-label="Delete task" title="Delete">×</button>
      </div>`;
    }).join("");
  }

  list.querySelectorAll(".task").forEach((el) => {
    const id = el.dataset.task;

    el.querySelector("input").onchange = (e) => {
      setStatus(user, date, id, e.target.checked ? "done" : "open");
      hooks.save();
      renderDay(user, date, hooks);
    };

    const setAndRender = (next, message) => {
      setStatus(user, date, id, next);
      hooks.save();
      renderDay(user, date, hooks);
      hooks.toast?.(message);
    };

    const fail = el.querySelector(".fail-task");
    if (fail) fail.onclick = () => setAndRender("failed", "Marked failed");

    const reset = el.querySelector(".reset-task");
    if (reset) reset.onclick = () => setAndRender("open", "Back on the list");

    el.querySelector(".delete-task").onclick = () => hooks.deleteTask(id);
    el.querySelector(".archive-task").onclick = () => hooks.archiveTask(id);

    attachDrag(el, list, user, date, hooks);
  });

  const note = document.getElementById("todayNote");
  const remaining = tasks.length - completed - failed;

  if (!tasks.length) note.textContent = "Nothing scheduled for this day.";
  else if (completed === tasks.length) note.textContent = "Everything is done for this day. Clean slate. ✨";
  else if (!remaining && failed) note.textContent = `${failed} task${failed === 1 ? "" : "s"} marked failed. Tomorrow is a fresh list.`;
  else {
    const failedSuffix = failed ? ` ${failed} marked failed.` : "";
    note.textContent = isToday
      ? `${remaining} task${remaining === 1 ? "" : "s"} left. Keep the list small and finish the important ones.${failedSuffix}`
      : `${remaining} task${remaining === 1 ? "" : "s"} were not completed on this day.${failedSuffix}`;
  }

  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(() => updateCountdowns(user), 1000);
  updateCountdowns(user);
}

/*
 * Pointer events instead of HTML5 drag-and-drop: native DnD has no touch
 * equivalent, so the old implementation silently did nothing on a phone.
 *
 * The capture has to sit on the list, not on the row's drag handle. Reordering
 * calls list.insertBefore(row, …), which detaches and reinserts the row — and
 * that drops any pointer capture held by the row or its children. The very
 * first reorder therefore killed its own drag, which is why reordering looked
 * broken. The list element is never moved, so its capture survives.
 */
function attachDrag(el, list, user, date, hooks) {
  const handle = el.querySelector(".drag-handle");
  if (!handle) return;

  handle.onpointerdown = (down) => {
    down.preventDefault();

    list.setPointerCapture(down.pointerId);
    list.classList.add("reordering");
    el.classList.add("dragging");

    let moved = false;

    const move = (ev) => {
      if (ev.pointerId !== down.pointerId) return;

      const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".task");
      if (!under || under === el || under.parentElement !== list) return;

      const rect = under.getBoundingClientRect();
      const after = ev.clientY > rect.top + rect.height / 2;

      list.insertBefore(el, after ? under.nextSibling : under);
      moved = true;
    };

    const up = (ev) => {
      if (ev.pointerId !== down.pointerId) return;

      list.removeEventListener("pointermove", move);
      list.removeEventListener("pointerup", up);
      list.removeEventListener("pointercancel", up);

      if (list.hasPointerCapture(down.pointerId)) list.releasePointerCapture(down.pointerId);

      list.classList.remove("reordering");
      el.classList.remove("dragging");

      if (!moved) return;

      applyOrder(user, Array.from(list.querySelectorAll(".task")).map((row) => row.dataset.task));
      hooks.save();
      renderDay(user, date, hooks);
    };

    list.addEventListener("pointermove", move);
    list.addEventListener("pointerup", up);
    list.addEventListener("pointercancel", up);
  };
}

function updateCountdowns(user) {
  document.querySelectorAll("[data-countdown]").forEach((el) => {
    const task = user.tasks.find((t) => t.id === el.dataset.countdown);
    if (!task) return;

    const deadline = deadlineFor(task, el.dataset.date);
    if (!deadline) return;

    const diff = deadline.getTime() - Date.now();
    const row = el.closest(".task");
    const open = row?.classList.contains("open");

    if (diff <= 0) {
      el.textContent = open ? "Overdue" : "Deadline passed";
      el.classList.add("overdue");
      row?.classList.toggle("overdue", !!open);
    } else {
      el.textContent = `in ${formatRemaining(diff)}`;
      el.classList.remove("overdue");
      row?.classList.remove("overdue");
    }
  });
}
