// Two ways to get jobs:
// - From the backend (default). VITE_API_URL is its address when it is on
//   another host; empty means the same site.
// - As a static file (VITE_STATIC=1), for hosting without a server such as
//   GitHub Pages. jobs.json sits beside the page and is replaced on a schedule.
import { buildMeta, queryToParams, runQuery } from "../../shared/query.js";

const STATIC = import.meta.env.VITE_STATIC === "1";
const API = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

/** Only a backend can fetch new jobs on request. */
export const canRefresh = !STATIC;

/**
 * An Error from a failed response. `retry` is true when the server says it is
 * still fetching jobs (just after an update), so the page should wait and try again.
 */
async function readError(response) {
  let message = `HTTP ${response.status}`;
  let retry = false;
  try {
    const body = await response.json();
    message = body.error ?? message;
    retry = body.retry === true;
  } catch {
    // Not JSON: keep the status.
  }
  return Object.assign(new Error(message), { retry });
}

async function getJson(url) {
  let response;
  try {
    response = await fetch(url, { cache: "no-cache" });
  } catch {
    throw new Error(
      STATIC
        ? "The job list couldn't be downloaded. Check your connection, then reload this page."
        : "The jobs server isn't reachable. Check your connection, then reload this page.",
    );
  }
  if (!response.ok) throw await readError(response);
  return response.json();
}

/** Every job at once. Only the static copy needs this; the server answers searches instead. */
export const fetchJobs = () => getJson(STATIC ? `${import.meta.env.BASE_URL}jobs.json` : `${API}/api/jobs`);

// ---------- Search ----------
//
// With a server, each filter change asks /api/search for one screen of
// results (tens of KB). The static copy has no server, so it downloads all
// jobs once and runs the same shared engine in the browser.

let local = null; // the static copy's jobs, loaded once per update

/** Totals, cities and the role catalogue; changes only when the jobs are updated. */
export async function getMeta() {
  if (!STATIC) return getJson(`${API}/api/meta`);
  local = await fetchJobs();
  return buildMeta(local);
}

/** One screen of results: total, a page of jobs, filter counts, map pins. */
export async function search(query) {
  if (!STATIC) return getJson(`${API}/api/search?${queryToParams(query)}`);
  local ??= await fetchJobs();
  return runQuery(local, query);
}

/** When the jobs on offer now were fetched (ISO time), to tell if the page's copy is out of date. */
export async function fetchVersion() {
  const url = STATIC ? `${import.meta.env.BASE_URL}summary.json` : `${API}/api/health`;
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) return null;
  return (await response.json()).generatedAt ?? null;
}

/** Totals, top cities and companies, and one city's pins, for the landing page. */
export async function fetchSummary() {
  const url = STATIC ? `${import.meta.env.BASE_URL}summary.json` : `${API}/api/summary`;
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw await readError(response);
  return response.json();
}

export async function requestRefresh() {
  const response = await fetch(`${API}/api/refresh`, { method: "POST" });
  if (!response.ok) throw await readError(response);
  return response.json();
}
