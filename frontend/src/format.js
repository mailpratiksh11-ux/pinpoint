export const DAY = 86_400_000;

/** Thousands separators for counts. */
export const count = (n) => Number(n).toLocaleString();

export const startOfToday = () => new Date().setHours(0, 0, 0, 0);

export const postedMs = (job) => (job.postedAt ? Date.parse(job.postedAt) : NaN);

/** 0 today, 1 this week, 2 this month, 3 older. Drives pin and dot colour. */
export function freshness(ms) {
  if (!Number.isFinite(ms)) return 3;
  if (ms >= startOfToday()) return 0;
  if (ms >= Date.now() - 7 * DAY) return 1;
  if (ms >= Date.now() - 30 * DAY) return 2;
  return 3;
}

export function ago(ms) {
  if (!Number.isFinite(ms)) return "Date unknown";
  const diff = Date.now() - ms;
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))}m ago`;
  if (diff < DAY) return `${Math.round(diff / 3_600_000)}h ago`;
  if (diff < 30 * DAY) return `${Math.round(diff / DAY)}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Job links come from outside data, so only web links are let through. */
export const safeUrl = (u) => (/^https?:\/\//i.test(u ?? "") ? u : "#");

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

/** "3+ yrs", "2–5 yrs" or "Fresher", and whether it is an estimate from the title. */
export function experienceLabel(job) {
  if (job.expMin == null) return null;
  const estimated = job.expFrom !== "description";
  let text;
  if (job.expMax <= 1) text = "Fresher";
  else if (job.expOpen) text = `${job.expMin}+ yrs`;
  else text = `${job.expMin}–${job.expMax} yrs`;
  return {
    text,
    estimated,
    title: estimated ? "Estimated from the job title" : "From the job description",
  };
}

export function initials(name) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

/** A calm, stable tint per company for its badge. */
export function companyHue(slug) {
  return Math.round(hash(slug) * 360);
}
