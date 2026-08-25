import { todayKey } from "./utils.js";
import { statusOf, completedAtOf, failedAtOf } from "./task.js";

function download(filename, mime, contents) {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

export function exportJSON(user) {
  const payload = {
    exportedAt: new Date().toISOString(),
    version: 6,
    user: { id: user.id, name: user.name, createdAt: user.createdAt },
    tasks: user.tasks,
    days: user.days,
  };

  download(`daily-${user.id}-${todayKey()}.json`, "application/json", JSON.stringify(payload, null, 2));
}

function csvCell(value) {
  const s = String(value ?? "");
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function exportCSV(user) {
  const titles = new Map(user.tasks.map((t) => [t.id, t.title]));
  const categories = new Map(user.tasks.map((t) => [t.id, t.category || ""]));

  const deadlines = new Map(
    user.tasks.map((t) => [t.id, t.dueTime || t.scheduledTime || ""]),
  );

  const rows = [["Date", "Task", "Category", "Status", "Completed", "RecordedAt", "Deadline"]];

  Object.keys(user.days)
    .sort()
    .forEach((date) => {
      Object.entries(user.days[date]).forEach(([taskId, value]) => {
        const status = statusOf(value);
        const at = completedAtOf(value) || failedAtOf(value);

        rows.push([
          date,
          titles.get(taskId) || taskId,
          categories.get(taskId) || "",
          status,
          status === "done" ? "yes" : "no",
          at && !Number.isNaN(at.getTime()) ? at.toISOString() : "",
          deadlines.get(taskId) || "",
        ]);
      });
    });

  download(
    `daily-${user.id}-${todayKey()}.csv`,
    "text/csv;charset=utf-8",
    rows.map((r) => r.map(csvCell).join(",")).join("\n"),
  );
}
