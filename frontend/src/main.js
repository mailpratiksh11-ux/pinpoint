import "./tokens.css";
import "./styles.css";
import { initTheme } from "./theme.js";
import { adSlot, fillAds, showCookieNotice } from "./ads.js";
import { canRefresh, fetchVersion, getMeta, requestRefresh, search } from "./api.js";
import { POPUP_LIMIT, createMap } from "./map.js";
import { saved, toggleSaved } from "./saved.js";
import { ago, companyHue, escapeHtml, experienceLabel, freshness, initials, postedMs, safeUrl } from "./format.js";
import {
  DEFAULT_RANGE,
  EXPERIENCE,
  PAGE_SIZE,
  RANGES,
  WORK_MODES,
  createState,
  readUrl,
  resetFilters,
  toQuery,
  writeUrl,
} from "./filters.js";

initTheme();
showCookieNotice(`${import.meta.env.BASE_URL}privacy/`);

const $ = (id) => document.getElementById(id);
const count = (n) => Number(n).toLocaleString();
const state = createState();

// What the page knows. `meta` changes only when the jobs are updated; the
// rest comes from each search answer.
let meta = null;
let citiesById = new Map();
let rolesById = new Map();
const companies = {}; // slug -> { name, offices }, filled from answers
let listed = []; // jobs currently in the list, in order
let listedById = new Map();
let total = 0;
let cityQuery = "";

const remember = (more) => Object.assign(companies, more ?? {});

const map = createMap($("map"), {
  onCompany(name) {
    $("search").value = name;
    update(() => (state.q = name));
    setView("list");
  },
  // A pin's popup asks for that company's roles in that city, under the current filters.
  async loadPin(company, city) {
    const answer = await search({ ...toQuery(state, saved), company, pinCity: city, offset: 0, limit: POPUP_LIMIT });
    remember(answer.companies);
    return { total: answer.total, jobs: answer.jobs };
  },
});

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

function renderFilters(counts) {
  renderOptions(
    $("range"),
    RANGES.map((r) => ({ id: r.id, label: r.label, selected: state.range === r.id, count: counts.range[r.id] ?? 0 })),
  );
  renderOptions(
    $("experience"),
    EXPERIENCE.map((b) => ({ id: b.id, label: b.label, selected: state.exp === b.id, count: counts.exp[b.id] ?? 0 })),
  );
  renderOptions(
    $("modes"),
    WORK_MODES.map((m) => ({ id: m.id, label: m.label, selected: state.modes.has(m.id), count: counts.modes[m.id] ?? 0 })),
    { multi: true },
  );
  renderRoleGroups(counts.roles);
  renderCityOptions();
  $("saved-count").textContent = saved.size ? `(${count(saved.size)})` : "";
  $("saved-only").checked = state.savedOnly;
}

// Groups the person opened stay open while the counts update.
const openGroups = new Set();

