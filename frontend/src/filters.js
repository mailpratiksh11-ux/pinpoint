// The page's filter state, its link format, and the search query built from
// it. Filter definitions and the search itself live in shared/query.js, used
// by the server too.
import { DEFAULT_RANGE, EXPERIENCE, RANGES, SORTS, WORK_MODES } from "../../shared/query.js";

export { DEFAULT_RANGE, EXPERIENCE, PAGE_SIZE, RANGES, WORK_MODES } from "../../shared/query.js";

export function createState() {
  return {
    range: DEFAULT_RANGE,
    exp: "any",
    modes: new Set(),
    roles: new Set(),
    cities: new Set(),
    savedOnly: false,
    q: "",
    sort: "newest",
  };
}

export function resetFilters(state) {
  Object.assign(state, { range: DEFAULT_RANGE, exp: "any", savedOnly: false, q: "" });
  state.roles.clear();
  state.modes.clear();
  state.cities.clear();
}

/** The search for the current filters. "Today" is the person's own local day. */
export function toQuery(state, saved) {
  return {
    range: state.range,
    exp: state.exp,
    roles: [...state.roles],
    modes: [...state.modes],
    cities: [...state.cities],
    q: state.q,
    sort: state.sort,
    saved: state.savedOnly ? [...saved] : null,
    now: Date.now(),
    todayStart: new Date().setHours(0, 0, 0, 0),
  };
}

/** Filters live in the address so a view can be shared as a link. */
export function readUrl(state, meta) {
  const p = new URLSearchParams(location.search);
  if (RANGES.some((r) => r.id === p.get("range"))) state.range = p.get("range");
  if (EXPERIENCE.some((b) => b.id === p.get("exp"))) state.exp = p.get("exp");
  // A role can be a family ("eng_backend") or a whole group ("engineering").
  for (const r of (p.get("role") ?? "").split(",")) {
    if (meta.roles.some((x) => x.id === r)) state.roles.add(r);
    else for (const family of meta.roles.filter((x) => x.group === r)) state.roles.add(family.id);
  }
  for (const m of (p.get("mode") ?? "").split(",")) if (WORK_MODES.some((x) => x.id === m)) state.modes.add(m);
  for (const c of (p.get("city") ?? "").split(",")) {
    if (c === "remote" || meta.cities.some((x) => x.id === c)) state.cities.add(c);
  }
  if (SORTS.includes(p.get("sort"))) state.sort = p.get("sort");
  state.savedOnly = p.get("saved") === "1";
  state.q = p.get("q") ?? "";
}

export function writeUrl(state) {
  const p = new URLSearchParams();
  if (state.range !== DEFAULT_RANGE) p.set("range", state.range);
  if (state.exp !== "any") p.set("exp", state.exp);
  if (state.roles.size) p.set("role", [...state.roles].join(","));
  if (state.modes.size) p.set("mode", [...state.modes].join(","));
  if (state.cities.size) p.set("city", [...state.cities].join(","));
  if (state.savedOnly) p.set("saved", "1");
  if (state.sort !== "newest") p.set("sort", state.sort);
  if (state.q) p.set("q", state.q);
  const query = p.toString();
  history.replaceState(null, "", query ? `?${query}` : location.pathname);
}
