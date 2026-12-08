// Indeed, Naukri, Glassdoor and other boards, read through Google for Jobs.
//
// Most of these refuse direct reads: Naukri answers its search API with
// "406 recaptcha required", while Indeed, Glassdoor, Foundit and Instahyre
// answer server requests with 403. Google for Jobs indexes all of them, and
// SerpApi serves that index as JSON, so this reader asks SerpApi for each
// search and keeps the postings Google attributes to the boards below.
//
// Each search costs one SerpApi credit, so results are cached in
// backend/data/metasearch-cache.json and reused until they age out. The
// reader only runs when SERPAPI_KEY is set.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const ENDPOINT = "https://serpapi.com/search.json";
const PER_PAGE = 10; // Google for Jobs returns ten listings a page
const GAP_MS = Number(process.env.METASEARCH_PAUSE_MS ?? 1_200);

/** Boards worth taking from Google. LinkedIn is left out: it has its own reader. */
export const DEFAULT_PUBLISHERS = [
  "indeed",
  "naukri",
  "glassdoor",
  "ziprecruiter",
  "foundit",
  "instahyre",
  "cutshort",
  "timesjobs",
  "shine",
  "wellfound",
  "hirist",
  "internshala",
  "apna",
];

/** How each board is named on the site. */
const BOARD_NAMES = {
  indeed: "Indeed",
  naukri: "Naukri",
  glassdoor: "Glassdoor",
  ziprecruiter: "ZipRecruiter",
  foundit: "Foundit",
  monster: "Monster",
  instahyre: "Instahyre",
  cutshort: "Cutshort",
  timesjobs: "TimesJobs",
  shine: "Shine",
  wellfound: "Wellfound",
  angel: "Wellfound",
  hirist: "Hirist",
  internshala: "Internshala",
  apna: "Apna",
  linkedin: "LinkedIn",
  simplyhired: "SimplyHired",
  bebee: "BeBee",
  bayt: "Bayt",
  dice: "Dice",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** "7 days ago", "Just posted", "30+ days ago" → an ISO date, or null. */
export function relativeDate(phrase, now = Date.now()) {
  if (!phrase) return null;
  const text = String(phrase).toLowerCase();
  if (/just posted|today|moments? ago/.test(text)) return new Date(now).toISOString();
  const match = text.match(/(\d+)\+?\s*(minute|hour|day|week|month)s?\s*ago/);
  if (!match) return null;
  const unit = { minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000, month: 2_592_000_000 };
  return new Date(now - Number(match[1]) * unit[match[2]]).toISOString();
}

const hostOf = (link) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

const mentionsBoard = (text, token) =>
  new RegExp(`(^|[^a-z0-9])${token.replace(/[^a-z0-9]/g, "")}([^a-z0-9]|$)`).test(text.toLowerCase());

/** Which wanted board listed this posting, or null. */
function publisherOf(job, wanted) {
  const via = `${job.via ?? ""}`;
  const first = job.apply_options?.[0];
  const primary = `${first?.title ?? ""} ${hostOf(first?.link)}`;
  return wanted.find((name) => mentionsBoard(via, name)) ?? wanted.find((name) => mentionsBoard(primary, name)) ?? null;
}

/** The apply link on the board that listed it, else the first link Google offers. */
function applyLink(job, publisher) {
  const options = job.apply_options ?? [];
  const onBoard = options.find((option) => mentionsBoard(hostOf(option.link), publisher));
  return onBoard?.link ?? options.find((option) => option.link)?.link ?? job.share_link ?? null;
}

const slug = (s) => `${s ?? ""}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

function idOf(job) {
  const raw = `${job.job_id ?? ""}`.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
  return `gj-${raw || slug(`${job.title}-${job.company_name}-${job.location}`)}`;
}

/**
 * Google for Jobs results → the shape refresh.mjs wants. Keeps only postings
 * published by one of `publishers`, so a company-board job Google also lists
 * under another board is not added twice.
 */
export function parseGoogleJobs(data, { publishers = DEFAULT_PUBLISHERS, now = Date.now() } = {}) {
  const wanted = publishers.map((name) => name.toLowerCase());
  const jobs = [];
  const seen = new Set();
  for (const job of data.jobs_results ?? []) {
    if (!job.title || !job.company_name) continue;
    const publisher = publisherOf(job, wanted);
    if (!publisher) continue;
    const url = applyLink(job, publisher);
    if (!url) continue;
    const id = idOf(job);
    if (seen.has(id)) continue;
    seen.add(id);
    const remote = job.detected_extensions?.work_from_home === true || /\bremote\b/i.test(job.location ?? "");
    const postedAt =
      relativeDate(job.detected_extensions?.posted_at, now) ??
      relativeDate((job.extensions ?? []).find((e) => /ago|posted|today/i.test(e)), now);
    jobs.push({
      id,
      title: job.title,
      company: job.company_name,
      url,
      postedAt,
      locations: [...new Set([job.location, remote ? "Remote" : null].filter(Boolean))],
      department: null,
      workMode: remote ? "remote" : null,
      description: job.description ?? "",
      source: BOARD_NAMES[publisher] ?? publisher.replace(/\b\w/g, (c) => c.toUpperCase()),
    });
  }
  return jobs;
}

/**
 * Runs every search in backend/metasearch.json, one at a time. Results are
 * cached for `ttlHours` so an hourly refresh does not spend a credit each
 * time; pass 0 to always ask SerpApi.
 */
export async function readGoogleJobs(
  { queries = [], gl = "in", hl = "en", pages = 1, publishers = DEFAULT_PUBLISHERS },
  { key, cacheFile, ttlHours = 48, monthlyBudget = 200, log = () => {} } = {},
) {
  if (!key) throw new Error("SERPAPI_KEY is not set");
  const wanted = queries.filter((search) => search?.q);
  if (!wanted.length) return [];
  const cache = cacheFile ? await readCache(cacheFile) : {};
  const now = Date.now();
  const ttlMs = Math.max(0, ttlHours) * 3_600_000;
  // Successful searches are the only ones SerpApi bills; keep the month's
  // count beside the cache so an hourly refresh cannot outrun the plan.
  const month = new Date(now).toISOString().slice(0, 7);
  const usage = cache._usage?.month === month ? cache._usage : { month, used: 0 };
  const budget = monthlyBudget > 0 ? monthlyBudget : Infinity;
  const jobs = [];
  const seen = new Set();
  let searched = 0;
  let errors = 0;
  let stopped = false;

  for (const search of wanted) {
    const cacheKey = [search.q, search.location, gl, hl].filter(Boolean).join("|");
    const cached = cache[cacheKey];
    const fresh = cached?.results?.length && ttlMs && now - Date.parse(cached.fetchedAt) < ttlMs;
    let results;
    if (fresh) {
      results = cached.results;
      log(`  Google for Jobs "${search.q}": ${results.length} cached results`);
    } else if (stopped || usage.used >= budget) {
      // Out of searches (or SerpApi refused the key): an old page beats none.
      results = cached?.results ?? [];
      if (results.length) log(`  Google for Jobs "${search.q}": using ${results.length} cached results`);
      if (!stopped && usage.used >= budget) {
        log(`  Google for Jobs: monthly budget of ${budget} searches spent, using cache until next month`);
        stopped = true;
      }
    } else {
      results = [];
      try {
        for (let page = 0; page < Math.min(pages, 10); page++) {
          if (usage.used >= budget) break;
          if (searched) await sleep(GAP_MS);
          const data = await getSerpApi({
            engine: "google_jobs",
            q: search.location ? `${search.q} in ${search.location}` : search.q,
            gl,
            hl,
            start: String(page * PER_PAGE),
            api_key: key,
          });
          usage.used++; // only a successful response is billed
          searched++;
          const list = data.jobs_results ?? [];
          results.push(...list);
          if (list.length < PER_PAGE) break;
        }
      } catch (error) {
        errors++;
        log(`  Google for Jobs "${search.q}": failed (${error.message ?? error})`);
        // A bad key or an exhausted plan will fail every search: stop asking.
        if (/HTTP (401|402|429)/.test(error.message ?? "")) stopped = true;
        if (cached?.results?.length) {
          results = cached.results;
          log(`  Google for Jobs "${search.q}": using ${results.length} cached results`);
        }
      }
      if (results.length) {
        cache[cacheKey] = { fetchedAt: new Date(now).toISOString(), results };
      }
    }

    for (const job of parseGoogleJobs({ jobs_results: results }, { publishers, now })) {
      if (seen.has(job.id)) continue;
      seen.add(job.id);
      jobs.push(job);
    }
  }

  cache._usage = usage;
  if (cacheFile) await writeCache(cacheFile, cache);
  if (!jobs.length && errors === wanted.length) throw new Error("every Google for Jobs search failed");
  const spent = budget === Infinity ? `${usage.used} used` : `${usage.used}/${monthlyBudget} used`;
  log(`  Google for Jobs: ${jobs.length} board jobs (${searched} searched, ${spent} this month)`);
  return jobs;
}

async function getSerpApi(params) {
  const response = await fetch(`${ENDPOINT}?${new URLSearchParams(params)}`, {
    headers: { accept: "application/json", "user-agent": "pinpoint-job-map/0.4" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status} from SerpApi${body ? `: ${body.slice(0, 120)}` : ""}`);
  }
  const data = await response.json();
  if (data.error) throw new Error(`SerpApi: ${data.error}`);
  return data;
}

async function readCache(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return {}; // no cache yet
  }
}

async function writeCache(file, cache) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(cache));
  await rename(`${file}.tmp`, file);
}
