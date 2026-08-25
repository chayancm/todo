import { offsetKey, dateFromKey, percentage, escapeHTML, formatDate } from "../utils.js";
import { tasksForDate, peekDay, isDone, recurringTasks } from "../task.js";
import { currentStreak, longestStreak, streakHistory } from "../streak.js";
import {
  rangeRate, weekdayStats, monthlyTrend, rollingAverage, perfectDaysCount,
  timeOfDayStats, averageCompletionHour, taskConsistency, staleTasks, categoryStats,
  failureRange, failureLeaders, failuresByWeekday,
} from "../analytics.js";

const set = (id, value) => {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
};

const fill = (id, html) => {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
};

/*
 * `variant` exists so failure bars don't read as achievement: a long bar in
 * the failures panel is bad news and shouldn't be the same colour as a long
 * bar in the completion panels.
 */
function bars(rows, variant = "") {
  if (!rows.length) return `<p class="muted-note">Not enough data yet.</p>`;

  return rows.map(r =>
    `<div class="performance-row"><span>${escapeHTML(r.label)}</span><div class="bar"><div class="bar-fill ${variant}" style="width:${r.rate}%"></div></div><span>${r.rate}%</span></div>`
  ).join("");
}

function formatHour(value) {
  if (value === null) return "—";
  const h = Math.floor(value);
  const m = Math.round((value - h) * 60);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function renderInsights(user, hooks = {}) {
  const dates = Array.from({ length: 7 }, (_, i) => offsetKey(-i));
  const week = rangeRate(user, 0, 6);
  const prevWeek = rangeRate(user, 7, 13);

  set("weekRate", `${week.rate}%`);
  set("average", (week.done / 7).toFixed(1));
  set("taskTotal", recurringTasks(user).length);
  set("currentStreak", currentStreak(user));
  set("longestStreak", longestStreak(user));
  set("perfectDays", perfectDaysCount(user));

  let best = null, bestRate = -1;
  dates.forEach(d => {
    const tasks = tasksForDate(user, d), day = peekDay(user, d);
    if (!tasks.length) return;
    const r = percentage(tasks.filter(t => isDone(day[t.id])).length, tasks.length);
    if (r > bestRate) { bestRate = r; best = d; }
  });
  set("bestDay", best ? dateFromKey(best).toLocaleDateString(undefined, { weekday: "short" }) : "—");

  const delta = week.total && prevWeek.total ? week.rate - prevWeek.rate : null;
  set("weekDelta", delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta}%`);
  const deltaEl = document.getElementById("weekDelta");
  if (deltaEl) {
    deltaEl.classList.toggle("up", delta !== null && delta > 0);
    deltaEl.classList.toggle("down", delta !== null && delta < 0);
  }

  // Per-task performance, last 7 days
  const recurring = recurringTasks(user);
  fill("performance", recurring.length
    ? recurring.map(t => {
        const done = dates.filter(d => isDone(peekDay(user, d)[t.id])).length;
        const scheduled = dates.filter(d => tasksForDate(user, d).some(x => x.id === t.id)).length;
        const r = percentage(done, scheduled);
        return `<div class="performance-row"><span>${escapeHTML(t.title)}</span><div class="bar"><div class="bar-fill" style="width:${r}%"></div></div><span>${r}%</span></div>`;
      }).join("")
    : `<div class="empty-state small"><p>No daily tasks yet</p><span>Add a recurring task to see performance here.</span><button type="button" id="insightsAddTask">+ Add a task</button></div>`);

  const insightsAdd = document.getElementById("insightsAddTask");
  if (insightsAdd) {
    insightsAdd.onclick = () => {
      document.querySelector('[data-tab="today"]').click();
      document.getElementById("addTaskButton").click();
    };
  }

  // Consistency over 30 and 90 days
  const c30 = taskConsistency(user, 30);
  const c90 = taskConsistency(user, 90);
  const byId = new Map(c90.map(c => [c.task.id, c]));

  fill("consistency", c30.length
    ? c30.map(c => {
        const long = byId.get(c.task.id);
        return `<div class="consistency-row">
          <span class="consistency-name">${escapeHTML(c.task.title)}</span>
          <div class="bar"><div class="bar-fill" style="width:${c.rate}%"></div></div>
          <span class="consistency-figures">${c.rate}% <small>30d</small> · ${long ? long.rate : 0}% <small>90d</small></span>
        </div>`;
      }).join("")
    : `<p class="muted-note">Add a recurring task to track consistency.</p>`);

  const rolling = rollingAverage(user, 14);
  fill("rollingChart", bars(rolling.filter(r => r.total > 0)));

  fill("weekdayChart", bars(weekdayStats(user)));

  const trend = monthlyTrend(user);
  fill("monthlyChart", bars(trend.filter(m => m.total > 0)));

  const cats = categoryStats(user);
  fill("categoryChart", cats.length > 1 || (cats[0] && cats[0].label !== "Uncategorised")
    ? bars(cats)
    : `<p class="muted-note">Tag tasks with a category to compare them here.</p>`);

  // Time of day
  const tod = timeOfDayStats(user);
  fill("timeOfDay", tod.timed
    ? bars(tod.slots) + (tod.untimed ? `<p class="muted-note">${tod.untimed} older completion${tod.untimed === 1 ? "" : "s"} had no recorded time.</p>` : "")
    : `<p class="muted-note">Completion times are recorded from now on. Check back in a few days.</p>`);

  const thisMonthHour = averageCompletionHour(user, 0, 29);
  const lastMonthHour = averageCompletionHour(user, 30, 59);
  set("avgFinishTime", formatHour(thisMonthHour));

  const velocityEl = document.getElementById("velocityNote");
  if (velocityEl) {
    if (thisMonthHour === null || lastMonthHour === null) {
      velocityEl.textContent = "Not enough timed history to compare yet.";
    } else {
      const diff = lastMonthHour - thisMonthHour;
      const mins = Math.abs(Math.round(diff * 60));
      velocityEl.textContent = mins < 10
        ? "You're finishing at about the same time as last month."
        : `You're finishing ${mins} minutes ${diff > 0 ? "earlier" : "later"} than last month.`;
    }
  }

  // Failures
  const failWeek = failureRange(user, 0, 6);
  const failMonth = failureRange(user, 0, 29);

  set("failedWeek", failWeek.failed);
  set("failureRate", `${failMonth.rate}%`);

  const leaders = failureLeaders(user);

  fill("failureLeaders", leaders.length
    ? leaders.map(l => `<div class="stale-row">
        <span>${escapeHTML(l.task.title)}</span>
        <span class="muted-note">${l.failed} of ${l.scheduled} days · ${l.rate}%</span>
        <span class="muted-note">last ${formatDate(l.lastFailed, { month: "short", day: "numeric" })}</span>
      </div>`).join("")
    : `<p class="muted-note">Nothing marked failed in the last 30 days.</p>`);

  fill("failureWeekday", failMonth.failed
    ? `<div class="panel-header sub"><h3>By weekday</h3><span>Last 12 weeks</span></div>${bars(failuresByWeekday(user).filter(w => w.total > 0), "bad")}`
    : "");

  // Streak history
  const streaks = streakHistory(user);
  fill("streakHistory", streaks.length
    ? streaks.map(s => `<div class="streak-row">
        <strong>${s.length} days</strong>
        <span>${formatDate(s.start, { month: "short", day: "numeric" })} – ${formatDate(s.end, { month: "short", day: "numeric" })}</span>
        <span class="muted-note">${s.brokenOn ? `broke ${formatDate(s.brokenOn, { month: "short", day: "numeric" })}` : "ongoing"}</span>
      </div>`).join("")
    : `<p class="muted-note">Complete every task on two days in a row to start a streak.</p>`);

  // Stale tasks
  const stale = staleTasks(user);
  fill("staleTasks", stale.length
    ? stale.map(s => `<div class="stale-row">
        <span>${escapeHTML(s.task.title)}</span>
        <span class="muted-note">${s.lastDone ? `last done ${s.since} days ago` : "never completed"}</span>
        <button type="button" class="link-button" data-archive="${escapeHTML(s.task.id)}">Archive</button>
      </div>`).join("")
    : `<p class="muted-note">Nothing is going stale. Every task has been done recently.</p>`);

  document.querySelectorAll("[data-archive]").forEach(btn => {
    btn.onclick = () => hooks.archiveTask?.(btn.dataset.archive);
  });

  fill("patterns", buildPatterns(user, { week, prevWeek, dates, recurring, trend, stale, cats, failWeek, leaders }).map(p =>
    `<div class="pattern">• ${escapeHTML(p)}</div>`
  ).join(""));
}