/** Role families under collapsible group headings, each group with an "All" option. */
function renderRoleGroups(roleCounts) {
  const groups = meta.roleGroups?.length ? meta.roleGroups : [{ id: "all", name: "Roles" }];
  $("roles").innerHTML = groups
    .map((g) => {
      const families = meta.roles.filter((r) => (r.group ?? "all") === g.id);
      if (!families.length) return "";
      const n = (id) => roleCounts[id] ?? 0;
      const groupTotal = families.reduce((sum, f) => sum + n(f.id), 0);
      const chosen = families.filter((f) => state.roles.has(f.id)).length;
      const all = chosen === families.length;
      const open = openGroups.has(g.id) || chosen > 0;
      const rows = [
        families.length > 1 ? { id: `group:${g.id}`, label: `All ${g.name.toLowerCase()}`, selected: all, count: groupTotal } : null,
        ...families.map((f) => ({ id: f.id, label: f.name, selected: state.roles.has(f.id), count: n(f.id) })),
      ].filter(Boolean);
      return `<details class="role-group" data-group="${escapeHtml(g.id)}" ${open ? "open" : ""}>
        <summary>
          <span class="label">${escapeHtml(g.name)}${chosen ? ` <span class="badge">${chosen}</span>` : ""}</span>
          <span class="count">${count(groupTotal)}</span>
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
    const families = meta.roles.filter((r) => r.group === id.slice(6)).map((r) => r.id);
    const all = families.every((f) => state.roles.has(f));
    for (const f of families) all ? state.roles.delete(f) : state.roles.add(f);
  } else if (state.roles.has(id)) {
    state.roles.delete(id);
  } else {
    state.roles.add(id);
  }
}

const WORK_MODE_LABELS = Object.fromEntries(WORK_MODES.map((m) => [m.id, m.label]));

/** A searchable checklist, so several cities can be shown at once. */
function renderCityOptions() {
  const q = cityQuery.trim().toLowerCase();
  // India first, then cities with the most jobs; "Search cities" narrows the list.
  const cities = [...meta.cities]
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.country.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        (b.country === "India") - (a.country === "India") ||
        b.jobs - a.jobs ||
        a.name.localeCompare(b.name),
    );

  const options = [];
  if (!q || "remote".includes(q)) {
    options.push({ id: "remote", label: "Remote", count: meta.remote, selected: state.cities.has("remote") });
  }
  for (const c of cities) {
    options.push({ id: c.id, label: c.name, count: c.jobs, selected: state.cities.has(c.id) });
  }
  if (!options.length) {
    $("cities").innerHTML = `<p class="hint">No city matches “${escapeHtml(cityQuery.trim())}”.</p>`;
    return;
  }
  // Keep the list where the person left it when a tick re-renders it.
  const top = $("cities").scrollTop;
  renderOptions($("cities"), options, { multi: true });
  $("cities").scrollTop = top;
}

// ---------- Active filters ----------

function activeFilters() {
  const list = [];
  if (state.range !== DEFAULT_RANGE) list.push({ key: "range", label: RANGES.find((r) => r.id === state.range).label });
  if (state.exp !== "any") list.push({ key: "exp", label: EXPERIENCE.find((b) => b.id === state.exp).label });
  for (const m of state.modes) list.push({ key: `mode:${m}`, label: WORK_MODE_LABELS[m] });
  // A fully chosen group shows as one tag ("Engineering"), not one per family.
  const covered = new Set();
  for (const g of meta.roleGroups ?? []) {
    const families = meta.roles.filter((r) => r.group === g.id).map((r) => r.id);
    if (families.length > 1 && families.every((f) => state.roles.has(f))) {
      list.push({ key: `group:${g.id}`, label: g.name });
      for (const f of families) covered.add(f);
    }
  }
  for (const r of state.roles) if (!covered.has(r)) list.push({ key: `role:${r}`, label: rolesById.get(r)?.name ?? r });
  for (const c of state.cities) {
    list.push({ key: `city:${c}`, label: c === "remote" ? "Remote" : (citiesById.get(c)?.name ?? c) });
  }
  if (state.savedOnly) list.push({ key: "saved", label: "Saved jobs" });
  if (state.q) list.push({ key: "q", label: `“${state.q}”` });
  return list;
}

function clearFilter(key) {
  if (key === "range") state.range = DEFAULT_RANGE;
  else if (key === "exp") state.exp = "any";
  else if (key.startsWith("role:")) state.roles.delete(key.slice(5));
  else if (key.startsWith("group:")) for (const r of meta.roles) if (r.group === key.slice(6)) state.roles.delete(r.id);
  else if (key.startsWith("mode:")) state.modes.delete(key.slice(5));
  else if (key.startsWith("city:")) state.cities.delete(key.slice(5));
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
  const company = companies[job.company]?.name ?? job.company;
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
        ${job.workMode ? `<span class="chip mode">${escapeHtml(WORK_MODE_LABELS[job.workMode] ?? job.workMode)}</span>` : ""}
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

/** Show a page of jobs: replacing the list, or appending for "Show more". */
function renderList(jobs, { append = false } = {}) {
  const range = RANGES.find((r) => r.id === state.range);
  // Name the chosen city (or how many) in the heading, so the view says where it is.
  const place =
    state.cities.size === 1
      ? state.cities.has("remote")
        ? "Remote"
        : citiesById.get([...state.cities][0])?.name
      : state.cities.size > 1
        ? `${state.cities.size} cities`
        : null;
  const heading = `${count(total)} ${total === 1 ? "job" : "jobs"}${place ? ` in ${escapeHtml(place)}` : ""}`;
  $("results-title").innerHTML = `<span class="results-count">${heading}</span>${range.title ? `<span class="results-when">${range.title}</span>` : ""}`;

  if (!append) {
    listed = [];
    listedById = new Map();
  }
  for (const job of jobs) {
    listed.push(job);
    listedById.set(job.id, job);
  }

  if (!listed.length) {
    const hint =
      state.savedOnly && !saved.size
        ? "You haven't saved any jobs yet. Use the bookmark on a job to save it."
        : "No jobs match these filters. Try a longer date range, another experience level or fewer roles.";
    $("jobs").innerHTML = `<li class="empty"><p>${hint}</p>${activeFilters().length ? `<button type="button" class="button ghost" data-clear-all>Clear all filters</button>` : ""}</li>`;
  } else {
    const rows = jobs.map(jobCard);
    // Labelled ads after the 10th and 30th job of the first page, when AdSense is set up.
    if (!append && adSlot("list")) {
      for (const at of [30, 10]) if (rows.length > at) rows.splice(at, 0, `<li class="job-ad" data-ad></li>`);
    }
    if (append) $("jobs").insertAdjacentHTML("beforeend", rows.join(""));
    else $("jobs").innerHTML = rows.join("");
    for (const holder of $("jobs").querySelectorAll("li[data-ad]:empty")) holder.append(adSlot("list"));
    fillAds($("jobs"));
  }
  const left = total - listed.length;
  $("more").hidden = left <= 0;
  $("more").textContent = `Show ${count(Math.min(PAGE_SIZE, left))} more jobs`;
}

function renderStats() {
  const failed = meta.errors?.length ?? 0;
  $("stats").innerHTML =
    `<strong>${count(meta.jobs)}</strong> roles at <strong>${count(meta.companies)}</strong> companies, ` +
    `updated ${escapeHtml(ago(Date.parse(meta.generatedAt)))}`;
  $("stats").title = failed ? `${failed} job boards could not be read:\n${meta.errors.map((e) => `${e.company}: ${e.error}`).join("\n")}` : "";
}

// ---------- Search and update ----------

let searchSeq = 0;
const resultsPane = document.querySelector(".results");

/** Ask for the current filters and draw the answer. Older answers that arrive late are ignored. */
async function render() {
  const mine = ++searchSeq;
  resultsPane.classList.add("is-updating");
  try {
    const answer = await search({ ...toQuery(state, saved), offset: 0, limit: PAGE_SIZE, pins: true });
    if (mine !== searchSeq) return;
    remember(answer.companies);
    total = answer.total;
    renderFilters(answer.counts);
    renderActive();
    renderList(answer.jobs);
    map.render(answer.pins, companies, citiesById);
  } catch (error) {
    if (mine !== searchSeq) return;
    if (error.retry) {
      setTimeout(render, 5_000);
      return;
    }
    $("jobs").innerHTML = `<li class="empty"><p>${escapeHtml(error.message)}</p><button type="button" class="button ghost" data-retry>Try again</button></li>`;
  } finally {
    if (mine === searchSeq) resultsPane.classList.remove("is-updating");
  }
}

async function showMore() {
  $("more").disabled = true;
  try {
    const answer = await search({ ...toQuery(state, saved), offset: listed.length, limit: PAGE_SIZE });
    remember(answer.companies);
    total = answer.total;
    renderList(answer.jobs, { append: true });
  } finally {
    $("more").disabled = false;
  }
}

function update(change) {
  change();
  writeUrl(state);
  syncInputs();
  render();
}

function syncInputs() {
  $("sort").value = state.sort;
  if ($("search").value !== state.q) $("search").value = state.q;
}

/** The city centres of the selected cities, for zooming the map. */
const chosenCities = () => [...state.cities].map((id) => citiesById.get(id)).filter(Boolean);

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
  $("cities").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]");
    if (!b) return;
    const id = b.dataset.id;
    update(() => (state.cities.has(id) ? state.cities.delete(id) : state.cities.add(id)));
    map.fitCities(chosenCities());
  });
  $("city-search").addEventListener("input", (e) => {
    cityQuery = e.target.value;
    renderCityOptions();
  });
  $("saved-only").addEventListener("change", (e) => update(() => (state.savedOnly = e.target.checked)));
  $("sort").addEventListener("change", (e) => update(() => (state.sort = e.target.value)));

  let timer;
  $("search").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => update(() => (state.q = e.target.value.trim())), 200);
  });

  const clearAll = () => {
    cityQuery = "";
    $("city-search").value = "";
    update(() => resetFilters(state));
  };
  $("clear").addEventListener("click", clearAll);
  $("active").addEventListener("click", (e) => {
    const b = e.target.closest("[data-clear]");
    if (b) update(() => clearFilter(b.dataset.clear));
  });

  $("more").addEventListener("click", showMore);

  $("jobs").addEventListener("click", (e) => {
    if (e.target.closest("[data-clear-all]")) return clearAll();
    if (e.target.closest("[data-retry]")) return render();
    const card = e.target.closest(".job");
    if (!card) return;
    const job = listedById.get(card.dataset.id);
    if (!job) return;
    if (e.target.closest("[data-locate]")) {
      setView("map");
      map.locate(job, state.cities);
    } else if (e.target.closest("[data-save]")) {
      toggleSaved(job.id);
      if (state.savedOnly) render();
      else {
        card.outerHTML = jobCard(job);
        $("saved-count").textContent = saved.size ? `(${count(saved.size)})` : "";
      }
    }
  });

  $("jobs").addEventListener("mouseover", (e) => {
    const card = e.target.closest(".job");
    map.highlight(card ? listedById.get(card.dataset.id) : null, state.cities);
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

  // The fetch runs on the server in the background; this page swaps in the
  // new jobs by itself when it finishes, so nobody waits on the button.
  $("refresh").addEventListener("click", async () => {
    const button = $("refresh");
    const label = $("refresh-label");
    button.disabled = true;
    try {
      const result = await requestRefresh();
      label.textContent = result.skipped ? "Already up to date" : "Updating in the background…";
      if (!result.skipped) checkOftenForAWhile();
    } catch (error) {
      label.textContent = "Couldn't start an update";
      button.title = error.message;
    } finally {
      setTimeout(() => {
        button.disabled = false;
        label.textContent = "Fetch latest jobs";
      }, 5000);
    }
  });
}

// ---------- Start, and later updates ----------

function showLoading() {
  $("jobs").innerHTML = Array.from(
    { length: 6 },
    () => `<li class="job skeleton" aria-hidden="true"><span class="avatar"></span><div class="job-main"><span class="bar"></span><span class="bar short"></span></div></li>`,
  ).join("");
}

let firstLoad = true;
async function load() {
  meta = await getMeta();
  citiesById = new Map(meta.cities.map((c) => [c.id, c]));
  rolesById = new Map(meta.roles.map((r) => [r.id, r]));
  const initial = firstLoad;
  if (firstLoad) {
    readUrl(state, meta);
    firstLoad = false;
  }
  renderCityOptions();
  syncInputs();
  renderStats();
  await render();
  // Fit after the first answer and layout, so a shared link frames its cities
  // even when the map pane was still being sized.
  if (initial) requestAnimationFrame(() => map.fitCities(chosenCities()));
}

// When the server finishes a newer fetch, load it in place, keeping the
// person's filters, search and position. Checked every 2 minutes, and when
// the tab comes back into view.
const UPDATE_CHECK_MS = 120_000;
async function checkForUpdate() {
  if (document.hidden || !meta) return;
  try {
    const latest = await fetchVersion();
    if (latest && latest !== meta.generatedAt) await load();
  } catch {
    // Offline or busy: try again next time.
  }
}

let fastChecks = null;
/** After "Fetch latest jobs", look every 15 seconds for up to 10 minutes. */
function checkOftenForAWhile() {
  clearInterval(fastChecks);
  let left = 40;
  fastChecks = setInterval(() => {
    if (--left <= 0) clearInterval(fastChecks);
    checkForUpdate();
  }, 15_000);
}

let watching = false;
function watchForUpdates() {
  if (watching) return;
  watching = true;
  setInterval(checkForUpdate, UPDATE_CHECK_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkForUpdate();
  });
}

// The server nearly always has jobs. If it has none yet (a fresh start),
// keep the loading placeholders and quietly try again.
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

// A static site is refreshed on a schedule, so it has no fetch button.
$("refresh").hidden = !canRefresh;
bindEvents();
showLoading();
start();
