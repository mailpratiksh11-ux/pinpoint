export default function MapPane({ mapRef, onOpenFilters, filterCount = 0 }) {
  return (
    <main className="map-pane">
      <div id="map" ref={mapRef} aria-label="Map of companies hiring" />
      <button className="button map-filters" type="button" onClick={onOpenFilters}>
        Filters {filterCount > 0 && <span className="badge">{filterCount}</span>}
      </button>
      <div className="legend" aria-hidden="true">
        <span className="legend-title">Newest role</span>
        <span>
          <i className="dot f0" />
          Today
        </span>
        <span>
          <i className="dot f1" />
          This week
        </span>
        <span>
          <i className="dot f2" />
          This month
        </span>
        <span>
          <i className="dot f3" />
          Older
        </span>
        <span className="legend-break">
          <i className="ring" />
          Office
        </span>
        <span>
          <i className="ring approx" />
          City area
        </span>
      </div>
    </main>
  );
}
