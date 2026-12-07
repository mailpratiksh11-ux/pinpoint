// Real office locations, looked up once per company and city on OpenStreetMap
// (Nominatim) and remembered in offices.json.
//
// Nominatim's rules: at most one request a second, an identifying user agent,
// and keep the results instead of asking again. A place counts as the office
// only when OpenStreetMap files it as an office or building whose name matches
// the company, within 40 km of the city. Anything else stays a miss, and the
// map places that pin in the city area instead. Misses are retried after 60 days.
import { readFile, writeFile, rename } from "node:fs/promises";
import { config } from "./config.mjs";

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "pinpoint-job-map/0.3 (self-hosted startup job map)";
const GAP_MS = 1_100;
const RETRY_MISS_DAYS = 60;
const MAX_KM = 40;
// Shops and similar are left out: a shop called "Zeta" is not Zeta's office.
const OFFICE_CATEGORIES = new Set(["office", "building", "commercial"]);
const STOP_WORDS = new Set(["the", "and", "of", "india", "technologies", "technology", "labs", "ai", "inc", "pvt", "ltd", "limited", "private"]);

// Offices found so far ship with the code. When OFFICES_FILE points somewhere
// else (a folder kept across redeploys), that file starts from this copy.
const BUNDLED_OFFICES = new URL("../offices.json", import.meta.url);

export async function loadOffices() {
  for (const source of [config.officesFile, BUNDLED_OFFICES]) {
    try {
      return JSON.parse(await readFile(source, "utf8"));
    } catch {
      // Not there yet: try the next source.
    }
  }
  return {};
}

async function saveOffices(offices) {
  const sorted = Object.fromEntries(Object.entries(offices).sort(([a], [b]) => a.localeCompare(b)));
  const temporary = `${config.officesFile}.tmp`;
  await writeFile(temporary, `${JSON.stringify(sorted, null, 1)}\n`);
  await rename(temporary, config.officesFile);
}

function km(lat1, lng1, lat2, lng2) {
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

const words = (s) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !STOP_WORDS.has(w));

/** The place's name has to carry the company's name, e.g. "Razorpay Software Private Limited" for Razorpay. */
function nameMatches(company, place) {
  const want = words(company);
  const have = new Set(words(place ?? ""));
  return want.length > 0 && want.every((w) => have.has(w));
}

async function lookUp(company, city) {
  const url = `${ENDPOINT}?format=jsonv2&limit=5&q=${encodeURIComponent(`${company}, ${city.name}, ${city.country}`)}`;
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`);
  const places = await response.json();
  const place = places.find(
    (p) =>
      OFFICE_CATEGORIES.has(p.category) &&
      nameMatches(company, p.name) &&
      km(city.lat, city.lng, Number(p.lat), Number(p.lon)) <= MAX_KM,
  );
  return place ? { lat: Number(Number(place.lat).toFixed(5)), lng: Number(Number(place.lon).toFixed(5)), label: place.name } : null;
}

/**
 * Look up offices not tried yet (or misses older than RETRY_MISS_DAYS), at
 * most `limit` per call so a refresh never waits too long; the rest are picked
 * up next time. pairs: [{ key, company, city }].
 */
export async function lookUpOffices(pairs, { limit = 400, log = () => {} } = {}) {
  const offices = await loadOffices();
  const stale = Date.now() - RETRY_MISS_DAYS * 86_400_000;
  const todo = pairs.filter(({ key }) => !offices[key] || (offices[key].miss && Date.parse(offices[key].checkedAt) < stale));
  const batch = todo.slice(0, limit);
  let found = 0;
  for (const [i, { key, company, city }] of batch.entries()) {
    try {
      const office = await lookUp(company, city);
      offices[key] = office ? { ...office, checkedAt: new Date().toISOString() } : { miss: true, checkedAt: new Date().toISOString() };
      if (office) found++;
    } catch (error) {
      log(`  Office lookup stopped: ${error.message}`);
      break;
    }
    if ((i + 1) % 50 === 0) {
      log(`  Offices: ${i + 1} of ${batch.length} looked up, ${found} found`);
      await saveOffices(offices);
    }
    await new Promise((r) => setTimeout(r, GAP_MS));
  }
  if (batch.length) await saveOffices(offices);
  return { tried: batch.length, found, remaining: todo.length - batch.length, offices };
}
