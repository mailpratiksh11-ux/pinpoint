// Naukri (naukri.com), read through the search API its own website calls.
//
// Naukri has no public jobs API, but the endpoint its search page uses
// (`/jobapi/v3/search`) answers plain requests once it is given an `nkparam`
// token. That token is RSA (PKCS#1 v1.5) signed text, `v0|<ms>|121_srp`,
// signed with a public key Naukri ships to every browser. The signing is
// the approach the MIT-licensed JobSpy project (speedyapply/JobSpy) uses.
//
// Each result carries the title, employer, posted date, the cities it is
// open in, an experience range and a short description. Naukri caps a page at
// about 100 jobs and rate-limits bursts, so pages are read with a pause.
import { randomInt } from "node:crypto";

const ENDPOINT = "https://www.naukri.com/jobapi/v3/search";
const BASE = "https://www.naukri.com";
const PER_PAGE = 100; // the API's practical maximum
const MAX_PAGES = 30;
const GAP_MS = Number(process.env.NAUKRI_PAUSE_MS ?? 4000);

// The public key Naukri's own site uses to sign `nkparam`. It is not a secret.
const PUBLIC_KEY = "MFwwDQYJKoZIhvcNAQEBBQADSwAwSAJBALrlQ+djR0RjJwBF1xuisHmdFv334MImK6LgzJhmLhN7B5yuEyaKoasgXQk3+OQglsOaBxEJ0j5PcTL3nbOvt80CAwEAAQ==";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

// ---------- nkparam ----------

/** Reads one DER value at offset i: [value, nextOffset]. */
function readDer(buffer, i) {
  let length = buffer[i + 1];
  i += 2;
  if (length & 0x80) {
    const size = length & 0x7f;
    length = 0;
    for (let k = 0; k < size; k++) length = (length << 8) | buffer[i + k];
    i += size;
  }
  return [buffer.subarray(i, i + length), i + length];
}

/** The RSA modulus and exponent from the base64 SubjectPublicKeyInfo key. */
function publicKey() {
  const der = Buffer.from(PUBLIC_KEY, "base64");
  const [key] = readDer(der, 0);
  const [, afterAlgorithm] = readDer(key, 0);
  const [bitString] = readDer(key, afterAlgorithm);
  const [rsaKey] = readDer(bitString.subarray(1), 0);
  const [modulus, afterModulus] = readDer(rsaKey, 0);
  const [exponent] = readDer(rsaKey, afterModulus);
  return {
    modulus: BigInt("0x" + modulus.toString("hex")),
    exponent: BigInt("0x" + exponent.toString("hex")),
  };
}

const KEY = publicKey();

function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = base % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

/** Naukri's request token: RSA PKCS#1 v1.5 of "v0|<ms>|121_<page>". */
export function generateNkparam(page = "srp") {
  const { modulus, exponent } = KEY;
  const size = Math.ceil(modulus.toString(2).length / 8);
  const message = Buffer.from(`v0|${Date.now()}|121_${page}`, "utf8");
  const padding = Buffer.alloc(size - 3 - message.length);
  for (let k = 0; k < padding.length; k++) padding[k] = randomInt(1, 256);
  const block = Buffer.concat([Buffer.from([0x00, 0x02]), padding, Buffer.from([0x00]), message]);
  let hex = modPow(BigInt("0x" + block.toString("hex")), exponent, modulus).toString(16);
  if (hex.length < size * 2) hex = "0".repeat(size * 2 - hex.length) + hex;
  return Buffer.from(hex, "hex").toString("base64");
}

// ---------- reading ----------

const REMOTE = /^(remote|work from home|wfh)$/i;
const WORK_MODE = /^(hybrid|remote|work from (?:office|home)|on-?site|in-?office)\s*[-–]\s*(.+)$/i;
const IGNORE_CITY = /^(india|not disclosed|multiple locations|anywhere in india|all areas)$/i;

/**
 * Naukri packs the work mode and the cities into one label: "Bengaluru",
 * "Pune, Mumbai (All Areas)", "Hybrid - Bengaluru(Sarjapur)", "Remote".
 */
