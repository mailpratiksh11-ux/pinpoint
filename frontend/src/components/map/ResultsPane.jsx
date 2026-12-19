import AdSlot from "../AdSlot.jsx";
import { adsEnabled } from "../../ads.js";
import { PAGE_SIZE } from "../../filters.js";
import JobCard from "./JobCard.jsx";

function EmptyMark() {
  return (
    <span className="empty-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="6" />
        <path d="M12 2.6v2.4M12 19v2.4M2.6 12h2.4M19 12h2.4" />
        <circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

function Skeleton() {
  return (
    <li className="job skeleton" aria-hidden="true">
      <span className="avatar" />
      <div className="job-main">
        <span className="bar" />
        <span className="bar short" />
      </div>
    </li>
  );
}

/**
 * The job list, its heading and active-filter tags, and the "Show more"
 * button. Ads sit after the 10th and 30th job of the first page only.
 */
export default function ResultsPane({
  filters,
  total,
  jobs,
  status,
  error,
  tags,
  companies,
  citiesById,
  rolesById,
  savedIds,
  onClearTag,
  onClearAll,
  onRetry,
  onLocate,
  onSave,
  onHover,
  onLoadMore,
  onOpenFilters,
  onSort,
  filtersOpen = false,
}) {
  const rangeInfo = {
    today: "posted today",
    "24h": "posted in the last 24 hours",
    "7d": "posted in the last 7 days",
    "30d": "posted in the last month",
    any: "",
  }[filters.range];

  const place =
    filters.cities.length === 1
      ? filters.cities[0] === "remote"
        ? "Remote"
        : citiesById.get(filters.cities[0])?.name
      : filters.cities.length > 1
        ? `${filters.cities.length} cities`
        : null;
  const loadingFirst = status === "loading" && total === 0 && jobs.length === 0;
  const heading = `${Number(total).toLocaleString()} ${total === 1 ? "job" : "jobs"}${place ? ` in ${place}` : ""}`;

  const showSkeleton = status === "loading" && !jobs.length;
  const statusText =
    status === "loading"
      ? "Loading jobs…"
      : status === "error"
        ? (error?.message ?? "Jobs could not be loaded.")
        : status === "updating"
          ? "Updating jobs…"
          : total === 0
            ? "No jobs found"
            : `${total.toLocaleString()} jobs found`;

  const rows = [];
  jobs.forEach((job, index) => {
    // Labelled ads after the 10th and 30th job, when AdSense is set up.
    if (adsEnabled && (index === 10 || index === 30)) {
      rows.push(<AdSlot as="li" className="job-ad" name="list" key={`ad-${index}`} />);
    }
    rows.push(
      <JobCard
        key={job.id}
        job={job}
        companyName={companies[job.company]?.name}
        citiesById={citiesById}
        rolesById={rolesById}
        saved={savedIds.includes(job.id)}
        onLocate={onLocate}
        onSave={onSave}
        onHover={onHover}
      />,
    );
  });

  const query = filters.q.trim();
  const noSaved = filters.savedOnly && savedIds.length === 0;
  const emptyHint = noSaved
    ? "You haven't saved any jobs yet. Use the bookmark on a job to save it."
    : query
      ? `No jobs match “${query}”. Try a shorter search or fewer filters.`
      : "No jobs match these filters. Try a longer date range, another experience level or fewer roles.";

  return (
    <section className={`results${status === "updating" ? " is-updating" : ""}`} aria-labelledby="results-title">
      <p className="visually-hidden" role="status">
        {statusText}
      </p>
      <div className="results-head">
        <h1 id="results-title" tabIndex={-1}>
          <span className="results-count">{loadingFirst ? "Jobs" : heading}</span>
          {!loadingFirst && rangeInfo && <span className="results-when">{rangeInfo}</span>}
        </h1>
        <div className="results-tools">
          <button
            className="button ghost open-filters"
            id="open-filters"
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="filters"
            onClick={onOpenFilters}
          >
            Filters {tags.length > 0 && <span className="badge">{tags.length}</span>}
          </button>
          <label className="sort">
            <span className="visually-hidden">Sort jobs</span>
            <select id="sort" value={filters.sort} onChange={(event) => onSort(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="experience">Least experience first</option>
              <option value="company">Company A to Z</option>
            </select>
          </label>
        </div>
      </div>

      {tags.length > 0 && (
        <div className="active" aria-label="Active filters">
          {tags.map((tag) => (
            <button
              key={tag.key}
              type="button"
              className="tag"
              aria-label={`Remove filter ${tag.label}`}
              onClick={() => onClearTag(tag.key)}
            >
              {tag.label}
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="m6 6 8 8M14 6l-8 8" />
              </svg>
            </button>
          ))}
        </div>
      )}

      <ol className="jobs">
        {showSkeleton && Array.from({ length: 6 }, (_, index) => <Skeleton key={index} />)}

        {status === "error" && (
          <li className="empty">
            <EmptyMark />
            <p>{error?.message ?? "Jobs could not be loaded."}</p>
            <button type="button" className="button ghost" onClick={onRetry}>
              Try again
            </button>
          </li>
        )}

        {status !== "error" && !showSkeleton && jobs.length === 0 && (
          <li className="empty">
            <EmptyMark />
            <p>{emptyHint}</p>
            {noSaved ? (
              <button type="button" className="button ghost" onClick={onClearAll}>
                Show all jobs
              </button>
            ) : query ? (
              <button type="button" className="button ghost" onClick={() => onClearTag("q")}>
                Clear search
              </button>
            ) : tags.length > 0 ? (
              <button type="button" className="button ghost" onClick={onClearAll}>
                Clear all filters
              </button>
            ) : null}
          </li>
        )}

        {status !== "error" && rows}
      </ol>

      {total > jobs.length && (
        <button className="button more" id="more" type="button" onClick={onLoadMore}>
          Show {Math.min(PAGE_SIZE, total - jobs.length).toLocaleString()} more jobs
        </button>
      )}
    </section>
  );
}
