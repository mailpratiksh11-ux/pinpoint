// Foundit (foundit.in, formerly Monster India), read through the JSON
// middleware its own search page calls.
//
// The search page is client-rendered, but the endpoint behind it
// (`/middleware/jobsearch`) answers plain requests when given a same-origin
// `Referer`. Each result carries the title, employer, cities, posted date,
// experience range and the listing URL. Akamai blocks the HTML routes but
// lets the middleware JSON through, so no key or proxy is needed.
//
// Pages are requested with `limit` and `start`; the API returns a few extra
// related cards per page, so results are de-duplicated by job id.
const BASE = "https://www.foundit.in";
const ENDPOINT = `${BASE}/middleware/jobsearch`;
const PER_PAGE = 100;
const MAX_PAGES = 20;
const GAP_MS = Number(process.env.FOUNDIT_PAUSE_MS ?? 1200);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

/** Placeholder employer names a few postings use instead of a company. */
const NO_COMPANY = /^(confidential|unknown|not disclosed|n\/a|na|-+)$/i;
const NOT_CITY = /^(india|not disclosed|multiple locations|anywhere in india)$/i;

/** The years Foundit gives as two objects, as the "min-max" the classifier reads. */
export function experienceRange(min, max) {
  const low = Number(min?.years);
  const high = Number(max?.years);
  const hasLow = Number.isFinite(low) && low >= 0;
  const hasHigh = Number.isFinite(high) && high > 0;
  if (hasLow && hasHigh && high > low) return `${low}-${high}`;
  if (hasLow && low > 0) return `${low}`;
  if (hasHigh) return `${high}`;
  return null;
}

async function getPage({ query, location, start }) {
  const params = new URLSearchParams({ query, limit: String(PER_PAGE), start: String(start) });
  if (location) params.set("locations", location);
  const referer = `${BASE}/srp/results?query=${encodeURIComponent(query)}${location ? `&locations=${encodeURIComponent(location)}` : ""}`;
  const response = await fetch(`${ENDPOINT}?${params}`, {
    headers: {
      accept: "application/json, text/plain, */*",
      "user-agent": "pinpoint-job-map/0.4",
      referer,
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from Foundit`);
  const data = await response.json();
  const answer = data?.jobSearchResponse;
  if (!answer) throw new Error(`Foundit answered nothing (${data?.jobSearchStatusText ?? "no status"})`);
  return {
    jobs: Object.values(answer.data ?? {}),
    total: Number(answer.meta?.paging?.total) || null,
  };
}

/**
 * Jobs from Foundit: for each search, `pages` pages of about 100. A failed
 * page keeps the pages already read; a failed first page is only an error for
 * that search. Searches are { query, location? }.
 */
export async function readFoundit({ searches = [], pages = 2 } = {}, { log = () => {} } = {}) {
  const wanted = searches.filter((search) => search?.query);
  const jobs = [];
  const seen = new Set();
  const errors = [];

  for (const search of wanted) {
    let read = 0;
    for (let page = 0; page < Math.min(pages, MAX_PAGES); page++) {
      if (page > 0) await sleep(GAP_MS);
      let answer;
      try {
        answer = await getPage({ query: search.query, location: search.location, start: page * PER_PAGE });
      } catch (error) {
        const message = String(error.message ?? error);
        if (!read) errors.push({ search: search.query, error: message });
        log(`  Foundit "${search.query}": page ${page + 1} failed (${message}), keeping ${read} jobs`);
        break;
      }
      let fresh = 0;
      for (const j of answer.jobs) {
        const id = j.jobId ? `fd-${j.jobId}` : null;
        const title = text(j.title);
        const company = text(j.companyName);
        if (!id || !title || !company || NO_COMPANY.test(company) || seen.has(id)) continue;
        const created = Number(j.createdAt);
        const locations = text(j.locations)
          .split(",")
          .map((part) => text(part))
          .filter((part) => part && !NOT_CITY.test(part));
        seen.add(id);
        fresh++;
        read++;
        jobs.push({
          id,
          title,
          company,
          url: j.jdUrl ? `${BASE}${j.jdUrl}` : j.applyUrl || j.redirectUrl || null,
          postedAt: Number.isFinite(created) && created > 0 ? new Date(created).toISOString() : null,
          locations,
          department: j.functions?.[0] ?? j.industries?.[0] ?? null,
          description: "",
          level: experienceRange(j.minimumExperience, j.maximumExperience),
        });
      }
      // A page with nothing new means the offset went past the results.
      if (!fresh || !answer.total || page * PER_PAGE + PER_PAGE >= answer.total) break;
    }
    if (read) log(`  Foundit "${search.query}": ${read} jobs`);
  }

  if (errors.length && !jobs.length) throw new Error(`every Foundit search failed (${errors[0].error})`);
  return jobs;
}
