import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { ago, escapeHtml, experienceLabel, freshness, postedMs, safeUrl } from "./format.js";
import { normalizeOffice, pinPosition } from "./pins.js";

// leaflet.markercluster extends the global L, so it loads after L is set.
window.L = L;
await import("leaflet.markercluster");

const POPUP_LIMIT = 25;

/**
 * Where a company's pin goes in a city. An exact office from companies.json
 * wins; otherwise the pin sits a fixed distance from the city centre per
 * company, so it stays put while filters change.
 */
const officeFor = (data, companyId, cityId) => normalizeOffice(data.companies[companyId]?.offices?.[cityId]);

function pinIcon(count, fresh, exact) {
  const size = Math.round(20 + Math.min(18, Math.log2(count + 1) * 4.5));
  return L.divIcon({
    className: "",
    html: `<div class="pin f${fresh}${exact ? "" : " approx"}" style="width:${size}px;height:${size}px">${count > 1 ? count : ""}</div>`,
    iconSize: [size, size],
  });
}

function placeNote(data, companyId, city) {
  const office = officeFor(data, companyId, city.id);
  if (!office) return `${escapeHtml(city.name)}. The pin marks the city area; the exact office isn't known.`;
  if (office.source === "manual") return `${escapeHtml(city.name)} office.`;
  return `${escapeHtml(city.name)} office${office.label ? `, ${escapeHtml(office.label)}` : ""}, from OpenStreetMap.`;
}

function popupHtml(data, companyId, city, jobs) {
  const company = data.companies[companyId]?.name ?? companyId;
  const sorted = [...jobs].sort((a, b) => (postedMs(b) || 0) - (postedMs(a) || 0));
  const rows = sorted.slice(0, POPUP_LIMIT).map((j) => {
    const exp = experienceLabel(j);
    return `<li>
      <a href="${escapeHtml(safeUrl(j.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(j.title)}</a>
      <span>${exp ? `${escapeHtml(exp.text)}, ` : ""}${ago(postedMs(j))}</span>
    </li>`;
  });
  return `<div class="popup">
    <h3>${escapeHtml(company)}</h3>
    <p class="where">${jobs.length} matching ${jobs.length === 1 ? "role" : "roles"}. ${placeNote(data, companyId, city)}</p>
    <ul>${rows.join("")}</ul>
    ${sorted.length > POPUP_LIMIT ? `<button type="button" class="link" data-company="${escapeHtml(company)}">See all ${sorted.length} in the list</button>` : ""}
  </div>`;
}

export function createMap(element, { onCompany }) {
  const map = L.map(element, { zoomControl: true, worldCopyJump: true }).setView([20.6, 78.9], 5);

  // Esri's light grey basemap needs no key. Labels are a layer drawn on top.
  const esri = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas";
  L.tileLayer(`${esri}/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
    maxZoom: 16,
    attribution: "Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors",
  }).addTo(map);
  L.tileLayer(`${esri}/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16 }).addTo(map);

  const cluster = L.markerClusterGroup({
    showCoverageOnHover: false,
    // Group tightly when zoomed out; at city zoom each company gets its own pin.
    maxClusterRadius: (zoom) => (zoom >= 11 ? 18 : 48),
    iconCreateFunction(group) {
      const children = group.getAllChildMarkers();
      const roles = children.reduce((n, m) => n + m.jobCount, 0);
      const today = children.some((m) => m.fresh === 0);
      const size = Math.round(32 + Math.min(24, Math.log2(roles + 1) * 3));
      const label = roles >= 1000 ? `${(roles / 1000).toFixed(1)}k` : roles;
      return L.divIcon({
        className: "",
        html: `<div class="cluster${today ? " has-today" : ""}" style="width:${size}px;height:${size}px">${label}</div>`,
        iconSize: [size, size],
      });
    },
  });
  map.addLayer(cluster);

  const markers = new Map(); // "company|city" -> marker

  element.addEventListener("click", (e) => {
    const button = e.target.closest("[data-company]");
    if (!button) return;
    map.closePopup();
    onCompany(button.dataset.company);
  });

  function render(data, jobs, cityFilter) {
    const groups = new Map();
    for (const job of jobs) {
      for (const cityId of job.cities) {
        if (cityFilter !== "all" && cityFilter !== "remote" && cityId !== cityFilter) continue;
        const key = `${job.company}|${cityId}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(job);
      }
    }

    const citiesById = new Map(data.cities.map((c) => [c.id, c]));
    markers.clear();
    const layer = [];
    for (const [key, groupJobs] of groups) {
      const [companyId, cityId] = key.split("|");
      const city = citiesById.get(cityId);
      if (!city) continue;
      const fresh = freshness(Math.max(...groupJobs.map((j) => postedMs(j) || 0)));
      const marker = L.marker(pinPosition(companyId, city, data.companies[companyId]?.offices?.[cityId]), {
        icon: pinIcon(groupJobs.length, fresh, Boolean(officeFor(data, companyId, cityId))),
        title: `${data.companies[companyId]?.name ?? companyId}, ${groupJobs.length} roles`,
        riseOnHover: true,
      });
      marker.jobCount = groupJobs.length;
      marker.fresh = fresh;
      marker.bindPopup(() => popupHtml(data, companyId, city, groupJobs), { maxWidth: 380 });
      markers.set(key, marker);
      layer.push(marker);
    }
    cluster.clearLayers();
    cluster.addLayers(layer);
  }

  const markerFor = (job, cityFilter) =>
    markers.get(`${job.company}|${job.cities.includes(cityFilter) ? cityFilter : job.cities[0]}`);

  /** Zoom to a job's pin and open it. */
  function locate(job, cityFilter) {
    const marker = markerFor(job, cityFilter);
    if (marker) cluster.zoomToShowLayer(marker, () => marker.openPopup());
  }

  /** Mark the pin (or the group holding it) for the job under the pointer. */
  let hot = null;
  function highlight(job, cityFilter) {
    hot?.classList.remove("is-hot");
    hot = null;
    if (!job) return;
    const marker = markerFor(job, cityFilter);
    const shown = marker && cluster.getVisibleParent(marker);
    hot = shown?.getElement()?.firstElementChild ?? null;
    hot?.classList.add("is-hot");
  }

  function flyToCity(city) {
    if (city) map.flyTo([city.lat, city.lng], 11, { duration: 0.8 });
  }

  return { render, locate, highlight, flyToCity, setCity: (c) => c && map.setView([c.lat, c.lng], 11), resize: () => map.invalidateSize() };
}
