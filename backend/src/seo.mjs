// Search landing pages rendered by the server: /jobs/, /jobs/<city>/,
// /jobs/<role>/, /jobs/<role>/<city>/, /companies/, /companies/<slug>/ and
// /sitemap.xml. Built from the same jobs the API serves, so crawlers get real
// listings, internal links and structured data without running JavaScript.
//
// Pages with too few jobs are still rendered for people following a link, but
// marked noindex and left out of the sitemap.

import { runQuery, DAY } from "../../shared/query.js";

export const MIN_CITY_JOBS = 10;
export const MIN_ROLE_JOBS = 20;
export const MIN_COMBO_JOBS = 10;
export const MIN_COMPANY_JOBS = 10;

const LIST_SIZE = 50;
const SITE_NAME = "Pinpoint";
const UMAMI_ID = "60f046b8-69bc-486e-a2b0-8ab93fb7ab5b";

const roleSlug = (id) => id.replace(/_/g, "-");

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u ?? "") ? u : "#");
const ldJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const num = (n) => Number(n ?? 0).toLocaleString("en-US");

const WORK_MODE = { onsite: "On-site", hybrid: "Hybrid", remote: "Remote" };

/** Same wording as the map's job cards. */
function experienceLabel(job) {
  if (job.expMin == null) return null;
  const estimated = job.expFrom !== "description";
  let text;
  if (job.expMax <= 1) text = "Fresher";
  else if (job.expOpen) text = `${job.expMin}+ yrs`;
  else text = `${job.expMin}–${job.expMax} yrs`;
  return { text, estimated };
}

function ago(ms) {
  if (!Number.isFinite(ms)) return "Date unknown";
  const diff = Date.now() - ms;
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))}m ago`;
  if (diff < DAY) return `${Math.round(diff / 3_600_000)}h ago`;
  if (diff < 30 * DAY) return `${Math.round(diff / DAY)}d ago`;
  return new Date(ms).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

// ---------- Index ----------

/**
 * Counts and lookup tables computed once per dataset: cities, roles, every
 * role + city pair, and companies. Cheap enough to rebuild on each refresh.
 */
export function buildSeoIndex(data) {
  const generatedAt = data.generatedAt ?? null;
  const now = Date.parse(generatedAt ?? "") || Date.now();
  const weekAgo = now - 7 * DAY;
  const cityInfo = new Map(data.cities.map((c) => [c.id, c]));
  const roleInfo = new Map((data.roles ?? []).map((r) => [r.id, r]));
  const groupNames = new Map((data.roleGroups ?? []).map((g) => [g.id, g.name]));
  const indiaCities = new Set(data.cities.filter((c) => c.country === "India").map((c) => c.id));

  const cities = new Map();
  const roles = new Map();
  const companies = new Map();
  const combos = new Map();
  let weekJobs = 0;

  for (const job of data.jobs) {
    const posted = job.postedAt ? Date.parse(job.postedAt) : -Infinity;
    const inWeek = posted >= weekAgo;
    if (inWeek) weekJobs++;
    const india = job.cities.some((c) => indiaCities.has(c));

    let role = roles.get(job.role);
    if (!role) {
      const info = roleInfo.get(job.role);
      role = {
        id: job.role,
        slug: roleSlug(job.role),
        name: info?.name ?? job.role,
        group: info?.group ?? "other",
        groupName: groupNames.get(info?.group) ?? "Other",
        jobs: 0,
        indiaJobs: 0,
      };
      roles.set(job.role, role);
    }
    role.jobs++;
    if (india) role.indiaJobs++;

    let company = companies.get(job.company);
    if (!company) {
      company = {
        slug: job.company,
        name: data.companies?.[job.company]?.name ?? (job.company || "Unknown company"),
        jobs: 0,
        indiaJobs: 0,
        cities: new Map(),
        roles: new Map(),
      };
      companies.set(job.company, company);
    }
    company.jobs++;
    if (india) company.indiaJobs++;
    company.roles.set(job.role, (company.roles.get(job.role) ?? 0) + 1);

    for (const cityId of job.cities) {
      const info = cityInfo.get(cityId);
      let city = cities.get(cityId);
      if (!city) {
        city = { id: cityId, name: info?.name ?? cityId, country: info?.country ?? "", jobs: 0, week: 0, companies: new Set() };
        cities.set(cityId, city);
      }
      city.jobs++;
      if (inWeek) city.week++;
      city.companies.add(job.company);

      company.cities.set(cityId, (company.cities.get(cityId) ?? 0) + 1);

      const key = `${job.role}|${cityId}`;
      let combo = combos.get(key);
      if (!combo) {
        combo = { roleId: job.role, cityId, jobs: 0, week: 0, companies: new Set() };
        combos.set(key, combo);
      }
      combo.jobs++;
      if (inWeek) combo.week++;
      combo.companies.add(job.company);
    }
  }

  const cityList = [...cities.values()]
    .map((c) => ({ ...c, companies: c.companies.size }))
    .filter((c) => c.jobs > 0)
    .sort((a, b) => (b.country === "India") - (a.country === "India") || b.jobs - a.jobs || a.name.localeCompare(b.name));
  const cityById = new Map(cityList.map((c) => [c.id, c]));

  const roleList = [...roles.values()]
    .filter((r) => r.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name));
  const roleBySlug = new Map(roleList.map((r) => [r.slug, r]));
  const roleById = new Map(roleList.map((r) => [r.id, r]));

  const groups = (data.roleGroups ?? [])
    .map((g) => ({ id: g.id, name: g.name, roles: roleList.filter((r) => r.group === g.id) }))
    .filter((g) => g.roles.length > 0);

  const companyList = [...companies.values()]
    .filter((c) => c.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name));
  const companyBySlug = new Map(companyList.map((c) => [c.slug, c]));

  const comboList = [...combos.values()]
    .map((c) => {
      const role = roleById.get(c.roleId);
      const city = cityById.get(c.cityId);
      return {
        roleId: c.roleId,
        roleSlug: role?.slug ?? roleSlug(c.roleId),
        roleName: role?.name ?? c.roleId,
        cityId: c.cityId,
        cityName: city?.name ?? c.cityId,
        country: city?.country ?? "",
        jobs: c.jobs,
        week: c.week,
        companies: c.companies.size,
      };
    })
    .sort((a, b) => b.jobs - a.jobs || a.roleName.localeCompare(b.roleName) || a.cityName.localeCompare(b.cityName));
  const comboByKey = new Map(comboList.map((c) => [`${c.roleId}|${c.cityId}`, c]));
  const combosByCity = new Map();
  const combosByRole = new Map();
  for (const combo of comboList) {
    if (!combosByCity.has(combo.cityId)) combosByCity.set(combo.cityId, []);
    combosByCity.get(combo.cityId).push(combo);
    if (!combosByRole.has(combo.roleId)) combosByRole.set(combo.roleId, []);
    combosByRole.get(combo.roleId).push(combo);
  }

  return {
    generatedAt,
    totalJobs: data.jobs.length,
    totalCompanies: companyList.length,
    weekJobs,
    cities: cityList,
    cityById,
    roles: roleList,
    roleById,
    roleBySlug,
    groups,
    companies: companyList,
    companyBySlug,
    combos: comboList,
    comboByKey,
    combosByCity,
    combosByRole,
  };
}

// ---------- Small view helpers ----------

const CRUMB = (name, path) => ({ name, path });

function crumbs(items) {
  const list = items
    .map((it, i) =>
      i === items.length - 1
        ? `<li aria-current="page">${esc(it.name)}</li>`
        : `<li><a href="${esc(it.path)}">${esc(it.name)}</a></li>`,
    )
    .join("");
  return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${list}</ol></nav>`;
}

