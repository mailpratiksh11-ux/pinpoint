import { count } from "../../format.js";
import { mapLink } from "../../links.js";

export default function Cities({ summary }) {
  const cities = summary?.topCities ?? [];
  const max = Math.max(...cities.map((city) => city.jobs), 1);

  return (
    <section className="band" id="cities">
      <div className="wrap section-grid">
        <div className="section-head">
          <p className="eyebrow">01 / Cities</p>
          <h2>Where the jobs are</h2>
          <p className="section-lede">Open roles by city, and how many were posted in the last seven days.</p>
          <a className="text-link" href="jobs/">
            Browse jobs by city and role <span aria-hidden="true">→</span>
          </a>
        </div>
        <ol className="city-list">
          {cities.map((city, index) => (
            <li key={city.id}>
              <a className="city-row" href={mapLink({ city: city.id })}>
                <span className="city-rank">{String(index + 1).padStart(2, "0")}</span>
                <span className="city-name">{city.name}</span>
                <span className="city-bar" aria-hidden="true">
                  <span style={{ width: `${Math.max(2, (city.jobs / max) * 100)}%` }} />
                </span>
                <span className="city-count">
                  <strong>{count(city.jobs)}</strong>
                  <span>{count(city.week)} this week</span>
                </span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
