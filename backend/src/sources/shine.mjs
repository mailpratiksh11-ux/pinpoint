// Shine (shine.com), read through the search API its own website calls.
//
// Shine has no documented jobs API, but its frontend ships a public client key
// and queries a BFF endpoint with it as `x-api-key`. That endpoint answers a
// plain request: 100 jobs a page, each with title, company, the cities it is
// open in, a posted date and an experience range. Set SHINE_API_KEY to use a
// different key; the default is the one the site serves to every visitor.
//
// Only the list is read. Descriptions cost one request per job, so the
// experience range Shine already gives is used instead.
import { htmlToText } from "./http.mjs";

const ENDPOINT = "https://www.shine.com/pages/bff/api/v2/search/simple-pure/";
const DEFAULT_API_KEY = "xk_live_Kj8nP2mV4wXc9tYq5sRzH3fA7bNdL6gTvUeWxCpM_2023";
const PER_PAGE = 100; // the API's practical maximum
const MAX_PAGES = 20;
const GAP_MS = Number(process.env.SHINE_PAUSE_MS ?? 800);

// The fields the site asks for; the API returns a few more regardless.
const FIELDS = [
  "id", "jJT", "jCName", "jSlug", "jLoc", "jPDate", "jExp", "jSal",
  "jJobType", "jSLA", "jACnt", "jKwd", "jCL", "jRUrl", "jHF",
].join(",");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Placeholder names a few postings use instead of the employer. */
const NO_COMPANY = /^(confidential|unknown|not disclosed|n\/a|na|-+)$/i;

const text = (value) => htmlToText(value ?? "");

/** "3 to 8 Yrs" → "3-8"; "0 Yrs" → "0". The experience classifier reads ranges. */
export function experienceRange(phrase) {
  const value = String(phrase ?? "").trim();
  const range = value.match(/^(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})/i);
  if (range) return `${range[1]}-${range[2]}`;
  const single = value.match(/^(\d{1,2})\s*(?:\+)?\s*(?:yrs?|years?)?$/i);
  return single ? single[1] : null;
}

/** "software engineer" → "software-engineer-jobs", the slug Shine's URLs use. */
const slugify = (q) => `${q.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-jobs`;

async function getPage({ q, url, page, key }) {
  const params = new URLSearchParams({
    q: `${q} jobs`,
    url: url ?? slugify(q),
    page: String(page),
    perpage: String(PER_PAGE),
    fl: FIELDS,
    exclude_facet: "true",
  });
  const response = await fetch(`${ENDPOINT}?${params}`, {
    headers: {
      accept: "application/json",
      "x-api-key": key,
      "user-agent": "pinpoint-job-map/0.4",
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from Shine`);
  const data = await response.json();
  if (data?.statusCode && data.statusCode !== 200) {
    throw new Error(`Shine answered ${data.statusCode}: ${data.message ?? "no message"}`);
  }
  return data?.data ?? {};
}

/**
 * Jobs from Shine: for each search, `pages` pages of 100. A failed page keeps
 * the pages already read; a failed first page is only an error for that search.
 */
export async function readShine({ searches = [], pages = 2 } = {}, { log = () => {}, key } = {}) {
  const apiKey = key || process.env.SHINE_API_KEY || DEFAULT_API_KEY;
  const wanted = searches.filter((search) => search?.q);
  const jobs = [];
  const seen = new Set();
  const errors = [];

  for (const search of wanted) {
    let read = 0;
    for (let page = 1; page <= Math.min(pages, MAX_PAGES); page++) {
      if (page > 1) await sleep(GAP_MS);
      let data;
      try {
        data = await getPage({ q: search.q, url: search.url, page, key: apiKey });
      } catch (error) {
        const message = String(error.message ?? error);
        if (!read) errors.push({ search: search.q, error: message });
        log(`  Shine "${search.q}": page ${page} failed (${message}), keeping ${read} jobs`);
        break;
      }
      const list = data.results ?? [];
      for (const j of list) {
        const id = j.id ? `sh-${j.id}` : null;
        const title = text(j.job_title);
        const company = text(j.company_name);
        if (!id || !title || !company || NO_COMPANY.test(company) || seen.has(id)) continue;
        seen.add(id);
        const locations = [...new Set((j.locations ?? []).map(text).filter(Boolean))];
        jobs.push({
          id,
          title,
          company,
          url: j.slug ? `https://www.shine.com/jobs/${j.slug}` : null,
          postedAt: j.posted_date ?? null,
          locations,
          department: j.functional_areas?.[0] ?? j.industry ?? null,
          description: text(j.job_snippet),
          level: experienceRange(j.experience),
        });
        read++;
      }
      if (list.length < PER_PAGE) break;
    }
    if (read) log(`  Shine "${search.q}": ${read} jobs`);
  }

  if (errors.length && !jobs.length) throw new Error(`every Shine search failed (${errors[0].error})`);
  return jobs;
}
