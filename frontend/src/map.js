import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { ago, escapeHtml, experienceLabel, freshness, postedMs, safeUrl } from "./format.js";
import { normalizeOffice, pinPosition } from "./pins.js";
import { addBasemap } from "./basemap.js";
import { NO_JOBS_AREA } from "./blankArea.js";
import { INDIA_BOUNDS, INDIA_POLYGONS } from "./indiaShape.js";

// leaflet.markercluster extends the global L, so it loads after L is set.
window.L = L;
await import("leaflet.markercluster");

export const POPUP_LIMIT = 25;

function pinIcon(count, fresh, exact) {
  const size = Math.round(20 + Math.min(18, Math.log2(count + 1) * 4.5));
  return L.divIcon({
    className: "",
    html: `<div class="pin f${fresh}${exact ? "" : " approx"}" style="width:${size}px;height:${size}px">${count > 1 ? count : ""}</div>`,
    iconSize: [size, size],
  });
}

function placeNote(office, city) {
  if (!office) return `${escapeHtml(city.name)}. The pin marks the city area; the exact office isn't known.`;
  if (office.source === "manual") return `${escapeHtml(city.name)} office.`;
  return `${escapeHtml(city.name)} office${office.label ? `, ${escapeHtml(office.label)}` : ""}, from OpenStreetMap.`;
}

function popupHtml(company, office, city, total, jobs) {
  const rows = (jobs ?? []).map((j) => {
    const exp = experienceLabel(j);
    return `<li>
      <a href="${escapeHtml(safeUrl(j.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(j.title)}</a>
      <span>${exp ? `${escapeHtml(exp.text)}, ` : ""}${ago(postedMs(j))}</span>
    </li>`;
  });
  return `<div class="popup">
    <h3>${escapeHtml(company)}</h3>
    <p class="where">${total} matching ${total === 1 ? "role" : "roles"}. ${placeNote(office, city)}</p>
    ${jobs ? `<ul>${rows.join("")}</ul>` : `<p class="where">Loading roles…</p>`}
    ${total > POPUP_LIMIT && jobs ? `<button type="button" class="link" data-company="${escapeHtml(company)}">See all ${total} in the list</button>` : ""}
  </div>`;
}

/**
 * The job map. `loadPin(companyId, cityId)` fetches the roles behind one pin
 * when its popup opens: { total, jobs }.
 */
