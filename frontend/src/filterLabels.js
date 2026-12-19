import { DEFAULT_RANGE, EXPERIENCE, RANGES, WORK_MODES } from "./filters.js";

/** The active filters as removable tags, with fully chosen groups collapsed. */
export function activeFilters(filters, meta, rolesById, citiesById) {
  const list = [];

  if (filters.range !== DEFAULT_RANGE) {
    list.push({ key: "range", label: RANGES.find((range) => range.id === filters.range)?.label ?? filters.range });
  }
  if (filters.exp !== "any") {
    list.push({ key: "exp", label: EXPERIENCE.find((band) => band.id === filters.exp)?.label ?? filters.exp });
  }
  for (const mode of filters.modes) {
    list.push({ key: `mode:${mode}`, label: WORK_MODES.find((item) => item.id === mode)?.label ?? mode });
  }

  // A fully chosen group shows as one tag ("Engineering"), not one per family.
  const covered = new Set();
  for (const group of meta?.roleGroups ?? []) {
    const families = meta.roles.filter((role) => role.group === group.id);
    if (families.length > 1 && families.every((family) => filters.roles.includes(family.id))) {
      list.push({ key: `group:${group.id}`, label: group.name });
      for (const family of families) covered.add(family.id);
    }
  }
  for (const role of filters.roles) {
    if (!covered.has(role)) list.push({ key: `role:${role}`, label: rolesById.get(role)?.name ?? role });
  }
  for (const city of filters.cities) {
    list.push({ key: `city:${city}`, label: city === "remote" ? "Remote" : (citiesById.get(city)?.name ?? city) });
  }
  if (filters.savedOnly) list.push({ key: "saved", label: "Saved jobs" });
  if (filters.q) list.push({ key: "q", label: `“${filters.q}”` });

  return list;
}
