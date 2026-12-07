// Jobfound (jobfound.org) aggregates jobs from company career pages and job
// boards. Its site is served by a small public JSON API, /api/jobs, which is
// what this reader uses: 100 jobs per page, plus totals for paging.
//
// Each job carries title, company, location, posted time, work mode, an
// experience range ("2-4", "5+") and a short description. applyUrl is the
// original posting, which can be the same LinkedIn job LinkedIn's own search
// returns; refresh.mjs drops that duplicate.
import { getJson } from "./http.mjs";

const ENDPOINT = "https://jobfound.org/api/jobs";
const PAGE_SIZE = 100; // the API's maximum
const MAX_PAGES = 50; // about everything Jobfound lists
const GAP_MS = Number(process.env.JOBFOUND_PAUSE_MS ?? 1_000);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Jobs from Jobfound: `pages` pages of 100, optionally narrowed with the
 * site's filters (`source`, `postedWithin`, …) and by `countries`. A failed
 * page keeps the pages already read.
 */
export async function readJobfound({ pages = 12, countries, ...filters } = {}, { log = () => {} } = {}) {
  const wanted = countries?.length ? new Set(countries) : null;
  const seen = new Set();
  const jobs = [];
  for (let page = 1; page <= Math.min(pages, MAX_PAGES); page++) {
    if (page > 1) await sleep(GAP_MS);
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== null) params.set(key, String(value));

    let data;
    try {
      data = await getJson(`${ENDPOINT}?${params}`);
    } catch (error) {
      // The first page failing means no list at all; later pages keep what came before.
      if (!jobs.length) throw error;
      log(`  Jobfound: page ${page} failed (${error.message ?? error}), keeping ${jobs.length} jobs`);
      break;
    }

    const list = data.jobs ?? [];
    for (const j of list) {
      if (!j.title || !j.companyName || seen.has(j.$id)) continue;
      if (wanted && !wanted.has(j.country)) continue;
      seen.add(j.$id);
      jobs.push({
        id: `jf-${j.$id}`,
        title: j.title,
        company: j.companyName,
        url: j.applyUrl || `https://jobfound.org/job/${j.slug}`,
        postedAt: j.postedAt,
        locations: [j.location, j.workplaceType === "remote" ? "Remote" : null].filter(Boolean),
        department: j.domain ?? null,
        description: j.description ?? "",
        level: j.experience ?? null,
        workMode: j.workplaceType ?? null,
      });
    }
    if (!data.hasMore || !list.length) break;
  }
  return jobs;
}
