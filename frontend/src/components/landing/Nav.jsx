import Brand from "../Brand.jsx";
import ThemeToggle from "../ThemeToggle.jsx";

export default function Nav() {
  return (
    <header className="nav">
      <div className="wrap nav-inner">
        <Brand />
        <nav className="nav-links" aria-label="Sections">
          <a href="map/">Map</a>
          <a href="#cities">Cities</a>
          <a href="#companies">Companies</a>
          <a href="#sources">Sources</a>
        </nav>
        <div className="nav-actions">
          <ThemeToggle />
          <a className="nav-cta" href="map/">
            Open the map
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.5 8h10M8.5 4l4 4-4 4" />
            </svg>
          </a>
        </div>
      </div>
    </header>
  );
}
