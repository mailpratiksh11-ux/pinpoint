import "./tokens.css";
import "./styles.css";
import { initTheme } from "./theme.js";
import { adSlot, fillAds, showCookieNotice } from "./ads.js";

initTheme();
showCookieNotice(`${import.meta.env.BASE_URL}privacy/`);
import { canRefresh, fetchJobs, fetchVersion, requestRefresh } from "./api.js";
import { createMap } from "./map.js";
import { saved, toggleSaved } from "./saved.js";
import {
  ago,
  companyHue,
  escapeHtml,
  experienceLabel,
  freshness,
  initials,
  postedMs,
  safeUrl,
} from "./format.js";
import {
  DEFAULT_RANGE,
  EXPERIENCE,
  RANGES,
  WORK_MODES,
  workModeOf,
  createState,
  filterJobs,
  matchesExperience,
  readUrl,
  resetFilters,
  sortJobs,
  writeUrl,
} from "./filters.js";

const PAGE = 50;
const $ = (id) => document.getElementById(id);
const state = createState();
let data = null;
let citiesById = new Map();
let rolesById = new Map();

const map = createMap($("map"), {
  onCompany(name) {
    $("search").value = name;
    update(() => (state.q = name));
    setView("list");
  },
});

const count = (n) => n.toLocaleString();

// ---------- Filters column ----------

/** A list of option buttons; each shows how many jobs it would give. */
function renderOptions(container, options, { multi = false } = {}) {
  container.innerHTML = options
    .map(
      (o) => `<button type="button" class="option${multi ? " multi" : ""}" data-id="${escapeHtml(o.id)}"
        aria-pressed="${o.selected}" ${o.count === 0 && !o.selected ? "disabled" : ""}>
        <span class="mark" aria-hidden="true"></span>
        <span class="label">${escapeHtml(o.label)}</span>
        <span class="count">${count(o.count)}</span>
      </button>`,
    )
    .join("");
}

function renderFilters() {
  const byRange = filterJobs(data, state, saved, "range");
  renderOptions(
    $("range"),
    RANGES.map((r) => {
      const since = r.since();
      return {
        id: r.id,
        label: r.label,
        selected: state.range === r.id,
        count: r.id === "any" ? byRange.length : byRange.filter((j) => postedMs(j) >= since).length,
      };
    }),
  );

  const byExp = filterJobs(data, state, saved, "exp");
  renderOptions(
    $("experience"),
    EXPERIENCE.map((b) => ({
      id: b.id,
      label: b.label,
      selected: state.exp === b.id,
      count: byExp.filter((j) => matchesExperience(j, b.id)).length,
    })),
  );

  const byMode = filterJobs(data, state, saved, "modes");
  renderOptions(
    $("modes"),
    WORK_MODES.map((m) => ({
      id: m.id,
      label: m.label,
      selected: state.modes.has(m.id),
      count: byMode.filter((j) => workModeOf(j) === m.id).length,
    })),
    { multi: true },
  );

  renderRoleGroups(filterJobs(data, state, saved, "roles"));

  $("saved-count").textContent = saved.size ? `(${count(saved.size)})` : "";
  $("saved-only").checked = state.savedOnly;
}

// Groups the person opened stay open while the counts update.
const openGroups = new Set();

