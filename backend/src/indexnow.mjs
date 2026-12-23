// Tell IndexNow (Bing, Yandex and other participating engines) which pages
// changed, so they queue them without waiting for a sitemap crawl. Google
// doesn't use IndexNow; its pages are discovered through the sitemap instead.
//
// The key is public proof of ownership: it is served at /<key>.txt and sent
// with every submission. Set INDEXNOW=0 to turn the pings off.

import { config } from "./config.mjs";

const ENDPOINT = "https://api.indexnow.org/indexnow";
const MAX_URLS = 10_000; // IndexNow's limit per request
const GAP_MS = 12 * 3_600_000; // at most two full pushes a day, well inside quotas

let lastPingAt = 0;

export async function pingIndexNow(urls, { log = console.log } = {}) {
  const { indexNowKey: key, siteUrl } = config;
  if (!config.indexNowEnabled || !key || !urls?.length) return null;
  const origin = new URL(siteUrl);
  // Never ping from local development or a preview host.
  if (origin.protocol !== "https:" || /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(origin.hostname)) return null;

  const body = JSON.stringify({
    host: origin.host,
    key,
    keyLocation: `${siteUrl}/${key}.txt`,
    urlList: urls.slice(0, MAX_URLS),
  });
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body,
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      log(`IndexNow: HTTP ${response.status}${detail ? ` (${detail})` : ""}`);
    } else {
      log(`IndexNow: submitted ${Math.min(urls.length, MAX_URLS)} URLs (HTTP ${response.status})`);
    }
    return response.status;
  } catch (error) {
    log(`IndexNow: failed (${error.message})`);
    return null;
  }
}

/** Push the current sitemap, at most once every GAP_MS, without blocking responses. */
export function notifyIndexNow(urls, { log = console.log, force = false } = {}) {
  if (!config.indexNowEnabled || !urls?.length) return;
  if (!force && Date.now() - lastPingAt < GAP_MS) return;
  lastPingAt = Date.now();
  pingIndexNow(urls, { log }).catch(() => {});
}