export function parseLocation(label) {
  let workMode = null;
  let rest = text(label);
  const mode = rest.match(WORK_MODE);
  if (mode) {
    workMode = /hybrid/i.test(mode[1]) ? "hybrid" : /remote/i.test(mode[1]) ? "remote" : "onsite";
    rest = mode[2];
  }
  if (REMOTE.test(rest)) {
    workMode = "remote";
    return { workMode, cities: ["Remote"] };
  }
  const cities = rest
    .split(",")
    .map((part) => text(part.replace(/\([^)]*\)/g, "")))
    .filter((part) => part && !IGNORE_CITY.test(part));
  return { workMode, cities };
}

/** "0", "5", or nothing, as an experience range the classifier reads. */
export function experienceRange(min, max, phrase) {
  const low = Number(min);
  const high = Number(max);
  const hasLow = Number.isFinite(low) && low >= 0;
  const hasHigh = Number.isFinite(high) && high > 0;
  if (hasLow && hasHigh && high > low) return `${low}-${high}`;
  if (hasLow && low > 0) return `${low}`;
  if (hasHigh) return `${high}`;
  const fromText = text(phrase).match(/(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})/);
  if (fromText) return `${fromText[1]}-${fromText[2]}`;
  const single = text(phrase).match(/^(\d{1,2})/);
  return single ? single[1] : null;
}

async function getPage({ keyword, location, jobAge, page }) {
  const params = new URLSearchParams({
    noOfResults: String(PER_PAGE),
    urlType: "search_by_keyword",
    searchType: "adv",
    keyword,
    pageNo: String(page),
  });
  if (location) params.set("location", location);
  if (jobAge) {
    params.set("jobAge", String(jobAge));
    params.set("sort", "f");
  }
  const response = await fetch(`${ENDPOINT}?${params}`, {
    headers: {
      accept: "application/json",
      appid: "109",
      systemid: "Naukri",
      nkparam: generateNkparam("srp"),
      "user-agent": "pinpoint-job-map/0.4",
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 406) throw new Error("HTTP 406 (recaptcha required; rate limited)");
  if (!response.ok) throw new Error(`HTTP ${response.status} from Naukri`);
  return response.json();
}

/**
 * Jobs from Naukri: for each search, `pages` pages of 100. A failed page keeps
 * the pages already read; a failed first page is only an error for that search.
 * Searches are { keyword, location?, jobAge? }, where jobAge is days.
 */
export async function readNaukri({ searches = [], pages = 2 } = {}, { log = () => {} } = {}) {
  const wanted = searches.filter((search) => search?.keyword);
  const jobs = [];
  const seen = new Set();
  const errors = [];

  for (const search of wanted) {
    let read = 0;
    for (let page = 1; page <= Math.min(pages, MAX_PAGES); page++) {
      if (page > 1) await sleep(GAP_MS);
      let data;
      try {
        data = await getPage({ keyword: search.keyword, location: search.location, jobAge: search.jobAge, page });
      } catch (error) {
        const message = String(error.message ?? error);
        if (!read) errors.push({ search: search.keyword, error: message });
        log(`  Naukri "${search.keyword}": page ${page} failed (${message}), keeping ${read} jobs`);
        break;
      }
      const list = data.jobDetails ?? [];
      for (const j of list) {
        const id = j.jobId ? `nk-${j.jobId}` : null;
        const title = text(j.title);
        const company = text(j.companyName);
        if (!id || !title || !company || seen.has(id)) continue;
        const placeholders = j.placeholders ?? [];
        const locationLabel = placeholders.find((p) => p?.type === "location")?.label ?? "";
        const { workMode, cities } = parseLocation(locationLabel);
        const created = Number(j.createdDate);
        seen.add(id);
        jobs.push({
          id,
          title,
          company,
          url: j.jdURL ? `${BASE}${j.jdURL}` : null,
          postedAt: Number.isFinite(created) && created > 0 ? new Date(created).toISOString() : null,
          locations: cities,
          department: j.roleCategory ?? null,
          description: text(j.jobDescription),
          level: experienceRange(j.minimumExperience, j.maximumExperience, j.experienceText),
          workMode,
        });
        read++;
      }
      if (list.length < PER_PAGE) break;
    }
    if (read) log(`  Naukri "${search.keyword}": ${read} jobs`);
  }

  if (errors.length && !jobs.length) throw new Error(`every Naukri search failed (${errors[0].error})`);
  return jobs;
}
