import L from "leaflet";
import { currentTheme } from "./theme.js";

// Esri's grey basemaps, light and dark, which need no key. Each has a base
// layer and a labels layer drawn on top.
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas";
const ATTRIBUTION = "Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors &middot; Boundary: DataMeet";
const SET = {
  light: ["World_Light_Gray_Base", "World_Light_Gray_Reference"],
  dark: ["World_Dark_Gray_Base", "World_Dark_Gray_Reference"],
};

/**
 * Add the basemap matching the current theme and swap it when the theme
 * changes. `labels` false skips the place-name layer (used on the small hero
 * map). Returns a stop() that removes the theme listener.
 */
export function addBasemap(map, { labels = true } = {}) {
  const layers = {};
  const build = (theme) => {
    const [base, reference] = SET[theme];
    const group = [L.tileLayer(`${ESRI}/${base}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, attribution: ATTRIBUTION })];
    if (labels) group.push(L.tileLayer(`${ESRI}/${reference}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16 }));
    return group;
  };
  const show = (theme) => {
    for (const [name, group] of Object.entries(layers)) {
      if (name === theme) group.forEach((l) => l.addTo(map));
      else group.forEach((l) => map.removeLayer(l));
    }
  };
  layers[currentTheme()] = build(currentTheme());
  show(currentTheme());

  const onChange = (e) => {
    layers[e.detail] ??= build(e.detail);
    show(e.detail);
  };
  window.addEventListener("themechange", onChange);
  return () => window.removeEventListener("themechange", onChange);
}
