// `npm run discover [file]`: find job boards for the companies in a list
// (candidates.txt by default) and add the ones with jobs in India to
// companies.json. Safe to run again: companies already listed are skipped.
//
// Board names are guessed from each company name ("Urban Company" ->
// urbancompany, urban-company, urbancompanyindia, ...) plus any extras given
// after "|". A guess can land on a different company with the same name, so a
// board is only kept when it has jobs in an Indian city.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { config } from "./config.mjs";
import { SOURCES } from "./sources/index.mjs";
import { useDiscoveryLimits } from "./sources/http.mjs";
import { CITIES, matchCities } from "./classify/cities.mjs";

useDiscoveryLimits();
const CONCURRENCY = 16;
const SUFFIXES = ["", "india", "hq", "tech"];
const INDIAN_CITIES = new Set(CITIES.filter((c) => c.country === "India").map((c) => c.id));

// With no argument, both lists are read: candidates.txt (names to guess
// boards for) and boards.txt (exact "system board Name" lines).
const folder = join(config.companiesFile, "..");
const files = process.argv[2] ? [process.argv[2]] : [join(folder, "candidates.txt"), join(folder, "boards.txt")];
const lines = [];
for (const file of files) {
  try {
    lines.push(...(await readFile(file, "utf8")).split(/\r?\n/));
  } catch {
    console.log(`Skipping ${file}: not found.`);
  }
}
const candidates = lines
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => {
    // An exact board: "lever hevodata Hevo Data". Board names keep their case.
    const exact = line.match(/^(\S+)\s+(\S+)\s+(.+)$/);
    if (exact && SOURCES[exact[1]]) return { name: exact[3].trim(), boards: [exact[2]], only: exact[1] };
    const [name, extra = ""] = line.split("|").map((s) => s.trim());
    const plain = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "");
    const bases = [plain.replace(/ /g, ""), plain.replace(/ /g, "-")];
    const boards = new Set([
      ...bases.flatMap((b) => SUFFIXES.map((s) => b + s)),
      ...extra.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    ]);
    return { name, boards: [...boards].filter((b) => /^[a-z0-9-]+$/.test(b)) };
  });

const listing = JSON.parse(await readFile(config.companiesFile, "utf8"));
const known = new Set(listing.companies.map((c) => c.name.toLowerCase()));
const knownBoards = new Set(listing.companies.map((c) => `${c.ats}:${c.board}`));
const todo = candidates.filter((c) => !known.has(c.name.toLowerCase()));

// Every (company, system, board name) guess, tried with bounded concurrency.
// Guessed names are only tried where a missing board is a cheap, clean 404.
// Workable rate-limits callers that ask for many boards that don't exist, so
// it (and the two smaller systems) are only checked with exact names.
const GUESSABLE = ["greenhouse", "lever", "ashby", "smartrecruiters"];
const attempts = todo.flatMap((c) =>
  (c.only ? [c.only] : GUESSABLE).flatMap((ats) => c.boards.map((board) => ({ c, ats, board }))),
);
console.log(`Trying ${attempts.length} board names for ${todo.length} companies…`);

const found = new Map(); // company name -> best { ats, board, jobs, india }
let done = 0;
let next = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < attempts.length) {
      const { c, ats, board } = attempts[next++];
      if (++done % 500 === 0) console.log(`  ${done} of ${attempts.length} tried, ${found.size} found`);
      if (knownBoards.has(`${ats}:${board}`)) continue;
      try {
        const jobs = await SOURCES[ats](board);
        if (!jobs.length) continue;
        const india = jobs.filter((j) => matchCities(j.locations).some((id) => INDIAN_CITIES.has(id))).length;
        if (!india) continue;
        const best = found.get(c.name);
        if (!best || india > best.india) found.set(c.name, { ats, board, jobs: jobs.length, india });
      } catch {
        // No board under this name on this system.
      }
    }
  }),
);

if (!found.size) {
  console.log("No new boards with jobs in India were found.");
} else {
  console.log(`\nFound ${found.size} companies:`);
  // Re-read before saving, so a list changed meanwhile (by hand or by
  // another run) keeps its additions.
  const latest = JSON.parse(await readFile(config.companiesFile, "utf8"));
  const have = new Set(latest.companies.flatMap((c) => [c.name.toLowerCase(), `${c.ats}:${c.board}`]));
  for (const [name, f] of [...found].sort((a, b) => b[1].india - a[1].india)) {
    console.log(`  ${name.padEnd(28)} ${f.ats.padEnd(15)} ${f.board.padEnd(32)} ${f.india} in India, ${f.jobs} in all`);
    if (have.has(name.toLowerCase()) || have.has(`${f.ats}:${f.board}`)) continue;
    latest.companies.push({ name, ats: f.ats, board: f.board });
  }
  await writeFile(config.companiesFile, `${JSON.stringify(latest, null, 2)}\n`);
  console.log(`\nAdded them to ${config.companiesFile}. Run "npm run fetch" to load their jobs.`);
}