function buildPatterns(user, { week, prevWeek, dates, recurring, trend, stale, cats, failWeek, leaders }) {
  const patterns = [];

  if (failWeek?.failed) {
    patterns.push(`You marked ${failWeek.failed} task${failWeek.failed === 1 ? "" : "s"} failed this week.`);

    if (leaders?.length && leaders[0].failed >= 3) {
      patterns.push(`${leaders[0].task.title} is the one you give up on most — ${leaders[0].failed} times in 30 days.`);
    }
  }

  if (week.total) patterns.push(`Your completion rate over the last 7 days is ${week.rate}%.`);

  if (week.total && prevWeek.total) {
    const diff = week.rate - prevWeek.rate;
    if (diff >= 5) patterns.push(`That's ${diff}% better than the week before.`);
    else if (diff <= -5) patterns.push(`That's ${Math.abs(diff)}% down on the week before.`);
    else patterns.push("You're holding steady week to week.");
  }

  if (recurring.length > 5) patterns.push("You have more than 5 recurring tasks. Watch whether the list becomes too heavy.");

  const perf = recurring
    .map(t => ({ t, done: dates.filter(d => isDone(peekDay(user, d)[t.id])).length }))
    .sort((a, b) => a.done - b.done);

  if (perf[0] && perf[0].done <= 3) patterns.push(`${perf[0].t.title} is your least consistent task this week.`);

  const bestTask = perf[perf.length - 1];
  if (bestTask && bestTask.done >= 6) patterns.push(`${bestTask.t.title} has been very consistent this week.`);

  const wSorted = weekdayStats(user).filter(s => s.total > 0).sort((a, b) => b.rate - a.rate);
  if (wSorted.length > 1) {
    patterns.push(`${wSorted[0].label}s are your strongest days at ${wSorted[0].rate}%.`);
    const worst = wSorted[wSorted.length - 1];
    if (worst.rate < wSorted[0].rate) patterns.push(`${worst.label}s tend to be your toughest at ${worst.rate}%.`);
  }

  const months = trend.filter(m => m.total > 0);
  if (months.length >= 2) {
    const bestMonth = months.reduce((a, b) => (b.rate > a.rate ? b : a));
    const worstMonth = months.reduce((a, b) => (b.rate < a.rate ? b : a));
    if (bestMonth.label !== worstMonth.label) {
      patterns.push(`${bestMonth.label} was your best month at ${bestMonth.rate}%, ${worstMonth.label} your weakest at ${worstMonth.rate}%.`);
    }
  }

  const streakNow = currentStreak(user);
  const bestStreak = longestStreak(user);
  if (streakNow >= 3) patterns.push(`You're on a ${streakNow}-day streak. Keep it going.`);
  if (bestStreak >= 7 && bestStreak !== streakNow) patterns.push(`Your longest streak so far is ${bestStreak} days.`);

  if (stale.length) {
    patterns.push(`${stale.length} task${stale.length === 1 ? " hasn't" : "s haven't"} been completed in two weeks. Consider archiving.`);
  }

  const realCats = cats.filter(c => c.label !== "Uncategorised" && c.total > 0);
  if (realCats.length >= 2) {
    const top = realCats[0];
    const bottom = realCats[realCats.length - 1];
    if (top.rate !== bottom.rate) {
      patterns.push(`${top.label} tasks land ${top.rate}% of the time versus ${bottom.rate}% for ${bottom.label}.`);
    }
  }

  if (!patterns.length) patterns.push("Keep completing tasks. More history will make these insights smarter.");

  return patterns;
}
