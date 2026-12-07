// LinkedIn jobs, read from the public (logged-out) job search pages.
//
// LinkedIn has no public jobs API. These are the same HTML pages a visitor
// sees, so this reader is deliberately careful: requests are serial, spaced
// out, and a 429 stops the run with the jobs already read kept. LinkedIn may
// change the markup or block a server's address at any time — the reader then
// returns fewer jobs instead of failing the whole refresh.
//
// The search list gives title, company, location and posted date. Descriptions
// (used to read the years of experience) cost one request per job, so they are
// off by default and capped when enabled.

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const GAP_MS = Number(process.env.LINKEDIN_PAUSE_MS ?? 10_000);
const MAX_PAGES = 5;
const MAX_DETAILS = Number(process.env.LINKEDIN_MAX_DETAILS ?? 40);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getHtml(url, { referer } = {}) {
  const response = await fetch(url, {
    headers: {
      "user-agent": USER_AGENT,
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "accept-language": "en-US,en;q=0.9",
      "sec-ch-ua": '"Chromium";v="131", "Not_A Brand";v="24"',
      "sec-ch-ua-mobile": "?0",
      "sec-ch-ua-platform": '"macOS"',
      "sec-fetch-dest": "document",
      "sec-fetch-mode": "navigate",
      "sec-fetch-site": "none",
      "sec-fetch-user": "?1",
      "upgrade-insecure-requests": "1",
      referer: referer ?? "https://www.linkedin.com/jobs/search/",
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.text();
}

const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The guest search returns one <li> per job. */
export function parseSearchPage(html) {
  const jobs = [];
  for (const chunk of html.split("<li>").slice(1)) {
    const id = chunk.match(/urn:li:jobPosting:(\d+)/)?.[1];
    if (!id) continue;
    const title = text(chunk.match(/<h3[^>]*base-search-card__title[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? "");
    const company = text(chunk.match(/<h4[^>]*base-search-card__subtitle[^>]*>([\s\S]*?)<\/h4>/)?.[1] ?? "");
    const location = text(chunk.match(/<span[^>]*job-search-card__location[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? "");
    const date = chunk.match(/<time[^>]*datetime="([^"]+)"/)?.[1] ?? null;
    const href = chunk.match(/<a[^>]*base-card__full-link[^>]*href="([^"]+)"/)?.[1];
    if (!title || !company) continue;
    const url = href
      ? `https://www.linkedin.com${new URL(href.replace(/&amp;/g, "&")).pathname}`
      : `https://www.linkedin.com/jobs/view/${id}`;
    jobs.push({
      id: `li-${id}`,
      title,
      company,
      url,
      postedAt: date ? `${date}T00:00:00Z` : null,
      locations: [location].filter(Boolean),
      department: null,
      description: "",
    });
  }
  return jobs;
}

/** A job's description, for the years of experience it asks for. */
export async function readDescription(id) {
  const html = await getHtml(`https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id.replace(/^li-/, "")}`, {
    referer: "https://www.linkedin.com/jobs/search/",
  });
  const body = html.match(/<div[^>]*show-more-less-html__markup[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
  return text(body);
}

/**
 * A search request. LinkedIn answers 429 when asked too often; that is often
 * momentary, so one retry after a longer pause, then the caller gives up.
 */
async function getSearchPage(url, { log = () => {} } = {}) {
  try {
    return await getHtml(url);
  } catch (error) {
    if (!/HTTP 429/.test(error.message)) throw error;
    log("  LinkedIn: rate-limited, retrying once in 30 seconds");
    await sleep(30_000);
    return getHtml(url);
  }
}

/**
 * One search: `keywords` and `location` as typed into LinkedIn's job search,
 * optionally `geoId`, `distance` (miles) and `pages`. Returns jobs, each with
 * the hiring company's name so the caller can group them like a job board.
 */
export async function searchLinkedIn(search, { details = 0, log = () => {} } = {}) {
  const { keywords, location, geoId, distance, pages = 2 } = search;
  const params = new URLSearchParams({ keywords, location, start: "0" });
  if (geoId) params.set("geoId", String(geoId));
  if (distance) params.set("distance", String(distance));

  const seen = new Set();
  const jobs = [];
  let start = 0;
  for (let page = 0; page < Math.min(pages, MAX_PAGES); page++) {
    if (page) await sleep(GAP_MS);
    params.set("start", String(start));
    let html;
    try {
      html = await getSearchPage(`https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${params}`, { log });
    } catch (error) {
      // A rate limit ends this search; the pages already read are kept.
      if (/HTTP (429|403)/.test(error.message)) {
        log(`  LinkedIn "${keywords}" in "${location}": ${error.message}, stopping this search`);
        break;
      }
      throw error;
    }
    const cards = parseSearchPage(html);
    const found = cards.filter((job) => !seen.has(job.id));
    if (!found.length) break;
    for (const job of found) seen.add(job.id);
    jobs.push(...found);
    // A page is usually 10 cards, but LinkedIn has used 25; step by what it
    // actually returned so no jobs between the two sizes are skipped.
    start += cards.length;
  }

  // Descriptions are optional and shared across searches by the caller, but a
  // single search called on its own still gets them when asked.
  if (details > 0) {
    for (const job of jobs.slice(0, details)) {
      await sleep(GAP_MS);
      try {
        job.description = await readDescription(job.id);
      } catch (error) {
        if (/HTTP (429|403)/.test(error.message)) break;
      }
    }
  }
  return jobs;
}

export { GAP_MS, MAX_DETAILS };
