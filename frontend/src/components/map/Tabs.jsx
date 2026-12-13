export default function Tabs({ view, onChange }) {
  return (
    <nav className="tabs" aria-label="Show">
      <button type="button" data-view="list" aria-pressed={view === "list"} onClick={() => onChange("list")}>
        List
      </button>
      <button type="button" data-view="map" aria-pressed={view === "map"} onClick={() => onChange("map")}>
        Map
      </button>
    </nav>
  );
}
