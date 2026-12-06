// One reader per hiring system. Each returns jobs as
// { id, title, url, postedAt, locations, department, description }.
// postedAt is when the job was first published, not when it was last edited.
import { getJson, htmlToText } from "./http.mjs";

async function greenhouse(board) {
  // content=true adds descriptions and each job's offices; offices name a city
  // when the location field only says "Hybrid" or "In-Office".
  const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`);
  return (data.jobs ?? []).map((j) => ({
    id: String(j.id),
    title: j.title,
    url: j.absolute_url,
    postedAt: j.first_published ?? j.updated_at,
    locations: [
      ...(j.location?.name ?? "").split(/;|\||\bor\b/).map((s) => s.trim()),
      ...(j.offices ?? []).flatMap((o) => [o.name, o.location]),
    ].filter(Boolean),
    department: j.departments?.[0]?.name ?? null,
    description: htmlToText(j.content),
  }));
}

async function lever(board) {
  const data = await getJson(`https://api.lever.co/v0/postings/${board}?mode=json`);
  return (Array.isArray(data) ? data : []).map((j) => ({
    id: j.id,
    title: j.text,
    url: j.hostedUrl,
    postedAt: new Date(j.createdAt).toISOString(),
    locations: j.categories?.allLocations?.length ? j.categories.allLocations : [j.categories?.location ?? ""],
    department: j.categories?.department ?? j.categories?.team ?? null,
    workMode: j.workplaceType && j.workplaceType !== "unspecified" ? j.workplaceType : null,
    description: [
      j.descriptionPlain,
      ...(j.lists ?? []).map((l) => `${l.text}: ${htmlToText(l.content)}`),
      j.additionalPlain,
    ]
      .filter(Boolean)
      .join(" "),
  }));
}

async function ashby(board) {
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${board}`);
  return (data.jobs ?? [])
    .filter((j) => j.isListed !== false)
    .map((j) => ({
      id: j.id,
      title: j.title,
      url: j.jobUrl,
      postedAt: j.publishedAt,
      locations: [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location), j.isRemote ? "Remote" : null].filter(
        Boolean,
      ),
      department: j.department ?? null,
      workMode: j.workplaceType ?? (j.isRemote ? "remote" : null),
      description: j.descriptionPlain ?? htmlToText(j.descriptionHtml),
    }));
}

async function smartrecruiters(board) {
  // Paged, 100 at a time. The list has no descriptions, but it has the
  // company's own experience level, which classifyExperience uses.
  const jobs = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const data = await getJson(`https://api.smartrecruiters.com/v1/companies/${board}/postings?limit=100&offset=${offset}`);
    for (const j of data.content ?? []) {
      const loc = j.location ?? {};
      jobs.push({
        id: j.id,
        title: j.name,
        url: `https://jobs.smartrecruiters.com/${encodeURIComponent(j.company?.identifier ?? board)}/${j.id}`,
        postedAt: j.releasedDate,
        locations: [loc.fullLocation, [loc.city, loc.region].filter(Boolean).join(", "), loc.remote ? "Remote" : null].filter(Boolean),
        department: j.department?.label ?? j.function?.label ?? null,
        description: "",
        level: j.experienceLevel?.id ?? null,
        workMode: loc.remote ? "remote" : loc.hybrid ? "hybrid" : null,
      });
    }
    if (!data.content?.length || offset + 100 >= (data.totalFound ?? 0)) break;
  }
  return jobs;
}

async function workable(board) {
  // The careers page's own API: POST, paged with a token. No descriptions in
  // the list, but it has the work mode ("workplace") and the publish date.
  const jobs = [];
  let token;
  for (let page = 0; page < 30; page++) {
    const data = await getJson(`https://apply.workable.com/api/v3/accounts/${board}/jobs`, {
      body: { query: "", location: [], department: [], worktype: [], remote: [], ...(token ? { token } : {}) },
    });
    for (const j of data.results ?? []) {
      if (j.state && j.state !== "published") continue;
      jobs.push({
        id: j.shortcode ?? String(j.id),
        title: j.title,
        url: `https://apply.workable.com/${board}/j/${j.shortcode}/`,
        postedAt: j.published,
        locations: [
          ...(j.locations?.length ? j.locations : [j.location ?? {}])
            .filter((l) => !l.hidden)
            .map((l) => [l.city, l.region, l.country].filter(Boolean).join(", ")),
          j.remote ? "Remote" : null,
        ].filter(Boolean),
        department: Array.isArray(j.department) ? (j.department[0] ?? null) : (j.department ?? null),
        description: "",
        workMode: j.workplace ?? (j.remote ? "remote" : null),
      });
    }
    token = data.nextPage;
    if (!token || !data.results?.length) break;
  }
  return jobs;
}

async function recruitee(board) {
  const data = await getJson(`https://${board}.recruitee.com/api/offers/`);
  return (data.offers ?? []).map((j) => ({
    id: String(j.id),
    title: j.title,
    url: j.careers_url ?? j.url,
    postedAt: j.published_at ? j.published_at.replace(" UTC", "Z").replace(" ", "T") : j.created_at,
    locations: [
      j.location,
      [j.city, j.country].filter(Boolean).join(", "),
      ...(j.locations ?? []).map((l) => [l.city, l.country].filter(Boolean).join(", ")),
      j.remote ? "Remote" : null,
    ].filter(Boolean),
    department: j.department ?? null,
    description: htmlToText(`${j.description ?? ""} ${j.requirements ?? ""}`),
    workMode: j.hybrid ? "hybrid" : j.remote ? "remote" : j.on_site ? "onsite" : null,
  }));
}

