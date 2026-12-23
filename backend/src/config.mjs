import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** AdSense settings, or null when not configured or malformed (then no ads run). */
function adsConfig(env) {
  const client = (env.ADSENSE_CLIENT ?? "").trim();
  if (!client) return null;
  if (!/^ca-pub-\d{16}$/.test(client)) {
    console.warn(`ADSENSE_CLIENT "${client}" is not "ca-pub-" followed by 16 digits; ads stay off.`);
    return null;
  }
  const slot = (name) => {
    const value = (env[name] ?? "").trim();
    return /^\d{6,12}$/.test(value) ? value : null;
  };
  return { client, slots: { landing: slot("ADSENSE_SLOT_LANDING"), list: slot("ADSENSE_SLOT_LIST") } };
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  refreshHours: Number(process.env.REFRESH_HOURS ?? 1),
  /** A manual refresh within this many minutes of the last one returns the current data. */
  refreshCooldownMinutes: Number(process.env.REFRESH_COOLDOWN_MINUTES ?? 10),
  /** When set, POST /api/refresh needs the header `x-refresh-token: <value>`. */
  refreshToken: process.env.REFRESH_TOKEN || null,
  /** Origin allowed to call the API from a browser; "*" allows any. */
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  companiesFile: process.env.COMPANIES_FILE ?? join(backendRoot, "companies.json"),
  /** LinkedIn job searches; set LINKEDIN=0 to skip LinkedIn entirely. */
  linkedinFile: process.env.LINKEDIN_FILE ?? join(backendRoot, "linkedin.json"),
  linkedinEnabled: Number(process.env.LINKEDIN ?? 1) > 0,
  /** How many LinkedIn jobs get a description fetched (one request each). */
  linkedinDetails: Number(process.env.LINKEDIN_DETAILS ?? 0),
  /** Last successful result per search, reused when LinkedIn rate-limits a refresh. */
  linkedinCacheFile: process.env.LINKEDIN_CACHE_FILE ?? join(backendRoot, "data", "linkedin-cache.json"),
  /** Jobfound job list; set JOBFOUND=0 to skip it. */
  jobfoundFile: process.env.JOBFOUND_FILE ?? join(backendRoot, "jobfound.json"),
  jobfoundEnabled: Number(process.env.JOBFOUND ?? 1) > 0,
  /** Shine searches; set SHINE=0 to skip Shine, which needs no key. */
  shineFile: process.env.SHINE_FILE ?? join(backendRoot, "shine.json"),
  shineEnabled: Number(process.env.SHINE ?? 1) > 0,
  /** Hirist searches; set HIRIST=0 to skip Hirist, which needs no key. */
  hiristFile: process.env.HIRIST_FILE ?? join(backendRoot, "hirist.json"),
  hiristEnabled: Number(process.env.HIRIST ?? 1) > 0,
  /** Naukri searches; set NAUKRI=0 to skip Naukri, which needs no key. */
  naukriFile: process.env.NAUKRI_FILE ?? join(backendRoot, "naukri.json"),
  naukriEnabled: Number(process.env.NAUKRI ?? 1) > 0,
  /** Foundit searches; set FOUNDIT=0 to skip Foundit, which needs no key. */
  founditFile: process.env.FOUNDIT_FILE ?? join(backendRoot, "foundit.json"),
  founditEnabled: Number(process.env.FOUNDIT ?? 1) > 0,
  /** Indeed searches (per city); set INDEED=0 to skip Indeed, which needs no key. */
  indeedFile: process.env.INDEED_FILE ?? join(backendRoot, "indeed.json"),
  indeedEnabled: Number(process.env.INDEED ?? 1) > 0,
  /** Instahyre searches; set INSTAHYRE=0 to skip it, which needs no key. */
  instahyreFile: process.env.INSTAHYRE_FILE ?? join(backendRoot, "instahyre.json"),
  instahyreEnabled: Number(process.env.INSTAHYRE ?? 1) > 0,
  /** First-seen dates for Instahyre jobs, which carry no posted date. */
  instahyreCacheFile: process.env.INSTAHYRE_CACHE_FILE ?? join(backendRoot, "data", "instahyre-cache.json"),
  /** Glassdoor and other boards through Google for Jobs; needs SERPAPI_KEY. */
  metasearchFile: process.env.METASEARCH_FILE ?? join(backendRoot, "metasearch.json"),
  metasearchEnabled: Number(process.env.METASEARCH ?? 1) > 0 && Boolean(process.env.SERPAPI_KEY),
  serpApiKey: process.env.SERPAPI_KEY ?? "",
  /** Successful results are reused for this long, so each search costs few credits. */
  metasearchCacheFile: process.env.METASEARCH_CACHE_FILE ?? join(backendRoot, "data", "metasearch-cache.json"),
  metasearchTtlHours: Number(process.env.METASEARCH_TTL_HOURS ?? 48),
  /** Hard cap on SerpApi searches per month; the free plan allows 250. */
  metasearchMonthlyCredits: Number(process.env.METASEARCH_MONTHLY_CREDITS ?? 200),
  dataFile: process.env.DATA_FILE ?? join(backendRoot, "data", "jobs.json"),
  /** Small totals for the landing page, written beside the jobs file. */
  summaryFile: process.env.SUMMARY_FILE ?? join(backendRoot, "data", "summary.json"),
  /** Office locations found on OpenStreetMap. Kept with the code, since each is looked up only once. */
  officesFile: process.env.OFFICES_FILE ?? join(backendRoot, "offices.json"),
  /** Set to 0 to skip office lookups, e.g. when offline. */
  officeLookups: Number(process.env.OFFICE_LOOKUPS ?? 400),
  /**
   * Where a fresh server with no saved jobs gets a starting copy, so pages
   * show jobs at once while the first fetch runs. The GitHub Pages copy is
   * rebuilt hourly. Set SEED_URL to "" to start empty instead.
   */
  seedUrl: process.env.SEED_URL ?? "https://mailpratiksh11-ux.github.io/pinpoint/jobs.json",
  /** The built frontend. When the folder exists the backend serves it too. */
  frontendDist: process.env.FRONTEND_DIST ?? join(backendRoot, "..", "frontend", "dist"),
  /** Public origin, used for canonical URLs, structured data and the sitemap. */
  siteUrl: (process.env.SITE_URL ?? "https://pinpoint.heypratikk.com").replace(/\/$/, ""),
  /** IndexNow ownership key, served at /<key>.txt and sent to Bing and Yandex. */
  indexNowKey: (process.env.INDEXNOW_KEY ?? "7f3a9c2e4b8d1f6a0c5e9b2d4f7a1c3e").trim(),
  indexNowEnabled: Number(process.env.INDEXNOW ?? 1) > 0,
  /**
   * Google AdSense. Unset (the default) means no ads, no ad script and no
   * cookie notice. ADSENSE_CLIENT is the publisher id, "ca-pub-" + 16 digits;
   * the slot ids come from ad units created in AdSense.
   */
  ads: adsConfig(process.env),
};
