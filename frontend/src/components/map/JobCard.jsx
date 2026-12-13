import { ago, companyHue, experienceLabel, freshness, initials, postedMs, safeUrl } from "../../format.js";

const WORK_MODE_LABELS = { onsite: "On-site", hybrid: "Hybrid", remote: "Remote" };

function jobLocation(job, citiesById) {
  const names = job.cities.map((id) => citiesById.get(id)?.name).filter(Boolean);
  if (job.remote) names.push("Remote");
  return names.length ? names.join(", ") : job.location || "Location not listed";
}

export default function JobCard({ job, companyName, citiesById, rolesById, saved, onLocate, onSave, onHover }) {
  const company = companyName ?? job.company;
  const ms = postedMs(job);
  const fresh = freshness(ms);
  const exp = experienceLabel(job);
  const place = jobLocation(job, citiesById);

  return (
    <li
      className="job"
      data-id={job.id}
      onMouseEnter={() => onHover?.(job)}
      onMouseLeave={() => onHover?.(null)}
    >
      <span className="avatar" style={{ "--hue": companyHue(job.company) }} aria-hidden="true">
        {initials(company)}
      </span>
      <div className="job-main">
        <a className="job-title" href={safeUrl(job.url)} target="_blank" rel="noopener noreferrer">
          {job.title}
        </a>
        <p className="job-company">
          {company} <span className="job-place">in {place}</span>
        </p>
        <div className="job-tags">
          {fresh === 0 && <span className="chip new">New today</span>}
          {exp && (
            <span className={`chip${exp.estimated ? " estimated" : ""}`} title={exp.title}>
              {exp.text}
              {exp.estimated ? " (est.)" : ""}
            </span>
          )}
          {job.workMode && <span className="chip mode">{WORK_MODE_LABELS[job.workMode] ?? job.workMode}</span>}
          <span className="chip quiet">{rolesById.get(job.role)?.name ?? "Other"}</span>
        </div>
      </div>
      <div className="job-side">
        <time dateTime={job.postedAt ?? ""}>
          <i className={`dot f${fresh}`} aria-hidden="true" />
          {ago(ms)}
        </time>
        <div className="job-actions">
          {job.cities.length > 0 && (
            <button
              type="button"
              className="icon-button"
              aria-label={`Show ${company} on the map`}
              title="Show on map"
              onClick={() => onLocate(job)}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 2.5c-3 0-5.3 2.3-5.3 5.2 0 3.8 5.3 9.8 5.3 9.8s5.3-6 5.3-9.8c0-2.9-2.3-5.2-5.3-5.2Z" />
                <circle cx="10" cy="7.8" r="1.9" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className="icon-button save"
            aria-pressed={saved}
            aria-label={saved ? "Remove from saved jobs" : "Save job"}
            title={saved ? "Saved" : "Save"}
            onClick={() => onSave(job.id)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5.5 3h9v14l-4.5-3.2L5.5 17Z" />
            </svg>
          </button>
        </div>
      </div>
    </li>
  );
}
