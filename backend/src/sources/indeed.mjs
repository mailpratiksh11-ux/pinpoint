// Indeed (in.indeed.com), read through the GraphQL feed its mobile app uses.
//
// Indeed's website blocks server requests, but the app's feed at
// `apis.indeed.com/graphql` answers a plain POST with the app's API key and
// `indeed-co: IN`. Each result has the title, employer, posted date and
// description; the location comes back as a state code only, so a job is
// placed in the city that was searched. That is why searches are per city.
//
// The API key is the one the public mobile app ships; override it with
// INDEED_API_KEY if it changes.
import { htmlToText } from "./http.mjs";

const ENDPOINT = "https://apis.indeed.com/graphql";
const API_KEY = process.env.INDEED_API_KEY || "161092c2017b5bbab13edb12461a62d5a833871e7cad6d9d475304573de67ac8";
const PER_PAGE = 100;
const MAX_PAGES = 10;
const GAP_MS = Number(process.env.INDEED_PAUSE_MS ?? 1200);
/** Keep the feed to jobs from the map's default month, so old jobs don't fill pages. */
const MAX_AGE_HOURS = Number(process.env.INDEED_MAX_AGE_HOURS ?? 720);
const BASE = "https://in.indeed.com";

// Indeed's own attribute codes.
const REMOTE = "DSQF7";
const HYBRID = "PAXZC";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

function buildQuery({ keyword, location, cursor }) {
  return `
query GetJobData {
  jobSearch(
    what: ${JSON.stringify(keyword)}
    location: {where: ${JSON.stringify(location)}, radius: 50, radiusUnit: MILES}
    limit: ${PER_PAGE}
    sort: RELEVANCE
    ${cursor ? `cursor: ${JSON.stringify(cursor)}` : ""}
    filters: [{ date: { field: "dateOnIndeed", start: "${MAX_AGE_HOURS}h" } }]
  ) {
    pageInfo { nextCursor }
    results {
      job {
        key
        title
        sourceEmployerName
        dateOnIndeed
        location { city admin1Code countryCode }
        attributes { key }
        employer { name }
        description { html }
      }
    }
  }
}`;
}

async function getPage({ keyword, location, cursor }) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "indeed-api-key": API_KEY,
      accept: "application/json",
      "accept-language": "en-US,en;q=0.9",
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Indeed App 193.1",
      "indeed-app-info": "appv=193.1; appid=com.indeed.jobsearch; osv=16.6.1; os=ios; dtype=phone",
      "indeed-co": "IN",
      "indeed-locale": "en-IN",
    },
    body: JSON.stringify({ query: buildQuery({ keyword, location, cursor }) }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from Indeed`);
  const data = await response.json();
  if (data?.errors?.length) throw new Error(`Indeed answered: ${data.errors[0]?.message ?? "error"}`);
  const search = data?.data?.jobSearch;
  if (!search) throw new Error("Indeed answered no jobSearch");
  return { jobs: search.results?.map((r) => r.job).filter(Boolean) ?? [], cursor: search.pageInfo?.nextCursor ?? null };
}

/**
 * Jobs from Indeed: for each city search, up to `pages` pages of 100. A failed
 * page keeps the pages already read; a failed first page is only an error for
 * that search. Searches are { keyword, location }.
 */
export async function readIndeed({ searches = [], pages = 2 } = {}, { log = () => {} } = {}) {
  const wanted = searches.filter((search) => search?.keyword && search?.location);
  const jobs = [];
  const seen = new Set();
  const errors = [];

  for (const search of wanted) {
    let read = 0;
    let cursor = null;
    for (let page = 0; page < Math.min(pages, MAX_PAGES); page++) {
      if (page > 0 || cursor) await sleep(GAP_MS);
      let answer;
      try {
        answer = await getPage({ keyword: search.keyword, location: search.location, cursor });
      } catch (error) {
        const message = String(error.message ?? error);
        if (!read) errors.push({ search: `${search.keyword} in ${search.location}`, error: message });
        log(`  Indeed "${search.keyword}" in ${search.location}: page ${page + 1} failed (${message}), keeping ${read} jobs`);
        break;
      }
      for (const j of answer.jobs) {
        const id = j.key ? `in-${j.key}` : null;
        const title = text(j.title);
        const company = text(j.employer?.name) || text(j.sourceEmployerName);
        if (!id || !title || !company || seen.has(id)) continue;
        const created = Number(j.dateOnIndeed);
        const keys = new Set((j.attributes ?? []).map((a) => a.key));
        // The feed gives a state code, not the city, so use the searched city.
        const city = text(j.location?.city) || text(search.location);
        seen.add(id);
        read++;
        jobs.push({
          id,
          title,
          company,
          url: `${BASE}/viewjob?jk=${j.key}`,
          postedAt: Number.isFinite(created) && created > 0 ? new Date(created).toISOString() : null,
          locations: city ? [city] : [],
          department: null,
          description: text(htmlToText(j.description?.html ?? "")),
          level: null,
          workMode: keys.has(REMOTE) && !keys.has(HYBRID) ? "remote" : keys.has(HYBRID) ? "hybrid" : null,
        });
      }
      cursor = answer.cursor;
      if (!answer.jobs.length || !cursor) break;
    }
    if (read) log(`  Indeed "${search.keyword}" in ${search.location}: ${read} jobs`);
  }

  if (errors.length && !jobs.length) throw new Error(`every Indeed search failed (${errors[0].error})`);
  return jobs;
}
