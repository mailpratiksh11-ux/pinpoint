// The jobs API. It refreshes the data on start when it is missing or old, then
// every REFRESH_HOURS. When the frontend has been built it serves that too, so
// one process can run the whole site.
//
//   GET  /api/jobs      all jobs, cities, roles and companies (gzip when accepted)
//   GET  /api/health    when the data was fetched and whether a fetch is running
//   POST /api/refresh   fetch the job boards now
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, extname, join, normalize, sep } from "node:path";
import { config } from "./config.mjs";
import { refreshJobs, placeOffices, buildSummary } from "./refresh.mjs";
import { runQuery, buildMeta, paramsToQuery } from "../../shared/query.js";
import { buildSeoIndex, renderSeoPage, renderSitemap, sitemapLocations, isSeoRequest } from "./seo.mjs";
import { notifyIndexNow } from "./indexnow.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

// ---------- Job data, kept in memory ----------

let cache = null; // { body, gzip, etag, generatedAt, jobs, data, meta }
let refreshing = null;
let lastRefreshAt = 0;

async function loadCache() {
  try {
    const body = await readFile(config.dataFile);
    const data = JSON.parse(body.toString("utf8"));
    const meta = JSON.stringify(buildMeta(data));
    cache = {
      body,
      gzip: gzipSync(body),
      etag: `"${Date.parse(data.generatedAt).toString(36)}-${body.length.toString(36)}"`,
      generatedAt: data.generatedAt,
      jobs: data.jobs.length,
      // Kept parsed in memory, so /api/search answers in milliseconds.
      data,
      meta: { body: meta, gzip: gzipSync(meta) },
    };
  } catch {
    cache = null;
  }
}

/** Push the latest sitemap to IndexNow (the helper rate-limits itself). */
const announcePages = () => {
  if (cache) notifyIndexNow(sitemapLocations(seoIndex(), config.siteUrl));
};

/** Search-page index for the current dataset, built once per refresh. */
const seoIndex = () => (cache.seoIndex ??= buildSeoIndex(cache.data));

function refresh() {
  refreshing ??= refreshJobs()
    .then(async (result) => {
      lastRefreshAt = Date.now();
      await loadCache();
      console.log(`Fetched ${result.jobs} jobs from ${result.companies} companies, ${result.errors.length} boards failed`);
      announcePages();
      placeOfficesInBackground();
      return result;
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

// Office lookups run at one a second, so they happen after the jobs are
// already being served, and the pins move to real offices once found.
let placing = null;
function placeOfficesInBackground() {
  placing ??= placeOffices()
    .then(async (r) => {
      if (r.found) await loadCache();
      if (r.tried) console.log(`Offices: ${r.found} found of ${r.tried} looked up`);
    })
    .catch((e) => console.error("Office lookup failed:", e.message))
    .finally(() => (placing = null));
}

/** How old the jobs are, from when they were fetched (not when the file was written). */
function dataAgeHours() {
  const fetched = Date.parse(cache?.generatedAt ?? "");
  return Number.isFinite(fetched) ? (Date.now() - fetched) / 3_600_000 : Infinity;
}

/**
 * A fresh server (no saved jobs) loads a recent copy from SEED_URL, so the
 * site shows jobs at once; the background fetch then replaces it. A seed that
 * fails to load is skipped, and the site waits for the fetch as before.
 */
async function loadSeed() {
  if (cache || !config.seedUrl) return;
  try {
    const response = await fetch(config.seedUrl, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const seed = await response.json();
    if (!Array.isArray(seed.jobs) || !seed.jobs.length || !seed.generatedAt) throw new Error("no jobs in it");
    await mkdir(dirname(config.dataFile), { recursive: true });
    await writeFile(config.dataFile, JSON.stringify(seed));
    await writeFile(config.summaryFile, JSON.stringify(buildSummary(seed)));
    await loadCache();
    console.log(`Started from a saved copy: ${seed.jobs.length} jobs fetched ${seed.generatedAt}`);
  } catch (error) {
    console.warn(`No starting copy from ${config.seedUrl} (${error.message}); waiting for the first fetch.`);
  }
}

// ---------- HTTP helpers ----------

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "access-control-allow-origin": config.corsOrigin, ...headers });
  res.end(body);
}

const sendJson = (res, status, value) =>
  send(res, status, JSON.stringify(value), { "content-type": TYPES[".json"], "cache-control": "no-store" });

/** A JSON answer, gzipped when the browser accepts it (search answers shrink about 5x). */
function sendCompressed(req, res, text) {
  const gzip = /\bgzip\b/.test(req.headers["accept-encoding"] ?? "") && text.length > 1024;
  send(res, 200, req.method === "HEAD" ? undefined : gzip ? gzipSync(text) : text, {
    "content-type": TYPES[".json"],
    "cache-control": "no-store",
    vary: "accept-encoding",
    ...(gzip ? { "content-encoding": "gzip" } : {}),
  });
}

/** No jobs at all yet (a fresh start without a starting copy): start fetching, ask to retry. */
function notReady(res) {
  refresh().catch(() => {});
  res.setHeader("retry-after", "5");
  return sendJson(res, 503, { error: "Jobs are still loading.", retry: true });
}

function resolveInside(folder, pathname) {
  const file = normalize(join(folder, pathname));
  return file === folder || file.startsWith(folder + sep) ? file : null;
}

// ---------- Ads ----------
//
// Added on the server, into the HTML itself, so Google's site check sees the
// account tag and script without running JavaScript. The page reads
// window.PINPOINT_ADS to place its labelled ad slots.

function withAds(html) {
  const { client, slots } = config.ads;
  const tags = [
    `<meta name="google-adsense-account" content="${client}" />`,
    `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}" crossorigin="anonymous"></script>`,
    `<script>window.PINPOINT_ADS=${JSON.stringify({ client, slots })};</script>`,
  ].join("\n    ");
  return html.replace("</head>", `    ${tags}\n  </head>`);
}

/** ads.txt lists who may sell ads on this site; AdSense looks for it at the root. */
const adsTxt = () => `google.com, ${config.ads.client.replace("ca-", "")}, DIRECT, f08c47fec0942fa0\n`;

async function serveFrontend(req, res, pathname) {
  const dist = config.frontendDist;
  let file = resolveInside(dist, pathname === "/" ? "index.html" : pathname.slice(1));
  if (!file) return send(res, 404, "Not found");
  // A folder path serves its own index.html (/map/ is the job map); other
  // unknown paths get the landing page.
  if (!extname(file)) {
    const folderIndex = join(file, "index.html");
    file = existsSync(folderIndex) ? folderIndex : join(dist, "index.html");
  } else if (!existsSync(file)) {
    return send(res, 404, "Not found");
  }
  try {
    let body = await readFile(file);
    if (extname(file) === ".html" && config.ads) body = Buffer.from(withAds(body.toString("utf8")));
    const hashed = pathname.startsWith("/assets/");
    send(res, 200, req.method === "HEAD" ? undefined : body, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
    });
  } catch {
    send(res, 404, "Not found");
  }
}

