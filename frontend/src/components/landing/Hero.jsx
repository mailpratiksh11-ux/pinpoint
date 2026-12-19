import { count } from "../../format.js";
import { MAP_PATH, mapLink } from "../../links.js";

function Stat({ value, label }) {
  return (
    <div className="stat">
      <strong>{value == null ? "—" : count(value)}</strong>
      <span>{label}</span>
    </div>
  );
}

export default function Hero({ summary, failed }) {
  const cities = summary?.topCities ?? [];

  const onSubmit = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = {};
    const q = String(data.get("q") ?? "").trim();
    if (q) params.q = q;
    if (data.get("city")) params.city = data.get("city");
    location.assign(Object.keys(params).length ? mapLink(params) : MAP_PATH);
  };

  return (
    <section className="hero wrap">
      <p className="eyebrow">
        <span className="live-dot" aria-hidden="true" />
        Live job map, updated hourly
      </p>

      <h1>
        Jobs near you,
        <br />
        <em className="hero-em">pinned</em> to the map.
      </h1>

      <div className="hero-row">
        <div className="hero-intro">
          <p className="lede">
            See who's hiring near you, how fresh each opening is and the experience it asks for. Every job links to the
            company's own page.
          </p>

          <p className="try">
            <span>Try</span>
            <a href="map/?range=24h">Posted in the last 24 hours</a>
            <a href="map/?exp=0-1&range=any">Freshers and interns</a>
            <a href="map/?mode=remote">Remote</a>
            <a href="map/?city=bengaluru&mode=hybrid">Hybrid in Bengaluru</a>
          </p>
        </div>

        <form className="search" id="search" role="search" action="map/" onSubmit={onSubmit}>
          <label className="field grow">
            <span className="visually-hidden">Job title or company</span>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4" />
            </svg>
            <input name="q" type="search" placeholder="Job title or company" autoComplete="off" />
          </label>
          <label className="field city-field">
            <span className="visually-hidden">City</span>
            <select name="city" id="city">
              <option value="">All cities</option>
              {cities.map((city) => (
                <option key={city.id} value={city.id}>
                  {`${city.name} (${count(city.jobs)})`}
                </option>
              ))}
            </select>
          </label>
          <button className="cta" type="submit">
            Find jobs
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.5 8h10M8.5 4l4 4-4 4" />
            </svg>
          </button>
        </form>
      </div>

      <div className="stats" id="live" aria-live="polite">
        {failed ? (
          "Live numbers couldn't load right now. The map still has every job."
        ) : (
          <>
            <Stat value={summary?.jobs} label="open roles" />
            <Stat value={summary?.companies} label="companies" />
            <Stat value={summary?.india?.jobs} label="roles in India" />
            <Stat value={summary?.recent?.week} label="posted this week" />
          </>
        )}
      </div>
    </section>
  );
}
