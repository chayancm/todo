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
