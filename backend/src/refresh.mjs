// Reads every company's job board and writes the combined jobs file.
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { config } from "./config.mjs";
import { SOURCES } from "./sources/index.mjs";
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

  const readBoard = async (company) => {
    const slug = slugify(company.name);
    const read = SOURCES[company.ats];
    if (!read) {
      errors.push({ company: company.name, error: `Unknown ats "${company.ats}"` });
      return;
    }
    try {
      const raw = await read(company.board);
      companies[slug] = { name: company.name, offices: manualOffices(company.offices) };
      for (const job of raw) {
        if (!job.title || !job.url) continue;
        const posted = Date.parse(job.postedAt);
        const locations = job.locations.filter(Boolean);
        // Offices are only extra hints; the location shown is the job's own.
        const shownLocation = [...new Set(locations.slice(0, 3))].join("; ");
        jobs.push({
          id: `${slug}:${job.id}`,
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
      }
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
async function writeAtomic(file, text) {
  const temporary = `${file}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, file);
}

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
