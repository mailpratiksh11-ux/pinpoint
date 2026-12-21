import { companyHue, count, initials } from "../../format.js";
import { mapLink } from "../../links.js";

export default function Companies({ summary }) {
  const companies = summary?.topCompanies ?? [];
  const india = summary?.india?.companies;
  const lede = india
    ? `${count(india)} companies have open roles in Indian cities. These have the most right now.`
    : "The companies with the most open roles in Indian cities right now.";

  return (
    <section className="band" id="companies">
      <div className="wrap section-grid">
        <div className="section-head">
          <p className="eyebrow">03 / Companies</p>
          <h2>Companies hiring in India</h2>
          <p className="section-lede" id="companies-lede">
            {lede}
          </p>
          <div className="section-links">
            <a className="text-link" href="companies/">
              All companies hiring <span aria-hidden="true">→</span>
            </a>
            <a className="text-link" href="map/">
              See every company on the map <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
        <ol className="company-grid">
          {companies.map((company) => (
            <li key={company.slug}>
              <a
                className="company"
                href={mapLink({ q: company.name, range: "any" })}
                title={`${company.name}: ${count(company.jobs)} open roles in India`}
              >
                <span
                  className="avatar"
                  style={{ "--hue": companyHue(company.slug) }}
                  aria-hidden="true"
                >
                  {initials(company.name)}
                </span>
                <span className="company-name">{company.name}</span>
                <span className="company-count">
                  {count(company.jobs)}
                  <span className="visually-hidden"> roles</span>
                </span>
                <span className="company-arrow" aria-hidden="true">
                  →
                </span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