// ---------- Routes ----------

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, "Bad request");
  }

  if (req.method === "OPTIONS") {
    return send(res, 204, undefined, {
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, x-refresh-token",
    });
  }

  if (pathname === "/api/jobs" && (req.method === "GET" || req.method === "HEAD")) {
    // No data yet (a fresh start): begin fetching and answer at once, so the
    // page can say so and retry, instead of one request hanging for minutes.
    if (!cache) {
      refresh().catch(() => {});
      res.setHeader("retry-after", "10");
      return sendJson(res, 503, { error: "Getting the latest jobs. This takes about a minute after an update.", retry: true });
    }
    if (req.headers["if-none-match"] === cache.etag) return send(res, 304, undefined, { etag: cache.etag });
    const gzip = /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
    return send(res, 200, req.method === "HEAD" ? undefined : gzip ? cache.gzip : cache.body, {
      "content-type": TYPES[".json"],
      "cache-control": "no-cache",
      etag: cache.etag,
      vary: "accept-encoding",
      ...(gzip ? { "content-encoding": "gzip" } : {}),
    });
  }

  if (pathname === "/api/summary" && req.method === "GET") {
    try {
      const body = await readFile(config.summaryFile);
      return send(res, 200, body, { "content-type": TYPES[".json"], "cache-control": "no-cache" });
    } catch {
      if (!cache) refresh().catch(() => {});
      res.setHeader("retry-after", "10");
      return sendJson(res, 503, { error: "Getting the latest jobs. This takes about a minute after an update.", retry: true });
    }
  }

  if (pathname === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, {
      ok: Boolean(cache),
      generatedAt: cache?.generatedAt ?? null,
      jobs: cache?.jobs ?? 0,
      refreshing: Boolean(refreshing),
    });
  }

  if (pathname === "/api/refresh" && req.method === "POST") {
    if (config.refreshToken && req.headers["x-refresh-token"] !== config.refreshToken) {
      return sendJson(res, 403, { error: "This server needs a refresh token to fetch jobs." });
    }
    const sinceLast = (Date.now() - lastRefreshAt) / 60_000;
    if (cache && sinceLast < config.refreshCooldownMinutes && !refreshing) {
      return sendJson(res, 200, { skipped: true, generatedAt: cache.generatedAt, jobs: cache.jobs });
    }
    // A full fetch takes minutes, so it runs in the background and this
    // answers at once; open pages pick up the new jobs when it finishes.
    const already = Boolean(refreshing);
    refresh().catch((e) => console.error("Fetch failed:", e));
    return sendJson(res, 202, { started: !already, running: true, generatedAt: cache?.generatedAt ?? null });
  }

  // Search: one screen of results, the filter counts and the map pins,
  // computed in memory from the jobs above. See shared/query.js.
  if (pathname === "/api/search" && (req.method === "GET" || req.method === "HEAD")) {
    if (!cache) return notReady(res);
    const result = runQuery(cache.data, paramsToQuery(url.searchParams));
    return sendCompressed(req, res, JSON.stringify(result));
  }

  // Facts that change only with the data: totals, cities, roles. Fetched once per update.
  if (pathname === "/api/meta" && (req.method === "GET" || req.method === "HEAD")) {
    if (!cache) return notReady(res);
    const gzip = /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
    if (req.headers["if-none-match"] === cache.etag) return send(res, 304, undefined, { etag: cache.etag });
    return send(res, 200, req.method === "HEAD" ? undefined : gzip ? cache.meta.gzip : cache.meta.body, {
      "content-type": TYPES[".json"],
      "cache-control": "no-cache",
      etag: cache.etag,
      vary: "accept-encoding",
      ...(gzip ? { "content-encoding": "gzip" } : {}),
    });
  }

  if (pathname.startsWith("/api/")) return sendJson(res, 404, { error: "No such API route." });

  if (pathname === "/ads.txt") {
    if (!config.ads) return send(res, 404, "Not found");
    return send(res, 200, req.method === "HEAD" ? undefined : adsTxt(), { "content-type": "text/plain; charset=utf-8" });
  }

  // IndexNow proves ownership of the host with a plain key file at the root.
  if ((req.method === "GET" || req.method === "HEAD") && config.indexNowKey && pathname === `/${config.indexNowKey}.txt`) {
    return send(res, 200, req.method === "HEAD" ? undefined : config.indexNowKey, { "content-type": TYPES[".txt"], "cache-control": "public, max-age=3600" });
  }

  // Search landing pages (/jobs/..., /companies/...) and the sitemap are
  // rendered by the server from the same data the API serves. See seo.mjs.
  if ((req.method === "GET" || req.method === "HEAD") && isSeoRequest(pathname)) {
    if (!cache) {
      refresh().catch(() => {});
      res.setHeader("retry-after", "5");
      const loading = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Pinpoint: loading jobs</title></head><body><p>Jobs are still loading. <a href="/jobs/">Try again</a> in a few seconds.</p></body></html>`;
      return send(res, 503, req.method === "HEAD" ? undefined : loading, { "content-type": TYPES[".html"], "cache-control": "no-store" });
    }
    if (pathname === "/sitemap.xml") {
      const xml = (cache.sitemap ??= renderSitemap(seoIndex(), config.siteUrl));
      return send(res, 200, req.method === "HEAD" ? undefined : xml, { "content-type": TYPES[".xml"], "cache-control": "public, max-age=3600" });
    }
    const page = renderSeoPage(seoIndex(), cache.data, pathname, url.search, config.siteUrl);
    if (page) {
      if (page.redirect) return send(res, 301, undefined, { location: page.redirect });
      return send(res, page.status, req.method === "HEAD" ? undefined : page.html, {
        "content-type": TYPES[".html"],
        "cache-control": page.status === 200 ? "public, max-age=300, stale-while-revalidate=600" : "no-store",
      });
    }
  }

  if ((req.method === "GET" || req.method === "HEAD") && existsSync(config.frontendDist)) {
    return serveFrontend(req, res, pathname);
  }
  send(res, 404, "Not found. In development, open the frontend at http://localhost:5173.");
});

await loadCache();
server.listen(config.port, async () => {
  console.log(`API running at http://localhost:${config.port}/api/jobs`);
  if (existsSync(config.frontendDist)) console.log(`Site running at http://localhost:${config.port}`);
  await loadSeed();
  announcePages();
  if (dataAgeHours() > config.refreshHours) {
    console.log("Job data is missing or old, fetching now…");
    refresh().catch((e) => console.error("Fetch failed:", e));
  }
  setInterval(() => refresh().catch((e) => console.error("Fetch failed:", e)), config.refreshHours * 3_600_000).unref();
});