function crumbsLd(items, siteUrl) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: siteUrl + it.path,
    })),
  };
}

function itemListLd(jobs) {
  if (!jobs.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListOrder: "https://schema.org/ItemListOrderDescending",
    numberOfItems: jobs.length,
    itemListElement: jobs.map((job, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: job.title,
      url: safeUrl(job.url) === "#" ? undefined : job.url,
    })),
  };
}

function stats(items) {
  return `<ul class="stats">${items
    .map(([value, label]) => `<li><strong>${esc(num(value))}</strong><span>${esc(label)}</span></li>`)
    .join("")}</ul>`;
}

function linkGrid(items) {
  if (!items.length) return "";
  return `<ul class="links">${items
    .map(
      (it) =>
        `<li><a href="${esc(it.href)}"><span>${esc(it.label)}</span><span class="n">${esc(num(it.count))}</span></a></li>`,
    )
    .join("")}</ul>`;
}

function chips(items) {
  if (!items.length) return "";
  return `<div class="chips">${items
    .map(
      (it) =>
        `<a href="${esc(it.href)}">${esc(it.label)} <span class="n">${esc(num(it.count))}</span></a>`,
    )
    .join("")}</div>`;
}

function jobList(jobs, data, index) {
  if (!jobs.length) {
    return `<p class="empty">No open roles here right now. <a href="/map/">Look across the map</a> instead.</p>`;
  }
  return `<ol class="jobs">${jobs.map((job) => jobRow(job, data, index)).join("")}</ol>`;
}

function jobRow(job, data, index) {
  const company = data.companies?.[job.company];
  const companyName = company?.name ?? (job.company || "Unknown company");
  const companyPage = job.company && index.companyBySlug.has(job.company);
  const companyHtml = companyPage
    ? `<a href="/companies/${esc(job.company)}/">${esc(companyName)}</a>`
    : esc(companyName);

  const placeNames = (job.cities ?? []).map((id) => index.cityById.get(id)?.name ?? id);
  let place = placeNames.slice(0, 3).join(", ");
  if (placeNames.length > 3) place += ` +${placeNames.length - 3}`;
  if (!place) place = job.location ?? "";
  if (job.remote && !/remote/i.test(place)) place = place ? `${place} · Remote` : "Remote";

  const exp = experienceLabel(job);
  const mode = WORK_MODE[job.workMode] ?? (job.remote ? "Remote" : null);
  const postedMs = job.postedAt ? Date.parse(job.postedAt) : NaN;

  return `<li class="job">
      <div class="job-main">
        <a class="job-title" href="${esc(safeUrl(job.url))}" target="_blank" rel="nofollow noopener">${esc(job.title)}</a>
        <p class="job-sub">${companyHtml}${place ? ` <span class="dot">·</span> ${esc(place)}` : ""}</p>
      </div>
      <div class="job-meta">
        ${exp ? `<span class="tag"${exp.estimated ? ' title="Estimated from the job title"' : ""}>${esc(exp.text)}${exp.estimated ? " est." : ""}</span>` : ""}
        ${mode ? `<span class="tag tag-mode">${esc(mode)}</span>` : ""}
        <time datetime="${esc(job.postedAt ?? "")}">${esc(ago(postedMs))}</time>
      </div>
    </li>`;
}

// ---------- Layout ----------

