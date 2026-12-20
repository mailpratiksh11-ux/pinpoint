// Filtering, counting, sorting and paging jobs: one implementation shared by
// the server (/api/search) and the static GitHub Pages copy, which runs it in
// the browser. No imports and no DOM, so both sides can load it as is.

export const DAY = 86_400_000;
export const DEFAULT_RANGE = "30d";
export const PAGE_SIZE = 50;

// "today" starts at the person's local midnight (sent as todayStart); the
// others are rolling windows back from now.
export const RANGES = [
  { id: "today", label: "Today", title: "posted today" },
  { id: "24h", label: "Last 24 hours", title: "posted in the last 24 hours", ms: DAY },
  { id: "7d", label: "Last 7 days", title: "posted in the last 7 days", ms: 7 * DAY },
  { id: "30d", label: "Last month", title: "posted in the last month", ms: 30 * DAY },
  { id: "any", label: "Any time", title: "" },
];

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

// "unknown" is a job whose posting doesn't say where the work happens.
export const WORK_MODES = [
  { id: "onsite", label: "On-site" },
  { id: "hybrid", label: "Hybrid" },
  { id: "remote", label: "Remote" },
  { id: "unknown", label: "Not stated" },
];

export const SORTS = ["newest", "experience", "company"];

export const workModeOf = (job) => job.workMode ?? "unknown";

export function matchesExperience(job, bandId) {
  const band = EXPERIENCE.find((b) => b.id === bandId);
  if (!band || band.min === undefined) return true;
  if (job.expMin == null) return false;
  return job.expMin < band.max && job.expMax > band.min;
}

function rangeSince(id, now, todayStart) {
  if (id === "today") return todayStart;
  const range = RANGES.find((r) => r.id === id);
  return range?.ms ? now - range.ms : -Infinity;
}

// ---------- Per-dataset index ----------

// Values worth computing once per dataset rather than on every query. Kept
// under a Symbol, so JSON.stringify never sends them.
const INDEX = Symbol("pinpoint-index");

function indexFor(data) {
  if (!data[INDEX]) {
    const posted = new Float64Array(data.jobs.length);
    const text = new Array(data.jobs.length);
    data.jobs.forEach((job, i) => {
      const t = job.postedAt ? Date.parse(job.postedAt) : NaN;
      posted[i] = Number.isFinite(t) ? t : -Infinity;
      text[i] = `${job.title} ${data.companies?.[job.company]?.name ?? ""}`.toLowerCase();
    });
    Object.defineProperty(data, INDEX, { value: { posted, text } });
  }
  return data[INDEX];
}

// ---------- Query parameters ----------

/**
 * A complete, checked query. Anything missing or unknown falls back to the
 * default, so a hand-typed or old link never breaks the page.
 */
export function normalizeQuery(q = {}) {
  const list = (v) => (Array.isArray(v) ? v : String(v ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean);
  const int = (v, fallback, max) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : fallback;
  };
  const now = int(q.now, Date.now(), Number.MAX_SAFE_INTEGER);
  const exp = list(q.exp).filter((id) => id !== "any" && EXPERIENCE.some((b) => b.id === id));
  return {
    range: RANGES.some((r) => r.id === q.range) ? q.range : DEFAULT_RANGE,
    exp: exp.length ? exp : ["any"],
    roles: list(q.roles),
    modes: list(q.modes).filter((m) => WORK_MODES.some((x) => x.id === m)),
    cities: list(q.cities ?? q.city).filter((c) => c !== "all"),
    q: String(q.q ?? "").trim().toLowerCase().slice(0, 100),
    saved: q.saved == null ? null : list(q.saved).slice(0, 500),
    company: q.company ? String(q.company) : null,
    pinCity: q.pinCity ? String(q.pinCity) : null,
    sort: SORTS.includes(q.sort) ? q.sort : "newest",
    offset: int(q.offset, 0, 1_000_000),
    limit: int(q.limit, PAGE_SIZE, 200),
    pins: q.pins === true || q.pins === "1",
    now,
    todayStart: int(q.todayStart, now - (now % DAY), Number.MAX_SAFE_INTEGER),
  };
}

/** The query as URL parameters, leaving out defaults so URLs stay short. */
export function queryToParams(q) {
  const p = new URLSearchParams();
  if (q.range && q.range !== DEFAULT_RANGE) p.set("range", q.range);
  if (q.exp?.length && !(q.exp.length === 1 && q.exp[0] === "any")) p.set("exp", [...q.exp].join(","));
  if (q.roles?.length) p.set("roles", [...q.roles].join(","));
  if (q.modes?.length) p.set("modes", [...q.modes].join(","));
  if (q.cities?.length) p.set("city", [...q.cities].join(","));
  if (q.q) p.set("q", q.q);
  if (q.saved) p.set("saved", [...q.saved].join(","));
  if (q.company) p.set("company", q.company);
  if (q.pinCity) p.set("pinCity", q.pinCity);
  if (q.sort && q.sort !== "newest") p.set("sort", q.sort);
  if (q.offset) p.set("offset", String(q.offset));
  if (q.limit != null && q.limit !== PAGE_SIZE) p.set("limit", String(q.limit));
  if (q.pins) p.set("pins", "1");
  if (q.now != null) p.set("now", String(q.now));
  if (q.todayStart != null) p.set("todayStart", String(q.todayStart));
  return p;
}

export const paramsToQuery = (params) => normalizeQuery(Object.fromEntries(params));

// ---------- The query ----------

