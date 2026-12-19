import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { addBasemap } from "../../basemap.js";
import { freshness } from "../../format.js";
import { mapLink } from "../../links.js";
import { pinPosition } from "../../pins.js";
import { useTheme } from "../../hooks/useTheme.js";

/** The small, non-interactive map in the hero: one dot per company. */
export default function HeroMap({ city }) {
  const ref = useRef(null);
  const hitPin = useRef(false);
  const { theme } = useTheme();

  useEffect(() => {
    const node = ref.current;
    if (!city?.lat || !node) return;

    const styles = getComputedStyle(document.documentElement);
    const colors = [0, 1, 2, 3].map((step) => styles.getPropertyValue(`--fresh-${step}`).trim());
    const opacities = [0.85, 0.7, 0.55, 0.45];

    const map = L.map(node, {
      zoomControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      touchZoom: false,
      attributionControl: false,
      preferCanvas: true,
    }).setView([city.lat, city.lng], 12);

    // Credit in the top corner, clear of the caption along the bottom.
    L.control.attribution({ position: "topright", prefix: false }).addTo(map);
    const stop = addBasemap(map, { labels: false });

    // Newest first, so the freshest dots sit on top. Drawn on one canvas:
    // a city can hold well over a thousand companies and stay smooth.
    const pins = [...city.pins].sort((a, b) => (b.newest ?? "").localeCompare(a.newest ?? ""));
    pins.forEach((pin) => {
      const fresh = freshness(Date.parse(pin.newest));
      const radius = 1.6 + Math.min(3, Math.log2(pin.jobs + 1) * 0.7);
      L.circleMarker(pinPosition(pin.company, city, pin.office), {
        radius,
        fillColor: colors[fresh],
        fillOpacity: opacities[fresh],
        stroke: false,
        interactive: true,
      })
        .on("click", () => {
          hitPin.current = true;
          location.assign(mapLink({ city: city.id, q: pin.name }));
        })
        .addTo(map);
    });

    return () => {
      stop();
      map.remove();
    };
  }, [city, theme]);

  const onClick = (event) => {
    // Canvas dots are not DOM nodes, so the marker handler leaves this flag.
    if (hitPin.current) {
      hitPin.current = false;
      return;
    }
    if (event.target.closest(".leaflet-control")) return;
    if (city?.id) location.assign(mapLink({ city: city.id }));
  };

  return (
    <div
      id="hero-map"
      ref={ref}
      role="group"
      aria-label={city ? `Map of companies hiring in ${city.name}` : "Map of companies hiring"}
      onClick={onClick}
    />
  );
}
