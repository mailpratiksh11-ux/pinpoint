import OptionButton from "./OptionButton.jsx";

/** A searchable checklist, so several cities can be shown at once. */
export default function CityFacet({ meta, cities, query, onQuery, onToggle }) {
  if (!meta) return null;

  const q = query.trim().toLowerCase();
  const sorted = [...meta.cities]
    .filter((city) => !q || city.name.toLowerCase().includes(q) || city.country.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        (b.country === "India") - (a.country === "India") ||
        b.jobs - a.jobs ||
        a.name.localeCompare(b.name),
    );

  const options = [];
  if (!q || "remote".includes(q)) {
    options.push({ id: "remote", label: "Remote", count: meta.remote });
  }
  for (const city of sorted) {
    options.push({ id: city.id, label: city.name, count: city.jobs });
  }

  return (
    <>
      <input
        className="city-search"
        id="city-search"
        type="search"
        placeholder="Search cities"
        autoComplete="off"
        aria-labelledby="city-label"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
      />
      <div className="options city-options" id="cities" role="group" aria-labelledby="city-label">
        {options.length ? (
          options.map((option) => (
            <OptionButton
              key={option.id}
              id={option.id}
              label={option.label}
              value={option.count}
              selected={cities.includes(option.id)}
              multi
              onClick={() => onToggle(option.id)}
            />
          ))
        ) : (
          <p className="hint">No city matches “{query.trim()}”.</p>
        )}
      </div>
    </>
  );
}