/** Role families under collapsible group headings, each group with an "All" option. */
function renderRoleGroups(pool) {
  const counts = new Map();
  for (const j of pool) counts.set(j.role, (counts.get(j.role) ?? 0) + 1);
  const groups = data.roleGroups ?? [{ id: "all", name: "Roles" }];
  $("roles").innerHTML = groups
    .map((g) => {
      const families = data.roles.filter((r) => (r.group ?? "all") === g.id);
      if (!families.length) return "";
      const total = families.reduce((n, f) => n + (counts.get(f.id) ?? 0), 0);
      const chosen = families.filter((f) => state.roles.has(f.id)).length;
      const all = chosen === families.length;
      const open = openGroups.has(g.id) || chosen > 0;
      const rows = [
        families.length > 1
          ? { id: `group:${g.id}`, label: `All ${g.name.toLowerCase()}`, selected: all, count: total }
          : null,
        ...families.map((f) => ({ id: f.id, label: f.name, selected: state.roles.has(f.id), count: counts.get(f.id) ?? 0 })),
      ].filter(Boolean);
      return `<details class="role-group" data-group="${escapeHtml(g.id)}" ${open ? "open" : ""}>
        <summary>
          <span class="label">${escapeHtml(g.name)}${chosen ? ` <span class="badge">${chosen}</span>` : ""}</span>
          <span class="count">${count(total)}</span>
        </summary>
        <div class="options">${rows
          .map(
            (o) => `<button type="button" class="option multi${o.id.startsWith("group:") ? " all" : ""}" data-id="${escapeHtml(o.id)}"
              aria-pressed="${o.selected}" ${o.count === 0 && !o.selected ? "disabled" : ""}>
              <span class="mark" aria-hidden="true"></span>
              <span class="label">${escapeHtml(o.label)}</span>
              <span class="count">${count(o.count)}</span>
            </button>`,
          )
          .join("")}</div>
      </details>`;
    })
    .join("");
}

function toggleRole(id) {
  if (id.startsWith("group:")) {
    const families = data.roles.filter((r) => r.group === id.slice(6)).map((r) => r.id);
    const all = families.every((f) => state.roles.has(f));
    for (const f of families) all ? state.roles.delete(f) : state.roles.add(f);
  } else if (state.roles.has(id)) {
    state.roles.delete(id);
  } else {
    state.roles.add(id);
  }
}

const WORK_MODE_LABELS = Object.fromEntries(WORK_MODES.map((m) => [m.id, m.label]));

function renderCityOptions() {
  const totals = new Map();
  let remote = 0;
  for (const j of data.jobs) {
    for (const c of j.cities) totals.set(c, (totals.get(c) ?? 0) + 1);
    if (j.remote) remote++;
  }
  const groups = new Map();
  for (const c of [...data.cities].sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0))) {
    if (!groups.has(c.country)) groups.set(c.country, []);
    groups.get(c.country).push(c);
  }
  // India first, then countries by how many jobs they have.
  const countries = [...groups.keys()].sort((a, b) => (a === "India" ? -1 : b === "India" ? 1 : 0));
  $("city").innerHTML =
    `<option value="all">All cities</option>` +
    (remote ? `<option value="remote">Remote (${count(remote)})</option>` : "") +
    countries
      .map(
        (country) =>
          `<optgroup label="${escapeHtml(country)}">${groups
            .get(country)
            .map((c) => `<option value="${c.id}">${escapeHtml(c.name)} (${count(totals.get(c.id) ?? 0)})</option>`)
            .join("")}</optgroup>`,
      )
      .join("");
  $("city").value = state.city;
}

// ---------- Active filters ----------

function activeFilters() {
  const list = [];
  if (state.range !== DEFAULT_RANGE) list.push({ key: "range", label: RANGES.find((r) => r.id === state.range).label });
  if (state.exp !== "any") list.push({ key: "exp", label: EXPERIENCE.find((b) => b.id === state.exp).label });
  for (const m of state.modes) list.push({ key: `mode:${m}`, label: WORK_MODE_LABELS[m] });
  // A fully chosen group shows as one tag ("Engineering"), not one per family.
  const covered = new Set();
  for (const g of data.roleGroups ?? []) {
    const families = data.roles.filter((r) => r.group === g.id).map((r) => r.id);
    if (families.length > 1 && families.every((f) => state.roles.has(f))) {
      list.push({ key: `group:${g.id}`, label: g.name });
      for (const f of families) covered.add(f);
    }
  }
  for (const r of state.roles) if (!covered.has(r)) list.push({ key: `role:${r}`, label: rolesById.get(r)?.name ?? r });
  if (state.city !== "all") list.push({ key: "city", label: state.city === "remote" ? "Remote" : citiesById.get(state.city)?.name });
  if (state.savedOnly) list.push({ key: "saved", label: "Saved jobs" });
  if (state.q) list.push({ key: "q", label: `“${state.q}”` });
  return list;
}

