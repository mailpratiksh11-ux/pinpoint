export default function MapPane({ mapRef }) {
  return (
    <main className="map-pane">
      <div id="map" ref={mapRef} aria-label="Map of companies hiring" />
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
