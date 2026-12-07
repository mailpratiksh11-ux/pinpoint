import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const config = {
  port: Number(process.env.PORT ?? 4000),
  refreshHours: Number(process.env.REFRESH_HOURS ?? 1),
  /** A manual refresh within this many minutes of the last one returns the current data. */
  refreshCooldownMinutes: Number(process.env.REFRESH_COOLDOWN_MINUTES ?? 10),
  /** When set, POST /api/refresh needs the header `x-refresh-token: <value>`. */
  refreshToken: process.env.REFRESH_TOKEN || null,
  /** Origin allowed to call the API from a browser; "*" allows any. */
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  companiesFile: join(backendRoot, "companies.json"),
  dataFile: process.env.DATA_FILE ?? join(backendRoot, "data", "jobs.json"),
  /** Small totals for the landing page, written beside the jobs file. */
  summaryFile: process.env.SUMMARY_FILE ?? join(backendRoot, "data", "summary.json"),
  /** Office locations found on OpenStreetMap. Kept with the code, since each is looked up only once. */
  officesFile: process.env.OFFICES_FILE ?? join(backendRoot, "offices.json"),
  /** Set to 0 to skip office lookups, e.g. when offline. */
  officeLookups: Number(process.env.OFFICE_LOOKUPS ?? 400),
  /** The built frontend. When the folder exists the backend serves it too. */
  frontendDist: process.env.FRONTEND_DIST ?? join(backendRoot, "..", "frontend", "dist"),
};