function clearFilter(key) {
  if (key === "range") state.range = DEFAULT_RANGE;
  else if (key === "exp") state.exp = "any";
  else if (key.startsWith("role:")) state.roles.delete(key.slice(5));
  else if (key.startsWith("group:")) for (const r of data.roles) if (r.group === key.slice(6)) state.roles.delete(r.id);
  else if (key.startsWith("mode:")) state.modes.delete(key.slice(5));
  else if (key === "city") state.city = "all";
  else if (key === "saved") state.savedOnly = false;
  else if (key === "q") state.q = "";
}

function renderActive() {
  const list = activeFilters();
  $("active").innerHTML = list
    .map(
      (f) => `<button type="button" class="tag" data-clear="${escapeHtml(f.key)}" aria-label="Remove filter ${escapeHtml(f.label)}">
        ${escapeHtml(f.label)}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg></button>`,
    )
    .join("");
  $("active").hidden = list.length === 0;
  // The date range is always set, so it isn't counted unless changed.
  $("clear").hidden = list.length === 0;
  $("filter-count").hidden = list.length === 0;
  $("filter-count").textContent = list.length;
}

// ---------- Job list ----------

function jobLocation(job) {
  const names = job.cities.map((c) => citiesById.get(c)?.name).filter(Boolean);
  if (job.remote) names.push("Remote");
  return names.length ? names.join(", ") : job.location || "Location not listed";
}

function jobCard(job) {
  const company = data.companies[job.company]?.name ?? job.company;
  const ms = postedMs(job);
  const fresh = freshness(ms);
  const exp = experienceLabel(job);
  const isSaved = saved.has(job.id);
  const hue = companyHue(job.company);
  return `<li class="job" data-id="${escapeHtml(job.id)}">
    <span class="avatar" style="--hue:${hue}" aria-hidden="true">${escapeHtml(initials(company))}</span>
    <div class="job-main">
      <a class="job-title" href="${escapeHtml(safeUrl(job.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(job.title)}</a>
      <p class="job-company">${escapeHtml(company)} <span class="job-place">in ${escapeHtml(jobLocation(job))}</span></p>
      <div class="job-tags">
        ${fresh === 0 ? `<span class="chip new">New today</span>` : ""}
        ${exp ? `<span class="chip${exp.estimated ? " estimated" : ""}" title="${exp.title}">${escapeHtml(exp.text)}${exp.estimated ? " (est.)" : ""}</span>` : ""}
        ${job.workMode ? `<span class="chip mode">${escapeHtml(WORK_MODE_LABELS[job.workMode])}</span>` : ""}
        <span class="chip quiet">${escapeHtml(rolesById.get(job.role)?.name ?? "Other")}</span>
      </div>
    </div>
    <div class="job-side">
      <time datetime="${escapeHtml(job.postedAt ?? "")}"><i class="dot f${fresh}" aria-hidden="true"></i>${ago(ms)}</time>
      <div class="job-actions">
        ${job.cities.length ? `<button type="button" class="icon-button" data-locate aria-label="Show ${escapeHtml(company)} on the map" title="Show on map">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5c-3 0-5.3 2.3-5.3 5.2 0 3.8 5.3 9.8 5.3 9.8s5.3-6 5.3-9.8c0-2.9-2.3-5.2-5.3-5.2Z"/><circle cx="10" cy="7.8" r="1.9"/></svg>
        </button>` : ""}
        <button type="button" class="icon-button save" data-save aria-pressed="${isSaved}" aria-label="${isSaved ? "Remove from saved jobs" : "Save job"}" title="${isSaved ? "Saved" : "Save"}">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 3h9v14l-4.5-3.2L5.5 17Z"/></svg>
        </button>
      </div>
    </div>
  </li>`;
}

