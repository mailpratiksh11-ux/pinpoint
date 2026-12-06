let timeoutMs = 60_000;

const RETRY_DELAY_MS = 2_000;
let retries = true;

/**
 * Discovery guesses names that mostly don't exist: no retries, and give up
 * quickly on a host that doesn't answer.
 */
export const useDiscoveryLimits = () => {
  retries = false;
  timeoutMs = 8_000;
};

/**
 * Fetch a JSON document (GET, or POST when `body` is given). A server error
 * (5xx) or dropped connection is retried once.
 */
export async function getJson(url, { body, attempt = retries ? 1 : 2 } = {}) {
  let response;
  try {
    response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: {
        accept: "application/json",
        "user-agent": "pinpoint-job-map/0.3",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (attempt === 1) return retry(url, body);
    throw error;
  }
  if (response.status >= 500 && attempt === 1) return retry(url, body);
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

const retry = (url, body) =>
  new Promise((r) => setTimeout(r, RETRY_DELAY_MS)).then(() => getJson(url, { body, attempt: 2 }));

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** Plain text from HTML, including HTML that arrives entity-escaped (as Greenhouse sends it). */
export const htmlToText = (html) =>
  decodeEntities(decodeEntities(html ?? "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
