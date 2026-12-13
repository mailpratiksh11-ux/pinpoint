import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { addBasemap } from "../../basemap.js";
import { freshness } from "../../format.js";
import { mapLink } from "../../links.js";
import { pinPosition } from "../../pins.js";

/** The small, non-interactive map in the hero: one dot per company. */
export default function HeroMap({ city }) {
  const ref = useRef(null);

  useEffect(() => {
    const node = ref.current;
    if (!city?.lat || !node) return;

    const map = L.map(node, {
      zoomControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      touchZoom: false,
      attributionControl: false,
    }).setView([city.lat, city.lng], 12);

    // Credit in the top corner, clear of the caption along the bottom.
    L.control.attribution({ position: "topright", prefix: false }).addTo(map);
    const stop = addBasemap(map, { labels: false });

    // Newest first, so the freshest pins land first and sit on top.
    const pins = [...city.pins].sort((a, b) => (b.newest ?? "").localeCompare(a.newest ?? ""));
    pins.forEach((pin, index) => {
      const fresh = freshness(Date.parse(pin.newest));
      const size = Math.round(5 + Math.min(7, Math.log2(pin.jobs + 1) * 1.6));
      const icon = L.divIcon({
        className: "",
        html: `<span class="hero-pin f${fresh}" style="width:${size}px;height:${size}px;--delay:${Math.min(index * 18, 1400)}ms"></span>`,
        iconSize: [size, size],
      });
      L.marker(pinPosition(pin.company, city, pin.office), {
        icon,
        title: `${pin.name}, ${pin.jobs} ${pin.jobs === 1 ? "role" : "roles"}`,
        zIndexOffset: (pins.length - index) * 10,
        // The dots are shortcuts for the mouse; the caption link is the keyboard route in.
        keyboard: false,
      })
        .on("click", () => location.assign(mapLink({ city: city.id, q: pin.name })))
        .addTo(map);
    });

    return () => {
      stop();
      map.remove();
    };
  }, [city]);

  const onClick = (event) => {
    if (city?.id && !event.target.closest(".hero-pin")) location.assign(mapLink({ city: city.id }));
  };

  return (
    <div
      id="hero-map"
      ref={ref}
      aria-label={city ? `Map of companies hiring in ${city.name}` : "Map of companies hiring"}
      onClick={onClick}
    />
  );
}
