// `npm run fetch`: refresh the jobs file once, then look up offices not found
// yet, without starting the server.
import { refreshJobs, placeOffices } from "./refresh.mjs";
import { config } from "./config.mjs";

console.log("Fetching job boards…");
const result = await refreshJobs({ log: console.log });
console.log(
  `Saved ${result.jobs} jobs from ${result.companies} companies to ${config.dataFile}` +
    (result.errors.length ? ` (${result.errors.length} boards failed)` : ""),
);

if (config.officeLookups > 0) {
  console.log("Looking up offices on OpenStreetMap (one a second)…");
  const offices = await placeOffices({ log: console.log });
  console.log(
    `Offices: ${offices.found} found of ${offices.tried} looked up` +
      (offices.remaining ? `, ${offices.remaining} left for the next run` : ""),
  );
}
