const RANGES = ["Today", "24h", "7 days", "Month", "Any"];
const EXPERIENCE = ["Fresher, 0–1 years", "1–3 years", "3–5 years", "5–8 years", "8+ years"];
const ROLES = ["Backend", "Data science", "Product", "Design", "Sales", "+40 more"];
const MODES = ["On-site", "Hybrid", "Remote"];

export default function Facets() {
  return (
    <section className="band band-dark" id="filters">
      <div className="wrap section-grid">
        <div className="section-head">
          <p className="eyebrow">02 / Filters</p>
          <h2>Filter by what matters</h2>
          <p className="section-lede">
            Every filter shows how many jobs it leaves, so you never land on an empty page.
          </p>
        </div>

        <div className="facet-list">
          <a className="facet" href="map/?range=7d">
            <span className="facet-label">Posted</span>
            <span className="seg">
              {RANGES.map((label) => (
                <b key={label} className={label === "7 days" ? "on" : undefined}>
                  {label}
                </b>
              ))}
            </span>
            <p>Dates come from the job board, so "today" means new today.</p>
          </a>

          <a className="facet" href="map/?exp=1-3,3-5">
            <span className="facet-label">Experience</span>
            <span className="rows">
              {EXPERIENCE.map((label) => (
                <b key={label} className={label === "1–3 years" || label === "3–5 years" ? "on" : undefined}>
                  {label}
                </b>
              ))}
            </span>
            <p>Read from the description; guesses from the title are marked.</p>
          </a>

          <a className="facet" href="map/?role=engineering">
            <span className="facet-label">Role</span>
            <span className="chips">
              {ROLES.map((label) => (
                <b key={label} className={label === "Backend" ? "on" : undefined}>
                  {label}
                </b>
              ))}
            </span>
            <p>About 45 role families in 10 groups, from DevOps to deal desk.</p>
          </a>

          <a className="facet" href="map/?mode=hybrid">
            <span className="facet-label">Work mode</span>
            <span className="seg">
              {MODES.map((label) => (
                <b key={label} className={label === "Hybrid" ? "on" : undefined}>
                  {label}
                </b>
              ))}
            </span>
            <p>From the job board where it says, otherwise from the posting's own words.</p>
          </a>
        </div>
      </div>
    </section>
  );
}