function renderList(jobs) {
  const range = RANGES.find((r) => r.id === state.range);
  $("results-title").textContent = `${count(jobs.length)} ${jobs.length === 1 ? "job" : "jobs"} ${range.title}`.trim();

  const sorted = sortJobs(jobs, state.sort, data);
  const page = sorted.slice(0, state.shown);
  if (!page.length) {
    const hint = state.savedOnly && !saved.size ? "You haven't saved any jobs yet. Use the bookmark on a job to save it." : "No jobs match these filters. Try a longer date range, another experience level or fewer roles.";
    $("jobs").innerHTML = `<li class="empty"><p>${hint}</p>${activeFilters().length ? `<button type="button" class="button ghost" data-clear-all>Clear all filters</button>` : ""}</li>`;
  } else {
    // Labelled ads after the 10th and 30th job, when AdSense is set up.
    const rows = page.map(jobCard);
    if (adSlot("list")) {
      for (const at of [30, 10]) if (rows.length > at) rows.splice(at, 0, `<li class="job-ad" data-ad></li>`);
    }
    $("jobs").innerHTML = rows.join("");
    for (const holder of $("jobs").querySelectorAll("li[data-ad]")) holder.append(adSlot("list"));
    fillAds($("jobs"));
  }
  const left = sorted.length - state.shown;
  $("more").hidden = left <= 0;
  $("more").textContent = `Show ${count(Math.min(PAGE, left))} more jobs`;
}

function renderStats() {
  const companies = new Set(data.jobs.map((j) => j.company)).size;
  const failed = data.errors?.length ?? 0;
  $("stats").innerHTML =
    `<strong>${count(data.jobs.length)}</strong> roles at <strong>${count(companies)}</strong> companies, ` +
    `updated ${escapeHtml(ago(Date.parse(data.generatedAt)))}`;
  $("stats").title = failed ? `${failed} job boards could not be read:\n${data.errors.map((e) => `${e.company}: ${e.error}`).join("\n")}` : "";
}

// ---------- Render and update ----------

function render() {
  const jobs = filterJobs(data, state, saved);
  renderFilters();
  renderActive();
  renderList(jobs);
  map.render(data, jobs, state.city);
}

function update(change) {
  change();
  state.shown = PAGE;
  writeUrl(state);
  syncInputs();
  render();
}

function syncInputs() {
  $("city").value = state.city;
  $("sort").value = state.sort;
  if ($("search").value !== state.q) $("search").value = state.q;
}

// ---------- Layout: filters drawer and mobile tabs ----------

function setFiltersOpen(open) {
  document.body.classList.toggle("filters-open", open);
  $("scrim").hidden = !open;
  if (open) $("filters").querySelector("button, select, input")?.focus();
}

function setView(view) {
  document.body.dataset.view = view;
  for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-pressed", b.dataset.view === view);
  if (view === "map") requestAnimationFrame(map.resize);
}

// ---------- Events ----------

