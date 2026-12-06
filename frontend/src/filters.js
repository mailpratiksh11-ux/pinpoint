import { DAY, startOfToday, postedMs } from "./format.js";

// "today" starts at local midnight; the others are rolling windows from now.
export const RANGES = [
  { id: "today", label: "Today", title: "posted today", since: startOfToday },
  { id: "24h", label: "Last 24 hours", title: "posted in the last 24 hours", since: () => Date.now() - DAY },
  { id: "7d", label: "Last 7 days", title: "posted in the last 7 days", since: () => Date.now() - 7 * DAY },
  { id: "30d", label: "Last month", title: "posted in the last month", since: () => Date.now() - 30 * DAY },
  { id: "any", label: "Any time", title: "", since: () => -Infinity },
];

export const DEFAULT_RANGE = "30d";

// A job matches a band when its years overlap it: a "3+ yrs" job (3 to 6)
// shows for 3–5 and 5–8, but not for 1–3.
export const EXPERIENCE = [
  { id: "any", label: "Any experience" },
  { id: "0-1", label: "Fresher, 0–1 years", min: 0, max: 1 },
  { id: "1-3", label: "1–3 years", min: 1, max: 3 },
  { id: "3-5", label: "3–5 years", min: 3, max: 5 },
  { id: "5-8", label: "5–8 years", min: 5, max: 8 },
  { id: "8+", label: "8+ years", min: 8, max: 99 },
];

export const SORTS = ["newest", "experience", "company"];

// "unknown" is a job whose posting doesn't say where the work happens.
export const WORK_MODES = [
  { id: "onsite", label: "On-site" },
  { id: "hybrid", label: "Hybrid" },
  { id: "remote", label: "Remote" },
  { id: "unknown", label: "Not stated" },
];

export const workModeOf = (job) => job.workMode ?? "unknown";

export function createState() {
  return {
    range: DEFAULT_RANGE,
    exp: "any",
    modes: new Set(),
    roles: new Set(),
    city: "all",
    savedOnly: false,
    q: "",
    sort: "newest",
    shown: 50,
  };
}

export function resetFilters(state) {
  Object.assign(state, { range: DEFAULT_RANGE, exp: "any", city: "all", savedOnly: false, q: "" });
  state.roles.clear();
  state.modes.clear();
}

export function matchesExperience(job, bandId) {
  const band = EXPERIENCE.find((b) => b.id === bandId);
  if (!band || band.min === undefined) return true;
  if (job.expMin == null) return false;
  return job.expMin < band.max && job.expMax > band.min;
}

/**
 * Jobs passing every filter except the one named in `skip`.
 * Skipping one filter is how each option shows how many jobs it would give.
 */
export function filterJobs(data, state, saved, skip) {
  const since = RANGES.find((r) => r.id === state.range).since();
  const q = state.q.trim().toLowerCase();
  return data.jobs.filter((job) => {
    if (skip !== "range" && state.range !== "any" && !(postedMs(job) >= since)) return false;
    if (skip !== "exp" && !matchesExperience(job, state.exp)) return false;
    if (skip !== "roles" && state.roles.size && !state.roles.has(job.role)) return false;
    if (skip !== "modes" && state.modes.size && !state.modes.has(workModeOf(job))) return false;
    if (skip !== "city") {
      if (state.city === "remote" ? !job.remote : state.city !== "all" && !job.cities.includes(state.city)) return false;
    }
    if (skip !== "saved" && state.savedOnly && !saved.has(job.id)) return false;
    if (q) {
      const company = data.companies[job.company]?.name ?? "";
      if (!job.title.toLowerCase().includes(q) && !company.toLowerCase().includes(q)) return false;
    }
    return true;
  });
}

export function sortJobs(jobs, sort, data) {
  const byNewest = (a, b) => (postedMs(b) || 0) - (postedMs(a) || 0);
  const sorted = [...jobs];
  if (sort === "company") {
    const name = (j) => data.companies[j.company]?.name ?? j.company;
    sorted.sort((a, b) => name(a).localeCompare(name(b)) || byNewest(a, b));
  } else if (sort === "experience") {
    sorted.sort((a, b) => (a.expMin ?? 99) - (b.expMin ?? 99) || byNewest(a, b));
  } else {
    sorted.sort(byNewest);
  }
  return sorted;
}

/** Filters live in the address so a view can be shared as a link. */
export function readUrl(state, data) {
  const p = new URLSearchParams(location.search);
  if (RANGES.some((r) => r.id === p.get("range"))) state.range = p.get("range");
  if (EXPERIENCE.some((b) => b.id === p.get("exp"))) state.exp = p.get("exp");
  // A role can be a family ("eng_backend") or a whole group ("engineering").
  for (const r of (p.get("role") ?? "").split(",")) {
    if (data.roles.some((x) => x.id === r)) state.roles.add(r);
    else for (const family of data.roles.filter((x) => x.group === r)) state.roles.add(family.id);
  }
  for (const m of (p.get("mode") ?? "").split(",")) if (WORK_MODES.some((x) => x.id === m)) state.modes.add(m);
  const city = p.get("city");
  if (city === "remote" || data.cities.some((c) => c.id === city)) state.city = city;
  if (SORTS.includes(p.get("sort"))) state.sort = p.get("sort");
  state.savedOnly = p.get("saved") === "1";
  state.q = p.get("q") ?? "";
}

export function writeUrl(state) {
  const p = new URLSearchParams();
  if (state.range !== DEFAULT_RANGE) p.set("range", state.range);
  if (state.exp !== "any") p.set("exp", state.exp);
  if (state.roles.size) p.set("role", [...state.roles].join(","));
  if (state.modes.size) p.set("mode", [...state.modes].join(","));
  if (state.city !== "all") p.set("city", state.city);
  if (state.savedOnly) p.set("saved", "1");
  if (state.sort !== "newest") p.set("sort", state.sort);
  if (state.q) p.set("q", state.q);
  const query = p.toString();
  history.replaceState(null, "", query ? `?${query}` : location.pathname);
}