const STYLE = `
:root{color-scheme:light;--paper:#f1ede3;--surface:#fbf9f3;--ink:#131810;--ink-soft:#4c5245;--ink-faint:#666c5e;--line:#dfd8c7;--line-strong:#c7bea8;--accent:#c23a10;--accent-ink:#fff8ee;--accent-hover:#a8320c;--chip:#ebe5d6;--chip-ink:#474d40;--mode-bg:#dde9d9;--mode-ink:#1f5236;--chrome:#151a12;--chrome-ink:#f4f0e4;--chrome-soft:#b3b8a8;--chrome-faint:#868d7d;--chrome-line:rgba(244,240,228,.1);--chrome-focus:#ff8a5f;--font-display:"Bricolage Grotesque","Instrument Sans",system-ui,sans-serif;--font-body:"Instrument Sans",system-ui,-apple-system,sans-serif;--font-serif:"Instrument Serif",Georgia,serif;--font-mono:"JetBrains Mono",ui-monospace,"SF Mono",Menlo,monospace}
:root[data-theme="dark"]{color-scheme:dark;--paper:#0b0f0b;--surface:#121712;--ink:#f1ede0;--ink-soft:#acb1a1;--ink-faint:#868d7c;--line:#232b20;--line-strong:#394233;--accent:#ff7448;--accent-ink:#1a0f0a;--accent-hover:#ff8a63;--chip:#1c231a;--chip-ink:#b7bcac;--mode-bg:#17301f;--mode-ink:#95d6a8;--chrome:#10150f}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--font-body);font-size:15px;line-height:1.5;-webkit-font-smoothing:antialiased}
a{color:inherit}
h1,h2,h3,p{text-wrap:pretty}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.skip{position:absolute;left:-9999px;top:0;z-index:100;padding:10px 16px;border-radius:999px;background:var(--ink);color:var(--paper);text-decoration:none;font-weight:600}
.skip:focus{left:12px;top:12px}
.wrap{width:min(1120px,100% - 40px);margin-inline:auto}
.top{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--paper) 90%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}
.top-inner{display:flex;align-items:center;gap:22px;min-height:64px}
.brand{display:inline-flex;align-items:center;gap:9px;font-family:var(--font-display);font-weight:700;font-size:20px;letter-spacing:-.035em;text-decoration:none;white-space:nowrap}
.brand svg{width:28px;height:28px;flex:none}
.brand .tile{fill:#d1400f}.brand .ring,.brand .ticks{fill:none;stroke:#fff8ee;stroke-width:2.2;stroke-linecap:round}.brand .core{fill:#fff8ee}
.top nav{display:flex;gap:20px;margin-left:auto;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.1em;text-transform:uppercase}
.top nav a{display:inline-flex;align-items:center;min-height:36px;text-decoration:none;color:var(--ink-soft)}
.top nav a:hover{color:var(--accent)}
main{padding:28px 0 64px}
.crumbs{margin:0 0 22px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-faint)}
.crumbs ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;align-items:center;gap:5px 8px}
.crumbs li+li::before{content:"/";margin-right:8px;color:var(--line-strong)}
.crumbs a{text-decoration:none;color:var(--ink-soft)}
.crumbs a:hover{color:var(--accent)}
.hero{padding:4px 0 30px;border-bottom:1px solid var(--line)}
.eyebrow{margin:0 0 14px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
h1{margin:0;font-family:var(--font-display);font-weight:700;font-size:clamp(34px,5vw,56px);line-height:1;letter-spacing:-.045em;text-wrap:balance}
h1 em{font-family:var(--font-serif);font-weight:400;font-style:italic;letter-spacing:-.01em}
.lede{margin:18px 0 0;max-width:66ch;font-size:17px;line-height:1.55;color:var(--ink-soft)}
.actions{display:flex;flex-wrap:wrap;align-items:center;gap:12px 22px;margin-top:24px}
.cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 22px;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-weight:600;font-size:14px;text-decoration:none;transition:background .12s}
.cta:hover{background:var(--accent-hover)}
.link{display:inline-flex;align-items:center;gap:6px;min-height:40px;font-weight:600;font-size:14px;text-decoration:none;color:var(--ink);border-bottom:1px solid var(--accent)}
.link:hover{color:var(--accent)}
.stats{display:flex;flex-wrap:wrap;gap:22px 44px;margin:28px 0 0;padding:0;list-style:none}
.stats strong{display:block;font-family:var(--font-display);font-weight:700;font-size:clamp(24px,3vw,34px);line-height:1.05;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.stats span{font-family:var(--font-mono);font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-faint)}
.section{padding:36px 0 0}
.section h2{margin:0 0 14px;font-family:var(--font-display);font-weight:700;font-size:clamp(22px,2.4vw,30px);line-height:1.1;letter-spacing:-.03em}
.section .sub{margin:-6px 0 16px;max-width:64ch;font-size:14px;color:var(--ink-soft)}
.jobs{list-style:none;margin:0;padding:0;border-top:1px solid var(--line-strong)}
.job{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px 24px;padding:16px 0;border-bottom:1px solid var(--line)}
.job-main{flex:1 1 320px;min-width:0}
.job-title{font-family:var(--font-display);font-weight:600;font-size:18px;line-height:1.25;letter-spacing:-.02em;text-decoration:none}
.job-title:hover{color:var(--accent)}
.job-sub{margin:5px 0 0;font-size:13.5px;color:var(--ink-soft)}
.job-sub a{font-weight:600;text-decoration:none;color:var(--ink)}
.job-sub a:hover{color:var(--accent)}
.job-sub .dot{color:var(--line-strong)}
.job-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px;color:var(--ink-faint)}
.tag{display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;background:var(--chip);color:var(--chip-ink);font-family:var(--font-mono);font-size:10px;letter-spacing:.04em;white-space:nowrap}
.tag-mode{background:var(--mode-bg);color:var(--mode-ink)}
.job-meta time{font-family:var(--font-mono);font-size:10.5px;letter-spacing:.03em;font-variant-numeric:tabular-nums;white-space:nowrap}
.more{margin:14px 0 0;font-size:13.5px;color:var(--ink-soft)}
.more a{color:var(--accent);font-weight:600;text-decoration:none}
.more a:hover{text-decoration:underline}
.empty{padding:22px 0;color:var(--ink-soft)}
.empty a{color:var(--accent);font-weight:600}
.links{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:6px 18px}
.links a{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:9px 12px;margin-inline:-12px;border-radius:10px;text-decoration:none;font-size:14px}
.links a:hover{background:var(--surface)}
.links .n{flex:none;font-family:var(--font-mono);font-size:10.5px;color:var(--ink-faint);font-variant-numeric:tabular-nums}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chips a{display:inline-flex;align-items:center;gap:7px;padding:8px 13px;border:1px solid var(--line-strong);border-radius:999px;background:var(--surface);text-decoration:none;font-size:13.5px}
.chips a:hover{border-color:var(--accent);color:var(--accent)}
.chips .n{font-family:var(--font-mono);font-size:10px;color:var(--ink-faint);font-variant-numeric:tabular-nums}
.group{margin:0 0 22px}
.group h3{margin:0 0 8px;font-family:var(--font-mono);font-weight:600;font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-faint)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:32px}
.foot{margin-top:56px;padding:40px 0 26px;background:var(--chrome);color:var(--chrome-soft)}
.foot-inner{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:20px}
.foot .brand{color:var(--chrome-ink);font-size:34px;letter-spacing:-.05em}
.foot .brand span{color:var(--chrome-focus)}
.foot p{margin:8px 0 0;max-width:46ch;font-size:13px}
.foot nav{display:flex;flex-wrap:wrap;gap:8px 20px;font-family:var(--font-mono);font-size:10px;letter-spacing:.1em;text-transform:uppercase}
.foot nav a{display:inline-flex;align-items:center;min-height:34px;text-decoration:none;color:var(--chrome-soft)}
.foot nav a:hover{color:var(--chrome-focus)}
.foot-base{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 20px;margin-top:24px;padding-top:16px;border-top:1px solid var(--chrome-line);font-family:var(--font-mono);font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--chrome-faint)}
@media (max-width:760px){.wrap{width:min(1120px,100% - 28px)}.cols{grid-template-columns:1fr}.job{flex-direction:column;gap:8px}.top nav{gap:14px}.lede{font-size:16px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('pinpoint:theme');if(t!=='dark'&&t!=='light'){t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='light';}})();`;

