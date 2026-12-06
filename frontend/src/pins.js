import { hash } from "./format.js";

/** A company's office in a city: { lat, lng, label, source } or null. Older data used [lat, lng]. */
export function normalizeOffice(office) {
  if (Array.isArray(office)) return { lat: office[0], lng: office[1], label: null, source: "manual" };
  return office && Number.isFinite(office.lat) ? office : null;
}

/**
 * Where a company's pin goes in a city. A known office wins; otherwise the
 * pin sits a fixed distance from the city centre per company, so it stays put
 * while filters change. Shared by the job map and the landing page's map.
 */
export function pinPosition(companyId, city, office) {
  const known = normalizeOffice(office);
  if (known) return [known.lat, known.lng];
  const angle = hash(companyId) * Math.PI * 2;
  const radius = 0.012 + Math.sqrt(hash(companyId + city.id)) * 0.045;
  return [
    city.lat + Math.sin(angle) * radius,
    city.lng + (Math.cos(angle) * radius) / Math.cos((city.lat * Math.PI) / 180),
  ];
}
