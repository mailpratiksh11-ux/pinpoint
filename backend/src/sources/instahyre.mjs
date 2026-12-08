// Instahyre (instahyre.com), read through the JSON search API its own site uses.
//
// Instahyre's pages are Cloudflare-protected, but `/api/v1/job_search` answers
// plain requests. It filters by `job_functions` (one id at a time; 10 is
// Backend Development, 76 Other Software Development) and returns 35 jobs a
// page with title, employer, city, skills and apply URL.
//
// The feed carries no posted date or experience range. To keep these jobs
// usable, each is stamped with the first time Pinpoint saw it (kept in
// backend/data/instahyre-cache.json) instead of inventing an age. The first
// run therefore dates everything from that run; later runs keep the original.
const BASE = "https://www.instahyre.com";
const ENDPOINT = `${BASE}/api/v1/job_search`;
const PER_PAGE = 35; // the API's fixed page size
const MAX_PAGES = 60;
const GAP_MS = Number(process.env.INSTAHYRE_PAUSE_MS ?? 1500);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const NO_COMPANY = /^(confidential|unknown|not disclosed|n\/a|na|-+)$/i;
const NOT_CITY = /^(india|not disclosed|multiple locations|anywhere in india)$/i;

async function getPage({ jobFunction, offset }) {
  const params = new URLSearchParams({ limit: String(PER_PAGE), offset: String(offset) });
  if (jobFunction) params.set("job_functions", String(jobFunction));
  const response = await fetch(`${ENDPOINT}?${params}`, {
    headers: {
      accept: "application/json",
      "user-agent": "pinpoint-job-map/0.4",
      referer: `${BASE}/`,
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 429) throw new Error("HTTP 429 (rate limited)");
  if (!response.ok) throw new Error(`HTTP ${response.status} from Instahyre`);
  return response.json();
}

/**
 * Jobs from Instahyre: for each search (`jobFunction`), up to `pages` pages of
 * 35. `firstSeen` maps a job id to the ISO date it was first read; new jobs are
 * added to it. Jobs without a date use that first-seen date.
 */
export async function readInstahyre({ searches = [], pages = 10 } = {}, { log = () => {}, firstSeen = {} } = {}) {
  const wanted = searches.filter((search) => search?.jobFunction);
  const jobs = [];
  const seen = new Set();
  const errors = [];

  for (const search of wanted) {
    let read = 0;
    for (let page = 0; page < Math.min(pages, MAX_PAGES); page++) {
      if (page > 0) await sleep(GAP_MS);
      let data;
      try {
        data = await getPage({ jobFunction: search.jobFunction, offset: page * PER_PAGE });
      } catch (error) {
        let message = String(error.message ?? error);
        // A 429 clears in a few seconds; retry once before giving up.
        if (/429/.test(message)) {
          await sleep(3000);
          try {
            data = await getPage({ jobFunction: search.jobFunction, offset: page * PER_PAGE });
          } catch (retryError) {
            message = String(retryError.message ?? retryError);
          }
        }
        if (!data) {
          if (!read) errors.push({ search: search.jobFunction, error: message });
          log(`  Instahyre function ${search.jobFunction}: page ${page + 1} failed (${message}), keeping ${read} jobs`);
          break;
        }
      }
      const list = data.objects ?? [];
      for (const j of list) {
        const id = j.id ? `ih-${j.id}` : null;
        const title = text(j.title);
        const company = text(j.employer?.company_name);
        if (!id || !title || !company || NO_COMPANY.test(company) || seen.has(id)) continue;
        seen.add(id);
        const stamped = firstSeen[id] ?? new Date().toISOString();
        firstSeen[id] = stamped;
        const locations = text(j.locations)
          .split(",")
          .map((part) => text(part))
          .filter((part) => part && !NOT_CITY.test(part));
        read++;
        jobs.push({
          id,
          title,
          company,
          url: j.public_url ?? null,
          postedAt: stamped,
          locations,
          department: null,
          description: Array.isArray(j.keywords) ? j.keywords.join(", ") : "",
          level: null,
        });
      }
      if (list.length < PER_PAGE) break;
    }
    if (read) log(`  Instahyre function ${search.jobFunction}: ${read} jobs`);
  }

  if (errors.length && !jobs.length) throw new Error(`every Instahyre search failed (${errors[0].error})`);
  return jobs;
}
