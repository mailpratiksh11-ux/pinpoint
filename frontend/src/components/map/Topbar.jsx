import { canRefresh } from "../../api.js";
import { ago, count } from "../../format.js";
import Brand from "../Brand.jsx";
import ThemeToggle from "../ThemeToggle.jsx";

export default function Topbar({ meta, query, onQuery, refreshLabel, refreshDisabled, onRefresh }) {
  const errors = meta?.errors ?? [];
  const title = errors.length
    ? `${errors.length} job boards could not be read:\n${errors.map((error) => `${error.company}: ${error.error}`).join("\n")}`
    : undefined;

  return (
    <header className="topbar">
      <Brand href="../" label="Pinpoint home" />

      <label className="search">
        <span className="visually-hidden">Search job titles or companies</span>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          id="search"
          type="search"
          placeholder="Search job titles or companies"
          autoComplete="off"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>

      <p className="stats" id="stats" title={title}>
        {meta ? (
          <>
            <strong>{count(meta.jobs)}</strong> roles at <strong>{count(meta.companies)}</strong> companies, updated{" "}
            {ago(Date.parse(meta.generatedAt))}
          </>
        ) : (
          "Loading jobs…"
        )}
      </p>

      <ThemeToggle />

      {canRefresh && (
        <button className="button ghost" id="refresh" type="button" onClick={onRefresh} disabled={refreshDisabled}>
          <svg className="refresh-icon" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M16 10a6 6 0 1 1-1.7-4.2" />
            <path d="M16 3.4v4.2h-4.2" />
          </svg>
          <span id="refresh-label" aria-live="polite">
            {refreshLabel}
          </span>
        </button>
      )}
    </header>
  );
}
