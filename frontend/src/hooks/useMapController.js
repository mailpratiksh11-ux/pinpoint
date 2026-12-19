import { useEffect, useRef } from "react";
import { createMap } from "../map.js";

/**
 * Owns the Leaflet instance. The map is created once and never re-created by
 * React renders; callbacks are read through refs so they always see the latest
 * filters without rebuilding the map.
 */
export function useMapController({ onCompany, loadPin }) {
  const containerRef = useRef(null);
  const controller = useRef(null);
  const onCompanyRef = useRef(onCompany);
  const loadPinRef = useRef(loadPin);

  onCompanyRef.current = onCompany;
  loadPinRef.current = loadPin;

  useEffect(() => {
    if (!containerRef.current || controller.current) return;
    controller.current = createMap(containerRef.current, {
      onCompany: (name) => onCompanyRef.current?.(name),
      loadPin: (company, city) => loadPinRef.current?.(company, city),
    });
    return () => {
      controller.current?.destroy();
      controller.current = null;
    };
  }, []);

  return { containerRef, controller };
}