export function createMap(element, { onCompany, loadPin }) {
  const map = L.map(element, { zoomControl: true, worldCopyJump: true, zoomSnap: 0.25 }).setView([22.5, 79], 5);

  // Place names come from our own data (cities with jobs) instead of the
  // basemap's label tiles, so neighbouring countries and their cities are not
  // named on the map.
  const stopBasemap = addBasemap(map, { labels: false });

  // Esri's base tiles still bake in country labels and disputed dotted
  // borders. Cover the part of Pakistan outside India's boundary with the land
  // colour, then draw India's proper outline (Survey of India via DataMeet)
  // over the basemap so the country looks right.
  const noJobs = L.layerGroup().addTo(map);
  for (const ring of NO_JOBS_AREA) {
    L.polygon(ring, { className: "map-blank", interactive: false, keyboard: false, stroke: false, fillOpacity: 1 }).addTo(noJobs);
  }

  const india = L.layerGroup().addTo(map);
  const indiaLayers = INDIA_POLYGONS.map((ring) =>
    L.polygon(ring, {
      className: "map-india",
      interactive: false,
      keyboard: false,
      weight: 1.1,
      opacity: 1,
      fillOpacity: 1,
    }).addTo(india),
  );
  // Fill over the basemap's dotted borders and state labels at country zoom;
  // when zoomed into a region keep only the outline so streets and places show.
  const updateIndia = () => {
    const fill = map.getZoom() < 8 ? 1 : 0;
    for (const layer of indiaLayers) layer.setStyle({ fillOpacity: fill });
  };
  updateIndia();

  // The area with no jobs gets a dry note where the labels used to be. Keep it
  // well inside Pakistan (not on the border) so it never sits over India.
  L.marker([32.0, 71.0], {
    icon: L.divIcon({ className: "map-nowhere", html: "<span>Who wants a job here?<br>Nobody.</span>", iconSize: [0, 0] }),
    interactive: false,
    keyboard: false,
  }).addTo(map);

  const places = L.layerGroup().addTo(map);
  let placeMarkers = [];
  let placesFor = null;
  const minZoomFor = (jobs) => (jobs >= 1500 ? 4 : jobs >= 400 ? 5 : jobs >= 120 ? 6 : jobs >= 30 ? 7 : 8);
  const updatePlaces = () => {
    const zoom = map.getZoom();
    for (const marker of placeMarkers) {
      const el = marker.getElement();
      if (el) el.style.display = zoom >= marker.minZoom && zoom <= (marker.maxZoom ?? 99) ? "" : "none";
    }
  };
  function syncPlaces(citiesById) {
    if (placesFor === citiesById) return;
    placesFor = citiesById;
    places.clearLayers();
    placeMarkers = [];
    const country = L.marker([23.6, 79.2], {
      icon: L.divIcon({ className: "map-place map-country", html: "<span>India</span>", iconSize: [0, 0] }),
      interactive: false,
      keyboard: false,
    });
    country.minZoom = 0;
    country.maxZoom = 7.99;
    country.addTo(places);
    placeMarkers.push(country);
    for (const city of citiesById.values()) {
      if (!Number.isFinite(city.lat) || !Number.isFinite(city.lng)) continue;
      const marker = L.marker([city.lat, city.lng], {
        icon: L.divIcon({ className: "map-place", html: `<span>${escapeHtml(city.name)}</span>`, iconSize: [0, 0] }),
        interactive: false,
        keyboard: false,
      });
      marker.minZoom = minZoomFor(city.jobs ?? 0);
      marker.addTo(places);
      placeMarkers.push(marker);
    }
    updatePlaces();
  }
  map.on("zoomend", updatePlaces);
  map.on("zoomend", updateIndia);

  const cluster = L.markerClusterGroup({
    showCoverageOnHover: false,
    // Group tightly when zoomed right in; at city zoom merge overlapping
    // clusters so the centre does not become a pile of touching bubbles.
    maxClusterRadius: (zoom) => (zoom >= 13 ? 16 : zoom >= 11 ? 54 : 48),
    iconCreateFunction(group) {
      const children = group.getAllChildMarkers();
      const roles = children.reduce((n, m) => n + m.jobCount, 0);
      const today = children.some((m) => m.fresh === 0);
      const size = Math.round(28 + Math.min(22, Math.log2(roles + 1) * 2.8));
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

  const onElementClick = (e) => {
    const button = e.target.closest("[data-company]");
    if (!button) return;
    map.closePopup();
    onCompany(button.dataset.company);
  };
  element.addEventListener("click", onElementClick);

  /**
   * Draw the pins from a search answer: [{ company, city, count, newest }],
   * with `companies` for names and offices and `citiesById` for positions.
   */
  function render(pins, companies, citiesById) {
    syncPlaces(citiesById);
    markers.clear();
    const layer = [];
    for (const pin of pins ?? []) {
      const city = citiesById.get(pin.city);
      if (!city) continue;
      const company = companies[pin.company]?.name ?? pin.company;
      const office = normalizeOffice(companies[pin.company]?.offices?.[pin.city]);
      const fresh = freshness(pin.newest);
      const marker = L.marker(pinPosition(pin.company, city, office), {
        icon: pinIcon(pin.count, fresh, Boolean(office)),
        title: `${company}, ${pin.count} roles`,
        riseOnHover: true,
      });
      marker.jobCount = pin.count;
      marker.fresh = fresh;
      // The popup shows at once with the count, then fills in its roles.
      marker.bindPopup(popupHtml(company, office, city, pin.count, null), { maxWidth: 380 });
      marker.on("popupopen", async () => {
        try {
          const { total, jobs } = await loadPin(pin.company, pin.city);
          marker.setPopupContent(popupHtml(company, office, city, total, jobs));
        } catch {
          marker.setPopupContent(popupHtml(company, office, city, pin.count, []));
        }
      });
      markers.set(`${pin.company}|${pin.city}`, marker);
      layer.push(marker);
    }
    cluster.clearLayers();
    cluster.addLayers(layer);
  }

  const markerFor = (job, cityIds = []) => {
    const chosen = [...cityIds].find((id) => job.cities.includes(id)) ?? job.cities[0];
    return markers.get(`${job.company}|${chosen}`);
  };

  /** Zoom to a job's pin and open it. */
  function locate(job, cityIds) {
    const marker = markerFor(job, cityIds);
    if (marker) cluster.zoomToShowLayer(marker, () => marker.openPopup());
  }

  /** Mark the pin (or the group holding it) for the job under the pointer. */
  let hot = null;
  function highlight(job, cityIds) {
    hot?.classList.remove("is-hot");
    hot = null;
    if (!job) return;
    const marker = markerFor(job, cityIds);
    const shown = marker && cluster.getVisibleParent(marker);
    hot = shown?.getElement()?.firstElementChild ?? null;
    hot?.classList.add("is-hot");
  }

  /** Frame the whole country when no city is chosen. */
  function fitIndia() {
    map.invalidateSize();
    const size = map.getSize();
    if (!size.x || !size.y) return;
    map.fitBounds(L.latLngBounds(INDIA_BOUNDS), { padding: [10, 10], animate: false });
  }

  /** Frame the chosen cities: one city zooms in, several fit together. */
  function fitCities(cities) {
    const list = cities.filter(Boolean);
    if (!list.length) {
      fitIndia();
      return;
    }
    // The pane may have been hidden or resized since the map was created.
    map.invalidateSize();
    if (list.length === 1) map.flyTo([list[0].lat, list[0].lng], 11, { duration: 0.8 });
    else map.flyToBounds(L.latLngBounds(list.map((c) => [c.lat, c.lng])), { padding: [48, 48], maxZoom: 10, duration: 0.8 });
  }

  fitIndia();

  return {
    render,
    locate,
    highlight,
    fitCities,
    fitIndia,
    resize: () => map.invalidateSize(),
    destroy: () => {
      element.removeEventListener("click", onElementClick);
      stopBasemap();
      map.remove();
    },
  };
}
