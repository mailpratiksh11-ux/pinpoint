import { EXPERIENCE, RANGES, WORK_MODES } from "../../filters.js";
import { count } from "../../format.js";
import CityFacet from "./CityFacet.jsx";
import Facet from "./Facet.jsx";
import OptionButton from "./OptionButton.jsx";
import RoleGroups from "./RoleGroups.jsx";

/** The filters column. Counts come from the latest answer and may be null at first. */
export default function FiltersPanel({
  meta,
  filters,
  counts,
  tags,
  cityQuery,
  onCityQuery,
  onToggleCity,
  onToggleRole,
  openGroups,
  setOpenGroups,
  onClearAll,
  onClose,
  drawer = false,
  savedCount,
  dispatch,
}) {
  return (
    <aside
      className="filters"
      id="filters"
      aria-labelledby="filters-title"
      tabIndex={-1}
      role={drawer ? "dialog" : undefined}
      aria-modal={drawer ? "true" : undefined}
    >
      <div className="filters-head">
        <h2 id="filters-title">Filters</h2>
        {tags.length > 0 && (
          <button className="link" id="clear" type="button" onClick={onClearAll}>
            Clear all
          </button>
        )}
        <button className="icon-button close-filters" id="close-filters" type="button" aria-label="Close filters" onClick={onClose}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      </div>

      <Facet id="range" title="Posted">
        {counts &&
          RANGES.map((range) => (
            <OptionButton
              key={range.id}
              id={range.id}
              label={range.label}
              value={counts.range[range.id] ?? 0}
              selected={filters.range === range.id}
              onClick={() => dispatch({ type: "patch", patch: { range: range.id } })}
            />
          ))}
      </Facet>

      <Facet
        id="experience"
        title="Experience"
        hint="Years come from the job description. Where it gives none, they are estimated from the title. Pick as many bands as you like."
      >
        {counts && (
          <>
            <OptionButton
              id="any"
              label="Any experience"
              value={counts.exp.any ?? 0}
              selected={filters.exp.length === 0}
              onClick={() => dispatch({ type: "patch", patch: { exp: [] } })}
            />
            {EXPERIENCE.filter((band) => band.id !== "any").map((band) => (
              <OptionButton
                key={band.id}
                id={band.id}
                label={band.label}
                value={counts.exp[band.id] ?? 0}
                selected={filters.exp.includes(band.id)}
                multi
                onClick={() => dispatch({ type: "toggle", key: "exp", value: band.id })}
              />
            ))}
          </>
        )}
      </Facet>

      <Facet id="modes" title="Work mode">
        {counts &&
          WORK_MODES.map((mode) => (
            <OptionButton
              key={mode.id}
              id={mode.id}
              label={mode.label}
              value={counts.modes[mode.id] ?? 0}
              selected={filters.modes.includes(mode.id)}
              multi
              onClick={() => dispatch({ type: "toggle", key: "modes", value: mode.id })}
            />
          ))}
      </Facet>

      <section className="facet">
        <h3 id="role-label">Role</h3>
        <div className="role-groups" id="roles" role="group" aria-labelledby="role-label">
          <RoleGroups
            meta={meta}
            roles={filters.roles}
            counts={counts?.roles}
            openGroups={openGroups}
            setOpenGroups={setOpenGroups}
            onChange={onToggleRole}
          />
        </div>
      </section>

      <section className="facet">
        <h3 id="city-label">City</h3>
        <CityFacet meta={meta} cities={filters.cities} query={cityQuery} onQuery={onCityQuery} onToggle={onToggleCity} />
      </section>

      <section className="facet">
        <label className="switch">
          <input
            id="saved-only"
            type="checkbox"
            checked={filters.savedOnly}
            onChange={(event) => dispatch({ type: "patch", patch: { savedOnly: event.target.checked } })}
          />
          <span>
            Saved jobs only <span className="count">{savedCount ? `(${count(savedCount)})` : ""}</span>
          </span>
        </label>
      </section>

      <button className="button primary show-results" id="show-results" type="button" onClick={onClose}>
        Show jobs
      </button>
      <p className="panel-foot">
        <a href="../privacy/">Privacy policy</a>
      </p>
    </aside>
  );
}
