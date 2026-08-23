import { offsetKey, dateFromKey, percentage, escapeHTML } from "../utils.js";
import { tasksForDate, getDay } from "./day.js";

export function renderInsights(user) {
  const dates = Array.from({length:7},(_,i)=>offsetKey(-i));
  let completed=0,total=0;

  dates.forEach(d=>{
    const tasks=tasksForDate(user,d), day=getDay(user,d);
    completed += tasks.filter(t=>day[t.id]).length;
    total += tasks.length;
  });

  document.getElementById("weekRate").textContent=`${percentage(completed,total)}%`;
  document.getElementById("average").textContent=(completed/7).toFixed(1);
  document.getElementById("taskTotal").textContent=user.tasks.filter(t=>t.scheduleType!=="scheduled"&&t.active!==false).length;

  let best=null,bestRate=-1;
  dates.forEach(d=>{
    const tasks=tasksForDate(user,d),day=getDay(user,d);
    if(!tasks.length)return;
    const r=percentage(tasks.filter(t=>day[t.id]).length,tasks.length);
    if(r>bestRate){bestRate=r;best=d;}
  });
  document.getElementById("bestDay").textContent=best?dateFromKey(best).toLocaleDateString(undefined,{weekday:"short"}):"—";

  const daily=user.tasks.filter(t=>t.scheduleType!=="scheduled"&&t.active!==false);
  document.getElementById("performance").innerHTML=daily.length?daily.map(t=>{
    let done=0;dates.forEach(d=>{if(getDay(user,d)[t.id])done++;});
    const r=percentage(done,7);
    return `<div class="performance-row"><span>${escapeHTML(t.title)}</span><div class="bar"><div class="bar-fill" style="width:${r}%"></div></div><span>${r}%</span></div>`;
  }).join(""):`<p style="color:#8b8478">Add daily tasks to see performance.</p>`;

  const patterns=[];
  if(total)patterns.push(`Your completion rate over the last 7 days is ${percentage(completed,total)}%.`);
  if(daily.length>5)patterns.push("You have more than 5 daily tasks. Watch whether the list becomes too heavy.");
  const perf=daily.map(t=>({t,done:dates.filter(d=>getDay(user,d)[t.id]).length})).sort((a,b)=>a.done-b.done);
  if(perf[0]&&perf[0].done<=3)patterns.push(`${perf[0].t.title} is your least consistent task this week.`);
  const bestTask=[...perf].sort((a,b)=>b.done-a.done)[0];
  if(bestTask&&bestTask.done>=6)patterns.push(`${bestTask.t.title} has been very consistent this week.`);
  if(!patterns.length)patterns.push("Keep completing tasks. More history will make these insights smarter.");
  document.getElementById("patterns").innerHTML=patterns.map(p=>`<div class="pattern">• ${escapeHTML(p)}</div>`).join("");
}
