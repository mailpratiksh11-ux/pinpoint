export default function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-main">
          <div>
            <a className="footer-brand" href="./" aria-label="Pinpoint home">
              Pinpoint<span aria-hidden="true">.</span>
            </a>
            <p className="footer-note">Jobs from company career pages and job boards.</p>
          </div>
          <nav className="footer-links" aria-label="Footer">
            <a href="map/">Open the map</a>
            <a href="jobs/">Jobs by city</a>
            <a href="companies/">Companies</a>
            <a href="#cities">Cities</a>
            <a href="#filters">Filters</a>
            <a href="#sources">Sources</a>
            <a href="privacy/">Privacy</a>
          </nav>
        </div>
        <div className="footer-base">
          <span>Pinpoint — jobs on a map</span>
          <span>No account. No résumé. Just the map.</span>
        </div>
      </div>
    </footer>
  );
}
