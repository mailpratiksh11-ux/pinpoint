import { count } from "../../format.js";
import { mapLink } from "../../links.js";
import HeroMap from "./HeroMap.jsx";

export default function MapSection({ summary, hidden }) {
  const hero = summary?.heroCity;
  const roles = hero?.pins?.reduce((total, pin) => total + pin.jobs, 0) ?? 0;

  return (
    <section className="map-band wrap" aria-label="Live map">
      <figure className="hero-map" hidden={hidden}>
        <HeroMap city={hero} />
        <figcaption>
          <span id="hero-caption">
            {hero ? (
              <>
                <a href={mapLink({ city: hero.id })}>{hero.name}</a>
                {` · ${count(roles)} roles at ${count(hero.pins.length)} companies`}
              </>
            ) : (
              "Bengaluru"
            )}
          </span>
          <span className="key">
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
          </span>
        </figcaption>
      </figure>
      <div className="map-foot">
        <span>Each pin is a company. Colour shows how recently it posted.</span>
        <a href="map/">
          Open the full map <span aria-hidden="true">→</span>
        </a>
      </div>
    </section>
  );
}