const BRAND_MARK = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect class="tile" width="32" height="32" rx="9"/><circle class="ring" cx="16" cy="16" r="6.3"/><circle class="core" cx="16" cy="16" r="2.4"/><path class="ticks" d="M16 2.4v3.2M16 26.4v3.2M2.4 16h3.2M26.4 16h3.2"/></svg>`;

function layout({ siteUrl, title, description, path, robots = "index,follow", ld = [], body }) {
  const canonical = path ? `${siteUrl}${path}` : null;
  const canonicalTag = canonical ? `\n    <link rel="canonical" href="${esc(canonical)}" />` : "";
  const ogUrl = canonical ? `\n    <meta property="og:url" content="${esc(canonical)}" />` : "";
  const scripts = ld.filter(Boolean).map((x) => `<script type="application/ld+json">${ldJson(x)}</script>`).join("\n    ");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <script>${THEME_SCRIPT}</script>
    <script defer src="https://cloud.umami.is/script.js" data-website-id="${UMAMI_ID}" data-domains="pinpoint.heypratikk.com"></script>
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />${canonicalTag}
    <meta name="robots" content="${esc(robots)}" />
    <meta name="theme-color" content="#f1ede3" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0b0f0b" media="(prefers-color-scheme: dark)" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />${ogUrl}
    <meta property="og:image" content="${esc(siteUrl)}/og.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(siteUrl)}/og.png" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Instrument+Sans:ital,wght@0,400..700;1,400..700&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;600&display=swap" />
    <style>${STYLE}</style>
    ${scripts}
  </head>
  <body>
    <a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <div class="wrap top-inner">
        <a class="brand" href="/" aria-label="Pinpoint home">${BRAND_MARK}Pinpoint</a>
        <nav aria-label="Main">
          <a href="/jobs/">Jobs</a>
          <a href="/companies/">Companies</a>
          <a href="/map/">Map</a>
        </nav>
      </div>
    </header>
    <main id="main" class="wrap">
      ${body}
    </main>
    <footer class="foot">
      <div class="wrap">
        <div class="foot-inner">
          <div>
            <a class="brand" href="/" aria-label="Pinpoint home">Pinpoint<span aria-hidden="true">.</span></a>
            <p>Jobs from company career pages and job boards, refreshed hourly. Every role links to the company's own page.</p>
          </div>
          <nav aria-label="Footer">
            <a href="/">Home</a>
            <a href="/jobs/">Jobs by city</a>
            <a href="/companies/">Companies</a>
            <a href="/map/">Open the map</a>
            <a href="/privacy/">Privacy</a>
          </nav>
        </div>
        <div class="foot-base">
          <span>Pinpoint — jobs on a map</span>
          <span>No account. No résumé. Just the map.</span>
        </div>
      </div>
    </footer>
  </body>
</html>`;
}

function hero({ eyebrow, title, lede, actions = "", statsHtml = "" }) {
  return `<section class="hero">
      ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ""}
      <h1>${title}</h1>
      <p class="lede">${esc(lede)}</p>
      ${actions ? `<div class="actions">${actions}</div>` : ""}
      ${statsHtml}
    </section>`;
}

const mapHref = (params) => `/map/?${new URLSearchParams({ ...params, range: "any" })}`;

// ---------- Pages ----------

