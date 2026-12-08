// Hirist (hirist.com), read through the search API its own website calls.
//
// The site's frontend asks `gladiator.hirist.com/job/search` for a query and
// sends `version: 2` as a header; the endpoint answers plain requests. Each
// result carries the designation, the employer, the cities it is open in, a
// posted date, an experience range and a work-from-home flag — but no
// description, so the range Hirist gives is used for experience.
//
// Hirist lists Indian tech jobs only, which is what this map is mostly about.
const ENDPOINT = "https://gladiator.hirist.com/job/search";
const PER_PAGE = 100; // the API also accepts 200
const MAX_PAGES = 20;
const GAP_MS = Number(process.env.HIRIST_PAUSE_MS ?? 800);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

/** "5 to 12 years" as Hirist's two fields, or null when it says nothing. */
export function experienceRange(min, max) {
  const low = Number(min);
  const high = Number(max);
  const hasLow = Number.isFinite(low) && low > 0;
  const hasHigh = Number.isFinite(high) && high > 0;
  if (!hasLow && !hasHigh) return null;
  if (hasLow && hasHigh && high > low) return `${low}-${high}`;
  return `${hasLow ? low : high}`;
}

async function getPage({ query, page, size }) {
  const params = new URLSearchParams({ query, page: String(page), size: String(size) });
  const response = await fetch(`${ENDPOINT}?${params}`, {
    headers: {
      accept: "application/json",
      version: "2", // without it the API answers 404 for a query
      "user-agent": "pinpoint-job-map/0.4",
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from Hirist`);
  return response.json();
}

/**
 * Jobs from Hirist: for each search, `pages` pages of 100. A failed page keeps
 * the pages already read; a failed first page is only an error for that search.
 */
export async function readHirist({ searches = [], pages = 1, size = PER_PAGE } = {}, { log = () => {} } = {}) {
  const wanted = searches.filter((search) => search?.query);
  const jobs = [];
  const seen = new Set();
  const errors = [];
  const perPage = Math.min(Math.max(Number(size) || PER_PAGE, 10), 200);

  for (const search of wanted) {
    let read = 0;
    for (let page = 1; page <= Math.min(pages, MAX_PAGES); page++) {
      if (page > 1) await sleep(GAP_MS);
      let data;
      try {
        data = await getPage({ query: search.query, page, size: perPage });
      } catch (error) {
        const message = String(error.message ?? error);
        if (!read) errors.push({ search: search.query, error: message });
        log(`  Hirist "${search.query}": page ${page} failed (${message}), keeping ${read} jobs`);
        break;
      }
      const list = data.data ?? [];
      for (const j of list) {
        const id = j.id ? `hr-${j.id}` : null;
        const title = text(j.jobdesignation) || text(j.title);
        const company = text(j.companyData?.companyName) || text(j.showcase?.showcaseName);
        if (!id || !title || !company || seen.has(id)) continue;
        seen.add(id);
        jobs.push({
          id,
          title,
          company,
          url: j.jobDetailUrl ?? null,
          postedAt: Number.isFinite(Number(j.createdTime)) ? new Date(Number(j.createdTime)).toISOString() : null,
          locations: (j.locations ?? []).map((l) => text(l?.name)).filter(Boolean),
          department: null,
          description: "",
          level: experienceRange(j.min, j.max),
          workMode: Number(j.workFromHome) === 1 ? "remote" : null,
        });
        read++;
      }
      if (!data.hasMore || list.length < perPage) break;
    }
    if (read) log(`  Hirist "${search.query}": ${read} jobs`);
  }

  if (errors.length && !jobs.length) throw new Error(`every Hirist search failed (${errors[0].error})`);
  return jobs;
}