function bindEvents() {
  $("range").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]");
    if (b) update(() => (state.range = b.dataset.id));
  });
  $("experience").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]");
    if (b) update(() => (state.exp = b.dataset.id));
  });
  $("roles").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (b) update(() => toggleRole(b.dataset.id));
  });
  // Remember which groups are open; toggle events don't bubble, so capture them.
  $("roles").addEventListener(
    "toggle",
    (e) => {
      const g = e.target.dataset?.group;
      if (g) e.target.open ? openGroups.add(g) : openGroups.delete(g);
    },
    true,
  );
  $("modes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]");
    if (!b) return;
    const id = b.dataset.id;
    update(() => (state.modes.has(id) ? state.modes.delete(id) : state.modes.add(id)));
  });
  $("city").addEventListener("change", (e) => {
    update(() => (state.city = e.target.value));
    map.flyToCity(citiesById.get(state.city));
  });
  $("saved-only").addEventListener("change", (e) => update(() => (state.savedOnly = e.target.checked)));
  $("sort").addEventListener("change", (e) => update(() => (state.sort = e.target.value)));

  let timer;
  $("search").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => update(() => (state.q = e.target.value.trim())), 150);
  });

  const clearAll = () => update(() => resetFilters(state));
  $("clear").addEventListener("click", clearAll);
  $("active").addEventListener("click", (e) => {
    const b = e.target.closest("[data-clear]");
    if (b) update(() => clearFilter(b.dataset.clear));
  });

  $("more").addEventListener("click", () => {
    state.shown += PAGE;
    renderList(filterJobs(data, state, saved));
  });

  $("jobs").addEventListener("click", (e) => {
    if (e.target.closest("[data-clear-all]")) return clearAll();
    const card = e.target.closest(".job");
    if (!card) return;
    const job = data.jobs.find((j) => j.id === card.dataset.id);
    if (e.target.closest("[data-locate]")) {
      setView("map");
      map.locate(job, state.city);
    } else if (e.target.closest("[data-save]")) {
      toggleSaved(job.id);
      if (state.savedOnly) render();
      else {
        card.outerHTML = jobCard(job);
        renderFilters();
      }
    }
  });

  $("jobs").addEventListener("mouseover", (e) => {
    const card = e.target.closest(".job");
    map.highlight(card ? data.jobs.find((j) => j.id === card.dataset.id) : null, state.city);
  });
  $("jobs").addEventListener("mouseleave", () => map.highlight(null));

  $("open-filters").addEventListener("click", () => setFiltersOpen(true));
  $("close-filters").addEventListener("click", () => setFiltersOpen(false));
  $("show-results").addEventListener("click", () => setFiltersOpen(false));
  $("scrim").addEventListener("click", () => setFiltersOpen(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.body.classList.contains("filters-open")) setFiltersOpen(false);
  });

  for (const b of document.querySelectorAll(".tabs button")) b.addEventListener("click", () => setView(b.dataset.view));

  $("refresh").addEventListener("click", async () => {
    const button = $("refresh");
    button.disabled = true;
    button.textContent = "Fetching jobs…";
    try {
      const result = await requestRefresh();
      await load();
      button.textContent = result.skipped ? "Already up to date" : "Fetch latest jobs";
    } catch (error) {
      button.textContent = "Fetch failed, try again";
      button.title = error.message;
    } finally {
      button.disabled = false;
      setTimeout(() => (button.textContent = "Fetch latest jobs"), 4000);
    }
  });
}

// ---------- Start ----------

function showLoading() {
  $("jobs").innerHTML = Array.from({ length: 6 }, () => `<li class="job skeleton" aria-hidden="true"><span class="avatar"></span><div class="job-main"><span class="bar"></span><span class="bar short"></span></div></li>`).join("");
}

let firstLoad = true;
async function load() {
  data = await fetchJobs();
  citiesById = new Map(data.cities.map((c) => [c.id, c]));
  rolesById = new Map(data.roles.map((r) => [r.id, r]));
  renderCityOptions();
  renderStats();
  if (firstLoad) {
    readUrl(state, data);
    syncInputs();
    map.setCity(citiesById.get(state.city));
    firstLoad = false;
  }
  render();
}

// A static site is refreshed on a schedule, so it has no fetch button.
$("refresh").hidden = !canRefresh;
bindEvents();
showLoading();
// The server nearly always has jobs to show. If it has none yet (a fresh
// start), keep the loading placeholders and quietly try again.
function start() {
  load()
    .then(watchForUpdates)
    .catch((error) => {
      if (error.retry) {
        setTimeout(start, 5_000);
        return;
      }
      $("stats").textContent = "";
      $("results-title").textContent = "Jobs could not be loaded";
      $("jobs").innerHTML = `<li class="empty"><p>${escapeHtml(error.message)}</p><button type="button" class="button ghost" onclick="location.reload()">Try again</button></li>`;
    });
}

// When the server finishes a newer fetch, load it in place, keeping the
// person's filters, search and position. Checked every 2 minutes, and when
// the tab comes back into view.
const UPDATE_CHECK_MS = 120_000;
let watching = false;
function watchForUpdates() {
  if (watching) return;
  watching = true;
  const check = async () => {
    if (document.hidden || !data) return;
    try {
      const latest = await fetchVersion();
      if (latest && latest !== data.generatedAt) await load();
    } catch {
      // Offline or the server is busy: try again next time.
    }
  };
  setInterval(check, UPDATE_CHECK_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) check();
  });
}

start();
