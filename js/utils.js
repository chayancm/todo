export function todayKey() {
  return keyFromDate(new Date());
}

export function keyFromDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function offsetKey(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return keyFromDate(d);
}

export function dateFromKey(key) {
  return new Date(`${key}T00:00:00`);
}

export function escapeHTML(value) {
  return String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;");
}

export function formatDate(key, options = {weekday:"long",month:"long",day:"numeric",year:"numeric"}) {
  return dateFromKey(key).toLocaleDateString(undefined, options);
}

export function formatTime(time) {
  const [h,m] = time.split(":").map(Number);
  const d = new Date();
  d.setHours(h,m,0,0);
  return d.toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"});
}

export function percentage(done,total) {
  return total ? Math.round(done / total * 100) : 0;
}

export function formatRelativeTime(iso) {
  if (!iso) return "never";

  const diffMs = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diffMs / 1000);

  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;

  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;

  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;

  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;

  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatRemaining(ms) {
  const s = Math.floor(ms/1000);
  const days = Math.floor(s/86400);
  const hours = Math.floor((s%86400)/3600);
  const minutes = Math.floor((s%3600)/60);
  const seconds = s%60;
  if(days) return `${days}d ${hours}h`;
  if(hours) return `${hours}h ${minutes}m`;
  if(minutes) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}