async function breezy(board) {
  const data = await getJson(`https://${board}.breezy.hr/json`);
  return (Array.isArray(data) ? data : []).map((j) => ({
    id: j.id ?? j.friendly_id,
    title: j.name,
    url: j.url,
    postedAt: j.published_date,
    locations: [
      j.location?.name,
      [j.location?.city, j.location?.state?.name, j.location?.country?.name].filter(Boolean).join(", "),
      j.location?.is_remote ? "Remote" : null,
    ].filter(Boolean),
    department: j.department ?? null,
    description: "",
    workMode: j.location?.is_remote ? "remote" : null,
  }));
}

// ---------- Workday ----------
//
// The JSON endpoints Workday's own careers sites call (no login). They are not
// a documented public API, and Workday rate-limits bursts, so this reader is
// deliberately slow: one request at a time per company with a pause between,
// and a 429 stops that company for this run instead of being retried.
//
// Only India jobs are requested, using the board's own "India" location
// filter; boards without one are skipped. The list says "Posted 3 Days Ago",
// so recent jobs also get one detail request each for the exact date and the
// description (for experience).

// Measured on 2026-12-06: a third request within a few seconds got HTTP 429,
// and one request after a 60-second pause got 200. So the gap is long, and
// per-job detail requests (exact date, description) are off by default:
// dates come from "Posted N Days Ago", to the day.
const WORKDAY_PAUSE_MS = Number(process.env.WORKDAY_PAUSE_MS ?? 12_000);
const WORKDAY_PAGE = 20; // Workday's largest page
const WORKDAY_MAX_JOBS = 600;
const WORKDAY_MAX_DETAILS = Number(process.env.WORKDAY_MAX_DETAILS ?? 0);
const WORKDAY_DETAIL_DAYS = 30;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** The facet id for the country India, wherever the board nests its location filters. */
function findIndiaFacet(facets = [], parameter) {
  for (const facet of facets) {
    const param = facet.facetParameter ?? parameter;
    for (const value of facet.values ?? []) {
      if (value.values) {
        const nested = findIndiaFacet([{ facetParameter: value.facetParameter ?? param, values: value.values }], param);
        if (nested) return nested;
      } else if (/^india$/i.test(value.descriptor ?? "")) {
        return { param, id: value.id };
      }
    }
  }
  return null;
}

/** "Posted Today", "Posted Yesterday", "Posted 3 Days Ago", "Posted 30+ Days Ago" -> days ago. */
function workdayDaysAgo(postedOn = "") {
  if (/today/i.test(postedOn)) return 0;
  if (/yesterday/i.test(postedOn)) return 1;
  const m = postedOn.match(/(\d+)\+?\s*days?/i);
  return m ? Number(m[1]) + (/\+/.test(postedOn) ? 1 : 0) : null;
}

async function workday(board) {
  const [tenant, host, site] = board.split("|");
  if (!tenant || !host || !site) throw new Error(`Workday board must be "tenant|wdN|Site", got "${board}"`);
  const origin = `https://${tenant}.${host}.myworkdayjobs.com`;
  const api = `${origin}/wday/cxs/${tenant}/${site}`;
  const query = (offset, appliedFacets) => ({ appliedFacets, limit: WORKDAY_PAGE, offset, searchText: "" });

  const first = await getJson(`${api}/jobs`, { body: query(0, {}) });
  const india = findIndiaFacet(first.facets);
  if (!india) return [];
  const applied = { [india.param]: [india.id] };

  const postings = [];
  for (let offset = 0; offset < WORKDAY_MAX_JOBS; offset += WORKDAY_PAGE) {
    await pause(WORKDAY_PAUSE_MS);
    let page;
    try {
      page = await getJson(`${api}/jobs`, { body: query(offset, applied) });
    } catch (error) {
      // A rate limit part-way through keeps the pages already read.
      if (/HTTP 429/.test(error.message) && postings.length) break;
      throw error;
    }
    postings.push(...(page.jobPostings ?? []));
    if (!page.jobPostings?.length || offset + WORKDAY_PAGE >= (page.total ?? 0)) break;
  }

  const jobs = [];
  let details = 0;
  for (const p of postings) {
    if (!p.externalPath) continue;
    const daysAgo = workdayDaysAgo(p.postedOn);
    const job = {
      id: p.externalPath,
      title: p.title,
      url: `${origin}/${site}${p.externalPath}`,
      // Approximate from "N Days Ago" until the detail gives the exact date.
      postedAt: daysAgo === null ? null : new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
      locations: [p.locationsText && !/^\d+ locations$/i.test(p.locationsText) ? p.locationsText : "India"],
      department: null,
      description: "",
    };
    if (daysAgo !== null && daysAgo <= WORKDAY_DETAIL_DAYS && details < WORKDAY_MAX_DETAILS) {
      details++;
      await pause(WORKDAY_PAUSE_MS);
      try {
        const info = (await getJson(`${api}${p.externalPath}`)).jobPostingInfo ?? {};
        if (info.startDate) job.postedAt = new Date(`${info.startDate}T00:00:00Z`).toISOString();
        if (info.externalUrl) job.url = info.externalUrl;
        job.locations = [info.location, ...(info.additionalLocations ?? []), info.jobRequisitionLocation?.descriptor].filter(Boolean);
        job.description = htmlToText(info.jobDescription);
        job.workMode = info.remoteType ?? null;
      } catch (error) {
        // A rate limit ends the detail requests for this board; the list is kept.
        if (/HTTP 429/.test(error.message)) details = WORKDAY_MAX_DETAILS;
      }
    }
    jobs.push(job);
  }
  return jobs;
}

export const SOURCES = { greenhouse, lever, ashby, smartrecruiters, workable, recruitee, breezy, workday };