function jobsHub(index, siteUrl) {
  const path = "/jobs/";
  const crumbsItems = [CRUMB("Home", "/"), CRUMB("Jobs", path)];
  const title = `Jobs by city and role — ${num(index.totalJobs)} open roles | ${SITE_NAME}`;
  const description = `Browse ${num(index.totalJobs)} open jobs from ${num(index.totalCompanies)} companies by city and role. Newest roles first, updated hourly, and every job links to the company's own page.`;
  const india = index.cities.filter((c) => c.country === "India" && c.jobs >= MIN_CITY_JOBS);
  const world = index.cities.filter((c) => c.country !== "India" && c.jobs >= MIN_CITY_JOBS);
  const roleLinks = index.groups
    .map(
      (g) =>
        `<div class="group"><h3>${esc(g.name)}</h3>${chips(
          g.roles
            .filter((r) => r.jobs >= MIN_ROLE_JOBS)
            .map((r) => ({ href: `/jobs/${r.slug}/`, label: r.name, count: r.jobs })),
        )}</div>`,
    )
    .join("");
  const popular = index.combos
    .filter((c) => c.jobs >= MIN_COMBO_JOBS)
    .slice(0, 30)
    .map((c) => ({
      href: `/jobs/${c.roleSlug}/${c.cityId}/`,
      label: `${c.roleName} jobs in ${c.cityName}`,
      count: c.jobs,
    }));
  const cityItems = (list) => list.map((c) => ({ href: `/jobs/${c.id}/`, label: `${c.name} jobs`, count: c.jobs }));

  const body = `
      ${crumbs(crumbsItems)}
      ${hero({
        eyebrow: "Browse jobs",
        title: "Jobs by <em>city</em> and role",
        lede: `${num(index.totalJobs)} open roles from ${num(index.totalCompanies)} companies, updated hourly. Pick a city or a role to see who is hiring, then apply on the company's own page.`,
        actions: `<a class="cta" href="/map/">Open the live map</a><a class="link" href="/companies/">Browse companies</a>`,
        statsHtml: stats([
          [index.totalJobs, "open roles"],
          [index.totalCompanies, "companies"],
          [index.cities.length, "cities"],
          [index.weekJobs, "posted this week"],
        ]),
      })}
      <section class="section" id="india">
        <h2>Cities in India</h2>
        <p class="sub">Open roles by Indian city, newest first. Every city page lists the latest openings and links to the map.</p>
        ${linkGrid(cityItems(india))}
      </section>
      <section class="section" id="world">
        <h2>Cities worldwide</h2>
        <p class="sub">Roles based outside India, grouped by city.</p>
        ${linkGrid(cityItems(world))}
      </section>
      <section class="section" id="roles">
        <h2>Roles</h2>
        <p class="sub">Browse open roles by function.</p>
        ${roleLinks}
      </section>
      <section class="section" id="popular">
        <h2>Popular role and city pages</h2>
        <p class="sub">The largest role + city combinations right now.</p>
        ${linkGrid(popular)}
      </section>`;

  return layout({
    siteUrl,
    title,
    description,
    path,
    ld: [
      crumbsLd(crumbsItems, siteUrl),
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        description,
        url: `${siteUrl}${path}`,
        isPartOf: { "@type": "WebSite", name: SITE_NAME, url: `${siteUrl}/` },
      },
    ],
    body,
  });
}

function cityPage(index, city, data, siteUrl) {
  const path = `/jobs/${city.id}/`;
  const crumbsItems = [CRUMB("Home", "/"), CRUMB("Jobs", "/jobs/"), CRUMB(city.name, path)];
  const where = city.country && city.country !== "India" ? `, ${city.country}` : "";
  const title = `${city.name} jobs — ${num(city.jobs)} open roles | ${SITE_NAME}`;
  const description = `Find ${num(city.jobs)} open jobs in ${city.name}${where} from ${num(city.companies)} companies${city.week ? `, ${num(city.week)} posted in the last 7 days` : ""}. Newest roles first, updated hourly, with direct links to apply.`;
  const indexable = city.jobs >= MIN_CITY_JOBS;

  const result = runQuery(data, { cities: [city.id], range: "any", limit: LIST_SIZE, sort: "newest" });
  const jobs = result.jobs;

  const roleLinks = (index.combosByCity.get(city.id) ?? [])
    .filter((c) => c.jobs >= MIN_COMBO_JOBS)
    .slice(0, 16)
    .map((c) => ({ href: `/jobs/${c.roleSlug}/${city.id}/`, label: `${c.roleName} jobs in ${city.name}`, count: c.jobs }));
  const sameCountry = index.cities.filter((c) => c.id !== city.id && c.country === city.country && c.jobs >= MIN_CITY_JOBS);
  const otherCities = sameCountry.slice(0, 16).map((c) => ({ href: `/jobs/${c.id}/`, label: `${c.name} jobs`, count: c.jobs }));

  const body = `
      ${crumbs(crumbsItems)}
      ${hero({
        eyebrow: city.country === "India" ? "Jobs in India" : `Jobs in ${city.country || "the world"}`,
        title: `${esc(city.name)} <em>jobs</em>`,
        lede: `${num(city.jobs)} open roles in ${city.name}${where} from ${num(city.companies)} companies${city.week ? `, ${num(city.week)} posted in the last 7 days` : ""}. Newest first; every role links to the company's own page.`,
        actions: `<a class="cta" href="${esc(mapHref({ city: city.id }))}">Open ${esc(city.name)} on the map</a><a class="link" href="/jobs/">All cities and roles</a>`,
        statsHtml: stats([
          [city.jobs, "open roles"],
          [city.week, "posted this week"],
          [city.companies, "companies"],
        ]),
      })}
      <section class="section" id="jobs">
        <h2>Latest jobs in ${esc(city.name)}</h2>
        ${jobList(jobs, data, index)}
        ${result.total > jobs.length ? `<p class="more">Showing the ${num(jobs.length)} newest of ${num(result.total)} roles in ${esc(city.name)}. <a href="${esc(mapHref({ city: city.id }))}">See all ${num(result.total)} on the map →</a></p>` : ""}
      </section>
      ${roleLinks.length ? `<section class="section" id="roles"><h2>Roles hiring in ${esc(city.name)}</h2>${linkGrid(roleLinks)}</section>` : ""}
      ${otherCities.length ? `<section class="section" id="cities"><h2>Other cities${city.country ? ` in ${esc(city.country)}` : ""}</h2>${linkGrid(otherCities)}</section>` : ""}`;

  return layout({
    siteUrl,
    title,
    description,
    path,
    robots: indexable ? "index,follow" : "noindex,follow",
    ld: [crumbsLd(crumbsItems, siteUrl), itemListLd(jobs)],
    body,
  });
}

function rolePage(index, role, data, siteUrl) {
  const path = `/jobs/${role.slug}/`;
  const crumbsItems = [CRUMB("Home", "/"), CRUMB("Jobs", "/jobs/"), CRUMB(`${role.name} jobs`, path)];
  const title = `${role.name} jobs — ${num(role.jobs)} open roles | ${SITE_NAME}`;
  const description = `Browse ${num(role.jobs)} open ${role.name} roles${role.indiaJobs ? `, ${num(role.indiaJobs)} in India` : ""}, from companies hiring now. Newest first, updated hourly, with direct links to apply.`;
  const indexable = role.jobs >= MIN_ROLE_JOBS;

  const result = runQuery(data, { roles: [role.id], range: "any", limit: LIST_SIZE, sort: "newest" });
  const jobs = result.jobs;

  const cityLinks = (index.combosByRole.get(role.id) ?? [])
    .filter((c) => c.jobs >= MIN_COMBO_JOBS)
    .slice(0, 16)
    .map((c) => ({ href: `/jobs/${role.slug}/${c.cityId}/`, label: `${role.name} jobs in ${c.cityName}`, count: c.jobs }));
  const relatedRoles = index.roles
    .filter((r) => r.group === role.group && r.id !== role.id && r.jobs >= MIN_ROLE_JOBS)
    .slice(0, 12)
    .map((r) => ({ href: `/jobs/${r.slug}/`, label: r.name, count: r.jobs }));

  const body = `
      ${crumbs(crumbsItems)}
      ${hero({
        eyebrow: role.groupName,
        title: `${esc(role.name)} <em>jobs</em>`,
        lede: `${num(role.jobs)} open ${role.name} roles${role.indiaJobs ? `, ${num(role.indiaJobs)} in India` : ""}, from companies hiring now. Newest first; every role links to the company's own page.`,
        actions: `<a class="cta" href="${esc(mapHref({ role: role.id }))}">Open ${esc(role.name)} jobs on the map</a><a class="link" href="/jobs/">All cities and roles</a>`,
        statsHtml: stats([
          [role.jobs, "open roles"],
          [role.indiaJobs, "in India"],
        ]),
      })}
      <section class="section" id="jobs">
        <h2>Latest ${esc(role.name)} jobs</h2>
        ${jobList(jobs, data, index)}
        ${result.total > jobs.length ? `<p class="more">Showing the ${num(jobs.length)} newest of ${num(result.total)} roles. <a href="${esc(mapHref({ role: role.id }))}">See all ${num(result.total)} on the map →</a></p>` : ""}
      </section>
      ${cityLinks.length ? `<section class="section" id="cities"><h2>${esc(role.name)} jobs by city</h2>${linkGrid(cityLinks)}</section>` : ""}
      ${relatedRoles.length ? `<section class="section" id="roles"><h2>Related roles</h2>${linkGrid(relatedRoles)}</section>` : ""}`;

  return layout({
    siteUrl,
    title,
    description,
    path,
    robots: indexable ? "index,follow" : "noindex,follow",
    ld: [crumbsLd(crumbsItems, siteUrl), itemListLd(jobs)],
    body,
  });
}

function comboPage(index, combo, data, siteUrl) {
  const path = `/jobs/${combo.roleSlug}/${combo.cityId}/`;
  const where = combo.country && combo.country !== "India" ? `, ${combo.country}` : "";
  const crumbsItems = [
    CRUMB("Home", "/"),
    CRUMB("Jobs", "/jobs/"),
    CRUMB(`${combo.roleName} jobs`, `/jobs/${combo.roleSlug}/`),
    CRUMB(combo.cityName, path),
  ];
  const title = `${combo.roleName} jobs in ${combo.cityName} — ${num(combo.jobs)} open roles | ${SITE_NAME}`;
  const description = `${num(combo.jobs)} open ${combo.roleName} roles in ${combo.cityName}${where} from ${num(combo.companies)} companies${combo.week ? `, ${num(combo.week)} posted in the last 7 days` : ""}. Newest first, updated hourly, with direct links to apply.`;
  const indexable = combo.jobs >= MIN_COMBO_JOBS;

  const result = runQuery(data, { roles: [combo.roleId], cities: [combo.cityId], range: "any", limit: LIST_SIZE, sort: "newest" });
  const jobs = result.jobs;

  const otherRoles = (index.combosByCity.get(combo.cityId) ?? [])
    .filter((c) => c.roleId !== combo.roleId && c.jobs >= MIN_COMBO_JOBS)
    .slice(0, 12)
    .map((c) => ({ href: `/jobs/${c.roleSlug}/${combo.cityId}/`, label: `${c.roleName} jobs in ${combo.cityName}`, count: c.jobs }));
  const otherCities = (index.combosByRole.get(combo.roleId) ?? [])
    .filter((c) => c.cityId !== combo.cityId && c.jobs >= MIN_COMBO_JOBS)
    .slice(0, 12)
    .map((c) => ({ href: `/jobs/${combo.roleSlug}/${c.cityId}/`, label: `${combo.roleName} jobs in ${c.cityName}`, count: c.jobs }));

  const body = `
      ${crumbs(crumbsItems)}
      ${hero({
        eyebrow: `${combo.roleName} · ${combo.cityName}`,
        title: `${esc(combo.roleName)} jobs in <em>${esc(combo.cityName)}</em>`,
        lede: `${num(combo.jobs)} open ${combo.roleName} roles in ${combo.cityName}${where} from ${num(combo.companies)} companies${combo.week ? `, ${num(combo.week)} posted in the last 7 days` : ""}. Newest first; every role links to the company's own page.`,
        actions: `<a class="cta" href="${esc(mapHref({ role: combo.roleId, city: combo.cityId }))}">Open on the map</a><a class="link" href="/jobs/${esc(combo.roleSlug)}/">All ${esc(combo.roleName)} jobs</a><a class="link" href="/jobs/${esc(combo.cityId)}/">All jobs in ${esc(combo.cityName)}</a>`,
        statsHtml: stats([
          [combo.jobs, "open roles"],
          [combo.week, "posted this week"],
          [combo.companies, "companies"],
        ]),
      })}
      <section class="section" id="jobs">
        <h2>Latest ${esc(combo.roleName)} jobs in ${esc(combo.cityName)}</h2>
        ${jobList(jobs, data, index)}
        ${result.total > jobs.length ? `<p class="more">Showing the ${num(jobs.length)} newest of ${num(result.total)} roles. <a href="${esc(mapHref({ role: combo.roleId, city: combo.cityId }))}">See all ${num(result.total)} on the map →</a></p>` : ""}
      </section>
      ${otherRoles.length ? `<section class="section" id="roles"><h2>Other roles in ${esc(combo.cityName)}</h2>${linkGrid(otherRoles)}</section>` : ""}
      ${otherCities.length ? `<section class="section" id="cities"><h2>${esc(combo.roleName)} jobs in other cities</h2>${linkGrid(otherCities)}</section>` : ""}`;

  return layout({
    siteUrl,
    title,
    description,
    path,
    robots: indexable ? "index,follow" : "noindex,follow",
    ld: [crumbsLd(crumbsItems, siteUrl), itemListLd(jobs)],
    body,
  });
}

function companiesHub(index, siteUrl) {
  const path = "/companies/";
  const crumbsItems = [CRUMB("Home", "/"), CRUMB("Companies", path)];
  const list = index.companies.filter((c) => c.jobs >= MIN_COMPANY_JOBS && c.slug);
  const title = `Companies hiring now — ${num(list.length)} companies with open roles | ${SITE_NAME}`;
  const description = `Browse ${num(list.length)} companies with open roles right now. See every opening at each company and apply on their own career page.`;
  const items = list.map((c) => ({
    href: `/companies/${c.slug}/`,
    label: c.name,
    count: c.jobs,
  }));

  const body = `
      ${crumbs(crumbsItems)}
      ${hero({
        eyebrow: "Companies",
        title: "Companies <em>hiring</em> now",
        lede: `${num(list.length)} companies have open roles right now, from ${num(index.totalJobs)} total openings. Pick a company to see every role and apply on its own career page.`,
        actions: `<a class="cta" href="/map/">Open the live map</a><a class="link" href="/jobs/">Browse jobs by city</a>`,
        statsHtml: stats([
          [list.length, "companies hiring"],
          [index.totalJobs, "open roles"],
          [index.cities.length, "cities"],
        ]),
      })}
      <section class="section" id="companies">
        <h2>Companies with the most open roles</h2>
        ${linkGrid(items)}
      </section>`;

  return layout({
    siteUrl,
    title,
    description,
    path,
    ld: [crumbsLd(crumbsItems, siteUrl)],
    body,
  });
}

function companyPage(index, company, data, siteUrl) {
  const path = `/companies/${company.slug}/`;
  const crumbsItems = [CRUMB("Home", "/"), CRUMB("Companies", "/companies/"), CRUMB(company.name, path)];
  const cityCount = company.cities.size;
  const title = `${company.name} jobs — ${num(company.jobs)} open ${company.jobs === 1 ? "role" : "roles"} | ${SITE_NAME}`;
  const description = `${company.name} has ${num(company.jobs)} open ${company.jobs === 1 ? "role" : "roles"}${cityCount ? ` across ${cityCount} ${cityCount === 1 ? "city" : "cities"}` : ""}. See every opening and apply on ${company.name}'s own career page.`;
  const indexable = company.jobs >= MIN_COMPANY_JOBS;

  const result = runQuery(data, { company: company.slug, range: "any", limit: LIST_SIZE, sort: "newest" });
  const jobs = result.jobs;

  const cityLinks = [...company.cities.entries()]
    .filter(([id]) => index.cityById.has(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 16)
    .map(([id, count]) => ({ href: `/jobs/${id}/`, label: `Jobs in ${index.cityById.get(id).name}`, count }));
  const others = index.companies
    .filter((c) => c.slug !== company.slug && c.jobs >= MIN_COMPANY_JOBS && c.slug)
    .slice(0, 12)
    .map((c) => ({ href: `/companies/${c.slug}/`, label: c.name, count: c.jobs }));

  const body = `
      ${crumbs(crumbsItems)}
      ${hero({
        eyebrow: "Company",
        title: `${esc(company.name)} <em>jobs</em>`,
        lede: `${num(company.jobs)} open ${company.jobs === 1 ? "role" : "roles"} at ${company.name}${cityCount ? ` across ${cityCount} ${cityCount === 1 ? "city" : "cities"}` : ""}. Newest first; every role links to ${company.name}'s own career page.`,
        actions: `<a class="cta" href="${esc(mapHref({ q: company.name }))}">See ${esc(company.name)} on the map</a><a class="link" href="/companies/">All companies hiring</a>`,
        statsHtml: stats([
          [company.jobs, "open roles"],
          [cityCount, cityCount === 1 ? "city" : "cities"],
        ]),
      })}
      <section class="section" id="jobs">
        <h2>Open roles at ${esc(company.name)}</h2>
        ${jobList(jobs, data, index)}
        ${result.total > jobs.length ? `<p class="more">Showing the ${num(jobs.length)} newest of ${num(result.total)} roles. <a href="${esc(mapHref({ q: company.name }))}">See all ${num(result.total)} on the map →</a></p>` : ""}
      </section>
      ${cityLinks.length ? `<section class="section" id="cities"><h2>${esc(company.name)} jobs by city</h2>${linkGrid(cityLinks)}</section>` : ""}
      ${others.length ? `<section class="section" id="others"><h2>Other companies hiring</h2>${linkGrid(others)}</section>` : ""}`;

  return layout({
    siteUrl,
    title,
    description,
    path,
    robots: indexable ? "index,follow" : "noindex,follow",
    ld: [
      crumbsLd(crumbsItems, siteUrl),
      {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: company.name,
        url: `${siteUrl}${path}`,
      },
      itemListLd(jobs),
    ],
    body,
  });
}

function notFoundPage(siteUrl, message = "That page isn't on the map.") {
  const title = `Page not found | ${SITE_NAME}`;
  const body = `
      ${crumbs([CRUMB("Home", "/"), CRUMB("Not found", "/jobs/")])}
      ${hero({
        eyebrow: "404",
        title: "This page isn't <em>on the map</em>.",
        lede: message,
        actions: `<a class="cta" href="/jobs/">Browse jobs by city</a><a class="link" href="/map/">Open the live map</a>`,
      })}`;
  return layout({
    siteUrl,
    title,
    description: message,
    path: null,
    robots: "noindex,follow",
    body,
  });
}

// ---------- Routing ----------

const isSeoPath = (pathname) =>
  pathname === "/jobs" ||
  pathname.startsWith("/jobs/") ||
  pathname === "/companies" ||
  pathname.startsWith("/companies/");

/**
 * Resolve a request under /jobs/ or /companies/.
 * Returns null when the path isn't ours, { redirect } for canonical URLs, or
 * { status, html } for a page.
 */
export function renderSeoPage(index, data, pathname, search, siteUrl) {
  if (!isSeoPath(pathname)) return null;

  const clean = pathname.toLowerCase().replace(/\/{2,}/g, "/");
  const target = clean.endsWith("/") ? clean : `${clean}/`;
  if (target !== pathname) return { redirect: target + (search || "") };

  const parts = target.split("/").filter(Boolean);
  const notFound = () => ({ status: 404, html: notFoundPage(siteUrl) });

  if (parts[0] === "jobs") {
    if (parts.length === 1) return { status: 200, html: jobsHub(index, siteUrl) };
    if (parts.length === 2) {
      const city = index.cityById.get(parts[1]);
      if (city) return { status: 200, html: cityPage(index, city, data, siteUrl) };
      const role = index.roleBySlug.get(parts[1]);
      if (role) return { status: 200, html: rolePage(index, role, data, siteUrl) };
      return notFound();
    }
    if (parts.length === 3) {
      const [, a, b] = parts;
      if (index.cityById.has(a) && index.roleBySlug.has(b)) {
        return { redirect: `/jobs/${b}/${a}/${search || ""}` };
      }
      const role = index.roleBySlug.get(a);
      const city = index.cityById.get(b);
      if (role && city) {
        const combo =
          index.comboByKey.get(`${role.id}|${city.id}`) ?? {
            roleId: role.id,
            roleSlug: role.slug,
            roleName: role.name,
            cityId: city.id,
            cityName: city.name,
            country: city.country,
            jobs: 0,
            week: 0,
            companies: 0,
          };
        return { status: 200, html: comboPage(index, combo, data, siteUrl) };
      }
      return notFound();
    }
    return notFound();
  }

  if (parts[0] === "companies") {
    if (parts.length === 1) return { status: 200, html: companiesHub(index, siteUrl) };
    if (parts.length === 2) {
      const company = index.companyBySlug.get(parts[1]);
      if (!company || !company.slug) return notFound();
      return { status: 200, html: companyPage(index, company, data, siteUrl) };
    }
    return notFound();
  }

  return notFound();
}

/** True for paths that belong to the server-rendered SEO pages (and sitemap). */
export const isSeoRequest = (pathname) => isSeoPath(pathname) || pathname === "/sitemap.xml";

// ---------- Sitemap ----------

const escXml = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

function sitemapEntries(index) {
  const lastmod = (index.generatedAt ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10);
  const urls = [];
  const add = (path, changefreq, priority) => urls.push({ path, changefreq, priority, lastmod });

  add("/", "daily", "1.0");
  add("/map/", "daily", "0.9");
  add("/jobs/", "daily", "0.8");
  for (const c of index.cities) if (c.jobs >= MIN_CITY_JOBS) add(`/jobs/${c.id}/`, "daily", "0.8");
  for (const r of index.roles) if (r.jobs >= MIN_ROLE_JOBS) add(`/jobs/${r.slug}/`, "daily", "0.7");
  for (const c of index.combos) if (c.jobs >= MIN_COMBO_JOBS) add(`/jobs/${c.roleSlug}/${c.cityId}/`, "daily", "0.6");
  add("/companies/", "daily", "0.6");
  for (const c of index.companies) if (c.jobs >= MIN_COMPANY_JOBS && c.slug) add(`/companies/${c.slug}/`, "daily", "0.5");
  add("/privacy/", "yearly", "0.1");
  return urls;
}

/** Every indexable URL in the sitemap, for search engines that accept pushes (IndexNow). */
export function sitemapLocations(index, siteUrl) {
  return sitemapEntries(index).map((u) => `${siteUrl}${u.path}`);
}

export function renderSitemap(index, siteUrl) {
  const urls = sitemapEntries(index).map((u) => ({ ...u, loc: `${siteUrl}${u.path}` }));

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url>\n    <loc>${escXml(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
  )
  .join("\n")}
</urlset>
`;
}