/**
 * One screen of results: the total, a page of jobs, the count each filter
 * option would give (skipping that filter's own choice), the map pins when
 * asked, and the companies those refer to.
 *
 * Counting is one pass: a job failing exactly one of the four faceted
 * filters (date, experience, role, work mode) still counts towards that
 * filter's options, which is what "how many jobs would this option give" means.
 */
export function runQuery(data, query) {
  const q = normalizeQuery(query);
  const { posted, text } = indexFor(data);
  const since = rangeSince(q.range, q.now, q.todayStart);
  const rangeLimits = RANGES.map((r) => [r.id, rangeSince(r.id, q.now, q.todayStart)]);
  const roles = new Set(q.roles);
  const modes = new Set(q.modes);
  const saved = q.saved ? new Set(q.saved) : null;
  // A city filter can name several cities, and "remote" matches remote jobs
  // wherever they are based.
  const cities = new Set(q.cities.filter((c) => c !== "remote"));
  const wantsRemote = q.cities.includes("remote");
  const cityFilter = q.cities.length > 0;
  const counts = {
    range: Object.fromEntries(RANGES.map((r) => [r.id, 0])),
    exp: Object.fromEntries(EXPERIENCE.map((b) => [b.id, 0])),
    modes: Object.fromEntries(WORK_MODES.map((m) => [m.id, 0])),
    roles: {},
  };
  const addRange = (t) => {
    for (const [id, from] of rangeLimits) if (t >= from) counts.range[id]++;
  };
  const addExp = (job) => {
    for (const b of EXPERIENCE) if (matchesExperience(job, b.id)) counts.exp[b.id]++;
  };

  const matches = [];
  const jobs = data.jobs;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    // Filters without counts must pass outright. A remote job matches a
    // remote filter even when it is based in another city.
    if (cityFilter) {
      const inCity = job.cities.some((c) => cities.has(c));
      if (!inCity && !(wantsRemote && job.remote)) continue;
    }
    if (saved && !saved.has(job.id)) continue;
    if (q.q && !text[i].includes(q.q)) continue;
    if (q.company && job.company !== q.company) continue;
    if (q.pinCity && !job.cities.includes(q.pinCity)) continue;

    const t = posted[i];
    const mode = workModeOf(job);
    const okRange = q.range === "any" || t >= since;
    const okExp = q.exp.includes("any") || q.exp.some((band) => matchesExperience(job, band));
    const okRole = !roles.size || roles.has(job.role);
    const okMode = !modes.size || modes.has(mode);
    const fails = !okRange + !okExp + !okRole + !okMode;
    if (fails === 0) {
      matches.push(i);
      addRange(t);
      addExp(job);
      counts.roles[job.role] = (counts.roles[job.role] ?? 0) + 1;
      counts.modes[mode]++;
    } else if (fails === 1) {
      if (!okRange) addRange(t);
      else if (!okExp) addExp(job);
      else if (!okRole) counts.roles[job.role] = (counts.roles[job.role] ?? 0) + 1;
      else counts.modes[mode]++;
    }
  }

  // Sort, newest first unless asked otherwise.
  const name = (i) => data.companies?.[jobs[i].company]?.name ?? jobs[i].company;
  const byNewest = (a, b) => posted[b] - posted[a] || 0;
  if (q.sort === "company") matches.sort((a, b) => name(a).localeCompare(name(b)) || byNewest(a, b));
  else if (q.sort === "experience") matches.sort((a, b) => (jobs[a].expMin ?? 99) - (jobs[b].expMin ?? 99) || byNewest(a, b));
  else matches.sort(byNewest);

  const page = matches.slice(q.offset, q.offset + q.limit).map((i) => jobs[i]);

  // Map pins: one per company and city, with its newest posting for colour.
  let pins;
  if (q.pins) {
    const groups = new Map();
    for (const i of matches) {
      const job = jobs[i];
      for (const city of job.cities) {
        // Keep pins for the chosen cities; remote jobs may sit outside them.
        if (cityFilter && !cities.has(city) && !(wantsRemote && job.remote)) continue;
        const key = `${job.company}|${city}`;
        const pin = groups.get(key);
        if (pin) {
          pin.count++;
          if (posted[i] > pin.newest) pin.newest = posted[i];
        } else {
          groups.set(key, { company: job.company, city, count: 1, newest: posted[i] });
        }
      }
    }
    pins = [...groups.values()];
  }

  // Only the companies this answer mentions.
  const companies = {};
  const addCompany = (slug) => {
    const c = data.companies?.[slug];
    if (c && !companies[slug]) companies[slug] = { name: c.name, offices: c.offices ?? {} };
  };
  for (const job of page) addCompany(job.company);
  for (const pin of pins ?? []) addCompany(pin.company);

  return { generatedAt: data.generatedAt, total: matches.length, offset: q.offset, jobs: page, counts, pins, companies };
}

// ---------- Facts that change only with the data ----------

/** Totals, cities with job counts, and the role catalogue: loaded once per dataset. */
export function buildMeta(data) {
  const perCity = new Map();
  let remote = 0;
  for (const job of data.jobs) {
    for (const c of job.cities) perCity.set(c, (perCity.get(c) ?? 0) + 1);
    if (job.remote) remote++;
  }
  return {
    generatedAt: data.generatedAt,
    jobs: data.jobs.length,
    companies: new Set(data.jobs.map((j) => j.company)).size,
    errors: data.errors ?? [],
    cities: data.cities.map((c) => ({ ...c, jobs: perCity.get(c.id) ?? 0 })),
    remote,
    roles: data.roles ?? [],
    roleGroups: data.roleGroups ?? [],
  };
}
