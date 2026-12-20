// Reads every company's job board and writes the combined jobs file.
import { readFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { writeAtomic } from "./atomic.mjs";
import { config } from "./config.mjs";
import { SOURCES } from "./sources/index.mjs";
import { searchLinkedIn, readDescription, GAP_MS as LINKEDIN_GAP_MS, MAX_DETAILS as LINKEDIN_MAX_DETAILS } from "./sources/linkedin.mjs";
import { readJobfound } from "./sources/jobfound.mjs";
import { readShine } from "./sources/shine.mjs";
import { readHirist } from "./sources/hirist.mjs";
import { readNaukri } from "./sources/naukri.mjs";
import { readFoundit } from "./sources/foundit.mjs";
import { readIndeed } from "./sources/indeed.mjs";
import { readInstahyre } from "./sources/instahyre.mjs";
import { readGoogleJobs } from "./sources/googlejobs.mjs";
import { CITIES, matchCities, isRemote } from "./classify/cities.mjs";
import { classifyRole, roleCatalog } from "./classify/roles.mjs";
import { classifyExperience } from "./classify/experience.mjs";
import { classifyWorkMode } from "./classify/workMode.mjs";
import { loadOffices, lookUpOffices } from "./offices.mjs";

const CONCURRENCY = 6;

// Systems that rate-limit bursts across all their boards: these boards are
// read one at a time, with this pause between them, while every other
// system's boards are read in parallel. (Workable answered 429 to six
// boards requested together from GitHub's servers.)
const ONE_AT_A_TIME_MS = { workable: 3_000, workday: 15_000 };

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A posting's address without tracking parameters, to spot the same job twice. */
function jobKey(url) {
  try {
    const u = new URL(url);
    const base = `${u.hostname.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/$/, "")}`;
    // Indeed puts the job id in the query string (viewjob?jk=...), so keep it.
    const jk = u.searchParams.get("jk");
    return jk ? `${base}?jk=${jk}` : base;
  } catch {
    return String(url).toLowerCase();
  }
}

async function mapLimit(items, limit, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}

export async function refreshJobs({ log = () => {} } = {}) {
  const { companies: list } = JSON.parse(await readFile(config.companiesFile, "utf8"));
  const companies = {};
  const jobs = [];
  const errors = [];
  const seen = new Set();
  const seenUrls = new Set();
  const linkedinIds = new Set();

  // A company found through LinkedIn is grouped by its name; a known company
  // with the same name keeps its pin from companies.json.
  const knownByName = new Map(list.map((company) => [company.name.trim().toLowerCase(), company]));
  const registerCompany = (name, fallback) => {
    const known = knownByName.get(name.toLowerCase());
    const shown = (known?.name ?? name).trim();
    const slug = slugify(shown);
    companies[slug] ??= { name: shown, offices: manualOffices((known ?? fallback)?.offices) };
    return slug;
  };

  const addJob = (job, boardCompany) => {
    if (!job.title || !job.url) return;
    // The same LinkedIn posting can arrive twice: from LinkedIn's own search
    // and from an aggregator that links to it. Keep the first.
    const linkedinId = job.url.match(/linkedin\.com\/jobs\/view\/[^?#]*?(\d+)(?:[?#]|$)/)?.[1];
    if (linkedinId) {
      if (linkedinIds.has(linkedinId)) return;
      linkedinIds.add(linkedinId);
    }
    // The same posting can also arrive from two boards with different ids.
    const key = jobKey(job.url);
    if (seenUrls.has(key)) return;
    seenUrls.add(key);
    // LinkedIn jobs name their own company; job boards name it once per board.
    const name = (job.company ?? boardCompany.name).trim().replace(/\s+/g, " ");
    const slug = registerCompany(name, job.company ? undefined : boardCompany);
    const id = `${slug}:${job.id}`;
    if (seen.has(id)) return;
    seen.add(id);
    const posted = Date.parse(job.postedAt);
    const locations = job.locations.filter(Boolean);
    // Offices are only extra hints; the location shown is the job's own.
    const shownLocation = [...new Set(locations.slice(0, 3))].join("; ");
    jobs.push({
      id,
      company: slug,
      title: job.title.trim(),
      url: job.url,
      postedAt: Number.isFinite(posted) ? new Date(posted).toISOString() : null,
      location: shownLocation,
      cities: matchCities(locations),
      remote: isRemote(locations),
      role: classifyRole(job.title, job.department),
      workMode: classifyWorkMode({ stated: job.workMode, locations, title: job.title, description: job.description }),
      ...classifyExperience(job.title, job.description, job.level),
    });
  };

  const readBoard = async (company) => {
    const read = SOURCES[company.ats];
    if (!read) {
      errors.push({ company: company.name, error: `Unknown ats "${company.ats}"` });
      return;
    }
    try {
      const raw = await read(company.board);
      registerCompany(company.name, company);
      for (const job of raw) addJob(job, company);
      log(`  ${company.name}: ${raw.length} jobs`);
    } catch (error) {
      errors.push({ company: company.name, error: String(error.message ?? error) });
      log(`  ${company.name}: failed (${error.message ?? error})`);
    }
  };

  // Rate-limited systems each get one queue; everything else runs in parallel
  // alongside them.
  const queued = new Map();
  const parallel = [];
  for (const company of list) {
    if (ONE_AT_A_TIME_MS[company.ats] === undefined) parallel.push(company);
    else queued.set(company.ats, [...(queued.get(company.ats) ?? []), company]);
  }
  const queues = [...queued].map(async ([ats, boards]) => {
    for (const [i, company] of boards.entries()) {
      if (i) await new Promise((r) => setTimeout(r, ONE_AT_A_TIME_MS[ats]));
      await readBoard(company);
    }
  });
  await Promise.all([mapLimit(parallel, CONCURRENCY, readBoard), ...queues]);

  // LinkedIn is read after the boards, one search at a time, because the same
  // address asking too often gets HTTP 429. The searches are in linkedin.json.
  let searches = [];
  if (config.linkedinEnabled) {
    try {
      const file = JSON.parse(await readFile(config.linkedinFile, "utf8"));
      searches = (file.searches ?? []).filter((s) => s?.keywords && s?.location);
    } catch {
      searches = []; // no linkedin.json: LinkedIn is simply not used
    }
  }
  const linkedinJobs = [];
  const linkedinSeen = new Set();
  let cache = {};
  try {
    cache = JSON.parse(await readFile(config.linkedinCacheFile, "utf8"));
  } catch {
    cache = {}; // no cache yet
  }
  let cacheChanged = false;
  for (const [i, search] of searches.entries()) {
    if (i) await new Promise((r) => setTimeout(r, LINKEDIN_GAP_MS));
    const key = `${search.keywords}|${search.location}`;
    let raw = [];
    try {
      raw = await searchLinkedIn(search, { log });
    } catch (error) {
      errors.push({ company: `LinkedIn (${search.keywords})`, error: String(error.message ?? error) });
      log(`  LinkedIn "${search.keywords}": failed (${error.message ?? error})`);
    }
    // LinkedIn rate-limits readily: a search that returns nothing falls back
    // to its last success, up to a week old, so the map keeps the jobs.
    const cached = cache[key];
    if (!raw.length && cached?.jobs?.length && Date.now() - Date.parse(cached.fetchedAt) < 7 * 86_400_000) {
      raw = cached.jobs;
      log(`  LinkedIn "${search.keywords}": using ${raw.length} cached jobs`);
    } else if (raw.length) {
      cache[key] = { fetchedAt: new Date().toISOString(), jobs: raw };
      cacheChanged = true;
    }
    const fresh = raw.filter((job) => !linkedinSeen.has(job.id));
    for (const job of fresh) linkedinSeen.add(job.id);
    linkedinJobs.push(...fresh);
    if (raw.length) log(`  LinkedIn "${search.keywords}" in ${search.location}: ${fresh.length} jobs`);
  }
  if (cacheChanged) {
    await mkdir(dirname(config.linkedinCacheFile), { recursive: true });
    await writeAtomic(config.linkedinCacheFile, JSON.stringify(cache));
  }

  // Descriptions are one request each, so only the first few get one; the
  // rest keep the experience estimated from the title.
  const details = Math.min(config.linkedinDetails, LINKEDIN_MAX_DETAILS);
  for (const job of linkedinJobs.slice(0, details)) {
    await new Promise((r) => setTimeout(r, LINKEDIN_GAP_MS));
    try {
      job.description = await readDescription(job.id);
    } catch (error) {
      if (/HTTP (429|403)/.test(error.message)) break;
    }
  }
  for (const job of linkedinJobs) addJob(job, { name: "LinkedIn" });

  // Jobfound (jobfound.org): its own list, narrowed by backend/jobfound.json.
  let jobfound = null;
  if (config.jobfoundEnabled) {
    try {
      jobfound = JSON.parse(await readFile(config.jobfoundFile, "utf8"));
    } catch {
      jobfound = null; // no jobfound.json: Jobfound is simply not used
    }
  }
  if (jobfound?.pages > 0) {
    try {
      const { pages, filters, countries } = jobfound;
      const raw = await readJobfound({ countries, ...filters, pages }, { log });
      for (const job of raw) addJob(job, { name: "Jobfound" });
      log(`  Jobfound: ${raw.length} jobs`);
    } catch (error) {
      errors.push({ company: "Jobfound", error: String(error.message ?? error) });
      log(`  Jobfound: failed (${error.message ?? error})`);
    }
  }

  // Shine (shine.com): the search API behind its own site, read with the
  // public key the site ships. No account or key of your own is needed.
  let shine = null;
  if (config.shineEnabled) {
    try {
      shine = JSON.parse(await readFile(config.shineFile, "utf8"));
    } catch {
      shine = null; // no shine.json: Shine is simply not used
    }
  }
  if (shine?.searches?.length) {
    try {
      const raw = await readShine(shine, { log });
      for (const job of raw) addJob(job, { name: "Shine" });
      log(`  Shine: ${raw.length} jobs`);
    } catch (error) {
      errors.push({ company: "Shine", error: String(error.message ?? error) });
      log(`  Shine: failed (${error.message ?? error})`);
    }
  }

  // Hirist (hirist.com): the search API behind its site, Indian tech jobs.
  let hirist = null;
  if (config.hiristEnabled) {
    try {
      hirist = JSON.parse(await readFile(config.hiristFile, "utf8"));
    } catch {
      hirist = null; // no hirist.json: Hirist is simply not used
    }
  }
  if (hirist?.searches?.length) {
    try {
      const raw = await readHirist(hirist, { log });
      for (const job of raw) addJob(job, { name: "Hirist" });
      log(`  Hirist: ${raw.length} jobs`);
    } catch (error) {
      errors.push({ company: "Hirist", error: String(error.message ?? error) });
      log(`  Hirist: failed (${error.message ?? error})`);
    }
  }

  // Naukri (naukri.com): the search API behind its site, signed with the
  // public key its own frontend uses. India's largest board.
  let naukri = null;
  if (config.naukriEnabled) {
    try {
      naukri = JSON.parse(await readFile(config.naukriFile, "utf8"));
    } catch {
      naukri = null; // no naukri.json: Naukri is simply not used
    }
  }
  if (naukri?.searches?.length) {
    try {
      const raw = await readNaukri(naukri, { log });
      for (const job of raw) addJob(job, { name: "Naukri" });
      log(`  Naukri: ${raw.length} jobs`);
    } catch (error) {
      errors.push({ company: "Naukri", error: String(error.message ?? error) });
      log(`  Naukri: failed (${error.message ?? error})`);
    }
  }

  // Foundit (foundit.in, formerly Monster India): the JSON middleware behind
  // its search page, read with a same-origin Referer.
  let foundit = null;
  if (config.founditEnabled) {
    try {
      foundit = JSON.parse(await readFile(config.founditFile, "utf8"));
    } catch {
      foundit = null; // no foundit.json: Foundit is simply not used
    }
  }
  if (foundit?.searches?.length) {
    try {
      const raw = await readFoundit(foundit, { log });
      for (const job of raw) addJob(job, { name: "Foundit" });
      log(`  Foundit: ${raw.length} jobs`);
    } catch (error) {
      errors.push({ company: "Foundit", error: String(error.message ?? error) });
      log(`  Foundit: failed (${error.message ?? error})`);
    }
  }

  // Indeed (in.indeed.com): the GraphQL feed its mobile app uses, one search
  // per city because the feed only names the state.
  let indeed = null;
  if (config.indeedEnabled) {
    try {
      indeed = JSON.parse(await readFile(config.indeedFile, "utf8"));
    } catch {
      indeed = null; // no indeed.json: Indeed is simply not used
    }
  }
  if (indeed?.searches?.length) {
    try {
      const raw = await readIndeed(indeed, { log });
      for (const job of raw) addJob(job, { name: "Indeed" });
      log(`  Indeed: ${raw.length} jobs`);
    } catch (error) {
      errors.push({ company: "Indeed", error: String(error.message ?? error) });
      log(`  Indeed: failed (${error.message ?? error})`);
    }
  }

  // Instahyre (instahyre.com): its JSON search API, software roles only. The
  // feed carries no posted date, so each job keeps the date it was first seen.
  let instahyre = null;
  if (config.instahyreEnabled) {
    try {
      instahyre = JSON.parse(await readFile(config.instahyreFile, "utf8"));
    } catch {
      instahyre = null; // no instahyre.json: Instahyre is simply not used
    }
  }
  if (instahyre?.searches?.length) {
    let firstSeen = {};
    try {
      firstSeen = JSON.parse(await readFile(config.instahyreCacheFile, "utf8"));
    } catch {
      firstSeen = {};
    }
    try {
      const raw = await readInstahyre(instahyre, { log, firstSeen });
      for (const job of raw) addJob(job, { name: "Instahyre" });
      log(`  Instahyre: ${raw.length} jobs`);
      await mkdir(dirname(config.instahyreCacheFile), { recursive: true });
      await writeAtomic(config.instahyreCacheFile, JSON.stringify(firstSeen));
    } catch (error) {
      errors.push({ company: "Instahyre", error: String(error.message ?? error) });
      log(`  Instahyre: failed (${error.message ?? error})`);
    }
  }

  // Glassdoor can also arrive through Google for Jobs when SERPAPI_KEY is set.
  if (config.metasearchEnabled) {
    let metasearch = null;
    try {
      metasearch = JSON.parse(await readFile(config.metasearchFile, "utf8"));
    } catch {
      metasearch = null; // no metasearch.json: nothing to search
    }
    if (metasearch?.queries?.length) {
      try {
        const raw = await readGoogleJobs(metasearch, {
          key: config.serpApiKey,
          cacheFile: config.metasearchCacheFile,
          ttlHours: config.metasearchTtlHours,
          monthlyBudget: config.metasearchMonthlyCredits,
          log,
        });
        for (const job of raw) addJob(job, { name: job.source ?? "Google for Jobs" });
      } catch (error) {
        errors.push({ company: "Job boards (Google for Jobs)", error: String(error.message ?? error) });
        log(`  Google for Jobs: failed (${error.message ?? error})`);
      }
    }
  }

  const usedCities = new Set(jobs.flatMap((j) => j.cities));
  const output = {
    generatedAt: new Date().toISOString(),
    companies,
    cities: CITIES.filter((c) => usedCities.has(c.id)).map(({ aliases, ...c }) => c),
    ...roleCatalog(),
    jobs,
    errors,
  };

  applyOffices(output, await loadOffices());
  await writeOutput(output);
  return { jobs: jobs.length, companies: Object.keys(companies).length, errors, generatedAt: output.generatedAt };
}

// Write a temporary file and rename it, so a reader never sees half a file.
async function writeOutput(output) {
  await mkdir(dirname(config.dataFile), { recursive: true });
  await writeAtomic(config.dataFile, JSON.stringify(output));
  await writeAtomic(config.summaryFile, JSON.stringify(buildSummary(output)));
}

// ---------- Summary for the landing page ----------

const DAY_MS = 86_400_000;
const SUMMARY_CITY = "bengaluru";
const SUMMARY_LIST = 12;

/**
 * A few kilobytes for the landing page: totals, recent counts, the cities and
 * companies with the most jobs in India, and one city's company pins for the
 * hero map. Counts are as of generatedAt.
 */
export function buildSummary(output) {
  const now = Date.parse(output.generatedAt);
  const posted = (j) => Date.parse(j.postedAt);
  const india = new Set(output.cities.filter((c) => c.country === "India").map((c) => c.id));
  const indiaJobs = output.jobs.filter((j) => j.cities.some((c) => india.has(c)));

  const byCity = new Map();
  for (const job of output.jobs) {
    for (const id of job.cities) {
      const entry = byCity.get(id) ?? { jobs: 0, week: 0, companies: new Set() };
      entry.jobs++;
      if (posted(job) >= now - 7 * DAY_MS) entry.week++;
      entry.companies.add(job.company);
      byCity.set(id, entry);
    }
  }
  const cities = output.cities
    .map((c) => ({ ...c, jobs: byCity.get(c.id)?.jobs ?? 0, week: byCity.get(c.id)?.week ?? 0, companies: byCity.get(c.id)?.companies.size ?? 0 }))
    .filter((c) => c.jobs > 0)
    .sort((a, b) => (b.country === "India") - (a.country === "India") || b.jobs - a.jobs)
    .slice(0, SUMMARY_LIST);

  const byCompany = new Map();
  for (const job of indiaJobs) byCompany.set(job.company, (byCompany.get(job.company) ?? 0) + 1);
  const companies = [...byCompany]
    .sort((a, b) => b[1] - a[1])
    .slice(0, SUMMARY_LIST)
    .map(([slug, jobs]) => ({ slug, name: output.companies[slug]?.name ?? slug, jobs }));

  // Company pins in one city, with each company's newest posting for colour.
  const pins = new Map();
  for (const job of output.jobs) {
    if (!job.cities.includes(SUMMARY_CITY)) continue;
    const pin = pins.get(job.company) ?? { company: job.company, jobs: 0, newest: null };
    pin.jobs++;
    if (job.postedAt && (!pin.newest || job.postedAt > pin.newest)) pin.newest = job.postedAt;
    pins.set(job.company, pin);
  }

  return {
    generatedAt: output.generatedAt,
    jobs: output.jobs.length,
    companies: Object.keys(output.companies).length,
    cities: output.cities.length,
    india: { jobs: indiaJobs.length, companies: byCompany.size },
    recent: {
      day: output.jobs.filter((j) => posted(j) >= now - DAY_MS).length,
      week: output.jobs.filter((j) => posted(j) >= now - 7 * DAY_MS).length,
      month: output.jobs.filter((j) => posted(j) >= now - 30 * DAY_MS).length,
    },
    topCities: cities,
    topCompanies: companies,
    heroCity: {
      ...output.cities.find((c) => c.id === SUMMARY_CITY),
      pins: [...pins.values()].map((p) => ({
        ...p,
        name: output.companies[p.company]?.name ?? p.company,
        office: output.companies[p.company]?.offices?.[SUMMARY_CITY] ?? null,
      })),
    },
  };
}

// ---------- Offices ----------

/** Offices typed into companies.json: { cityId: [lat, lng] }. They win over lookups. */
function manualOffices(offices = {}) {
  return Object.fromEntries(
    Object.entries(offices)
      .filter(([, v]) => Array.isArray(v) && v.length === 2)
      .map(([city, [lat, lng]]) => [city, { lat, lng, label: null, source: "manual" }]),
  );
}

/** Each company and city that has jobs, as office lookup requests. */
function officePairs(output) {
  const cities = new Map(output.cities.map((c) => [c.id, c]));
  const pairs = new Map();
  for (const job of output.jobs) {
    for (const cityId of job.cities) {
      const key = `${job.company}|${cityId}`;
      if (!pairs.has(key) && output.companies[job.company]?.offices?.[cityId]?.source !== "manual") {
        pairs.set(key, { key, company: output.companies[job.company].name, city: cities.get(cityId) });
      }
    }
  }
  return [...pairs.values()];
}

/** Put found offices on each company, keeping ones typed into companies.json. */
function applyOffices(output, found) {
  for (const [key, office] of Object.entries(found)) {
    if (office.miss) continue;
    const [slug, cityId] = key.split("|");
    const company = output.companies[slug];
    if (!company || company.offices[cityId]?.source === "manual") continue;
    company.offices[cityId] = { lat: office.lat, lng: office.lng, label: office.label, source: "openstreetmap" };
  }
}

/** Look up offices not found yet, then rewrite the jobs file with them. Slow: one lookup a second. */
export async function placeOffices({ log = () => {} } = {}) {
  if (config.officeLookups <= 0) return { tried: 0, found: 0, remaining: 0 };
  const output = JSON.parse(await readFile(config.dataFile, "utf8"));
  const result = await lookUpOffices(officePairs(output), { limit: config.officeLookups, log });
  if (result.tried) {
    // Re-read in case a refresh replaced the file during the lookups.
    const latest = JSON.parse(await readFile(config.dataFile, "utf8"));
    applyOffices(latest, result.offices);
    await writeOutput(latest);
  }
  return result;
}
