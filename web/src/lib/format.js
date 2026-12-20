import {serverNow} from './clock';
export function money(n) {
  const v = Number(n || 0);
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export function timeAgo(ts) {
  if (!Number.isFinite(serverNow())) return dateStr(ts);
  const s = Math.max(1, Math.floor((serverNow() - ts) / 1000));
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}

export function dateStr(ts) {
  const d = new Date(ts);
  return d.toLocaleString('en-IN', { timeZone:'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function toLocalInput(ms) {
  const d = new Date(ms + 330 * 60000);
  return d.toISOString().slice(0, 16);
}

// countdown parts: HH MM SS remaining
export function countdown(ms, now=serverNow()) {
  const t = Math.max(0, Math.ceil((ms-now)/1000)*1000);
  const h = Math.floor(t / 3600000), m1 = Math.floor((t % 3600000) / 60000), s = Math.floor((t % 60000) / 1000);
  return { h, m: m1, s, done: t <= 0 };
}

export function copyText(text) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text; document.body.appendChild(ta); ta.select();
  document.execCommand('copy'); ta.remove();
  return Promise.resolve();
}
