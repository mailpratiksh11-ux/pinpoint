import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { requestRefresh, search } from "../api.js";
import { POPUP_LIMIT } from "../map.js";
import { DEFAULT_RANGE, toQuery } from "../filters.js";
import { activeFilters } from "../filterLabels.js";
import { useMeta } from "../hooks/useMeta.js";
import { useFilters } from "../hooks/useFilters.js";
import { useSearch } from "../hooks/useSearch.js";
import { useSavedJobs } from "../hooks/useSavedJobs.js";
import { useMapController } from "../hooks/useMapController.js";
import { useUpdateWatcher } from "../hooks/useUpdateWatcher.js";
import { useDebouncedValue } from "../hooks/useDebouncedValue.js";
import { showCookieNotice } from "../ads.js";
import Topbar from "../components/map/Topbar.jsx";
import Tabs from "../components/map/Tabs.jsx";
import FiltersPanel from "../components/map/FiltersPanel.jsx";
import ResultsPane from "../components/map/ResultsPane.jsx";
import MapPane from "../components/map/MapPane.jsx";

const REFRESH_LABEL = "Fetch latest jobs";

export default function MapPage() {
  const { meta, error: metaError, reload } = useMeta();
  const { filters, dispatch, hydrated } = useFilters(meta);
  const { ids: savedIds, toggle: toggleSavedJob } = useSavedJobs();

  const [view, setView] = useState("list");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState("");
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get("q") ?? "");
  const [refreshLabel, setRefreshLabel] = useState(REFRESH_LABEL);
  const [refreshDisabled, setRefreshDisabled] = useState(false);
  const [locateJob, setLocateJob] = useState(null);
  const locatingRef = useRef(false);
  const locateFromListRef = useRef(false);
  const openerRef = useRef(null);

  const debouncedQuery = useDebouncedValue(query, 200);

  // The search box writes into the filters once typing pauses.
  useEffect(() => {
    if (!hydrated) return;
    const next = debouncedQuery.trim();
    if (next !== filters.q) dispatch({ type: "patch", patch: { q: next } });
  }, [debouncedQuery, hydrated, filters.q, dispatch]);

  const citiesById = useMemo(() => new Map((meta?.cities ?? []).map((city) => [city.id, city])), [meta]);
  const rolesById = useMemo(() => new Map((meta?.roles ?? []).map((role) => [role.id, role])), [meta]);
  const tags = useMemo(() => activeFilters(filters, meta, rolesById, citiesById), [filters, meta, rolesById, citiesById]);

  const filtersRef = useRef(filters);
  const savedRef = useRef(savedIds);
  filtersRef.current = filters;
  savedRef.current = savedIds;

  const onCompany = useCallback(
    (name) => {
      setQuery(name);
      dispatch({ type: "patch", patch: { q: name } });
      setView("list");
    },
    [dispatch],
  );

  // A pin's popup asks for that company's roles in that city, under the current filters.
  const loadPin = useCallback(async (company, city) => {
    const answer = await search({
      ...toQuery(filtersRef.current, savedRef.current),
      company,
      pinCity: city,
      offset: 0,
      limit: POPUP_LIMIT,
    });
    return { total: answer.total, jobs: answer.jobs };
  }, []);

  const { containerRef, controller } = useMapController({ onCompany, loadPin });
  const { pollFast } = useUpdateWatcher({ generatedAt: meta?.generatedAt, onNewVersion: reload });

  const result = useSearch({ meta, filters, saved: savedIds, enabled: Boolean(meta) && hydrated });
  const { status, runId, total, counts, jobs, pins, companies, loadMore, retry } = result;

  useEffect(() => {
    if (!meta) return;
    controller.current?.render(pins, companies, citiesById);
  }, [meta, runId, pins, companies, citiesById]);

  // Fit after the first answer, so a shared link frames its cities.
  const fitted = useRef(false);
  useEffect(() => {
    if (!runId || !meta || fitted.current) return;
    fitted.current = true;
    const chosen = filtersRef.current.cities.map((id) => citiesById.get(id)).filter(Boolean);
    requestAnimationFrame(() => controller.current?.fitCities(chosen));
  }, [runId, meta, citiesById]);

  useEffect(() => {
    document.body.dataset.view = view;
    if (view !== "map") return;
    const id = requestAnimationFrame(() => {
      controller.current?.resize();
      if (locatingRef.current) return;
      // On phones the map was hidden while the filters were chosen, so frame them now.
      const chosen = filtersRef.current.cities.map((city) => citiesById.get(city)).filter(Boolean);
      if (chosen.length) controller.current?.fitCities(chosen);
      else controller.current?.fitIndia();
    });
    return () => cancelAnimationFrame(id);
  }, [view, controller, citiesById]);

  // Below 1180px the filters are a modal drawer (see styles.css).
  const [drawer, setDrawer] = useState(() => matchMedia("(max-width: 1180px)").matches);
  useEffect(() => {
    const query = matchMedia("(max-width: 1180px)");
    const onChange = () => {
      setDrawer(query.matches);
      if (!query.matches) setFiltersOpen(false);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const openFilters = () => {
    openerRef.current = document.activeElement;
    setFiltersOpen(true);
  };

  // Focus moves into the drawer, Tab stays inside it, and Escape or closing
  // returns focus to the button that opened it.
  useEffect(() => {
    document.body.classList.toggle("filters-open", filtersOpen);
    if (!filtersOpen) return;

    const panel = document.getElementById("filters");
    if (!panel) return;
    const focusable = () =>
      [
        ...panel.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.getClientRects().length > 0);

    panel.focus({ preventScroll: true });
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setFiltersOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = panel.contains(document.activeElement);
      if (event.shiftKey && (!inside || document.activeElement === panel || document.activeElement === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener?.isConnected) opener.focus();
    };
  }, [filtersOpen]);

  useEffect(() => {
    showCookieNotice(`${import.meta.env.BASE_URL}privacy/`);
  }, []);

  useEffect(() => {
    if (!locateJob) return;
    const id = requestAnimationFrame(() => {
      controller.current?.resize();
      controller.current?.locate(locateJob, filtersRef.current.cities);
      locatingRef.current = false;
      setLocateJob(null);
      // The button that asked lives in the list, which phones hide in map view.
      if (locateFromListRef.current) {
        locateFromListRef.current = false;
        requestAnimationFrame(() => document.getElementById("map")?.focus({ preventScroll: true }));
      }
    });
    return () => cancelAnimationFrame(id);
  }, [locateJob, controller]);

  const clearTag = (key) => {
    if (key === "range") dispatch({ type: "patch", patch: { range: DEFAULT_RANGE } });
    else if (key === "exp") dispatch({ type: "patch", patch: { exp: [] } });
    else if (key.startsWith("exp:")) dispatch({ type: "remove", key: "exp", value: key.slice(4) });
    else if (key.startsWith("role:")) dispatch({ type: "remove", key: "roles", value: key.slice(5) });
    else if (key.startsWith("group:")) {
      const group = key.slice(6);
      dispatch({ type: "roles", roles: filters.roles.filter((id) => !meta.roles.some((role) => role.id === id && role.group === group)) });
    } else if (key.startsWith("mode:")) dispatch({ type: "remove", key: "modes", value: key.slice(5) });
    else if (key.startsWith("city:")) dispatch({ type: "remove", key: "cities", value: key.slice(5) });
    else if (key === "saved") dispatch({ type: "patch", patch: { savedOnly: false } });
    else if (key === "q") {
      setQuery("");
      dispatch({ type: "patch", patch: { q: "" } });
    }
  };

  const clearAll = () => {
    setQuery("");
    setCityQuery("");
    dispatch({ type: "clear" });
  };

  const toggleCity = (id) => {
    const next = filters.cities.includes(id) ? filters.cities.filter((city) => city !== id) : [...filters.cities, id];
    dispatch({ type: "patch", patch: { cities: next } });
    const chosen = next.map((city) => citiesById.get(city)).filter(Boolean);
    requestAnimationFrame(() => controller.current?.fitCities(chosen));
  };

  const onRefresh = async () => {
    setRefreshDisabled(true);
    try {
      const answer = await requestRefresh();
      setRefreshLabel(answer.skipped ? "Already up to date" : "Updating in the background…");
      if (!answer.skipped) pollFast();
    } catch (error) {
      setRefreshLabel("Couldn't start an update");
    } finally {
      setTimeout(() => {
        setRefreshDisabled(false);
        setRefreshLabel(REFRESH_LABEL);
      }, 5000);
    }
  };

  const shownError = status === "error" ? result.error : !meta && metaError ? metaError : null;
  const shownStatus = shownError ? "error" : status;
  const onRetry = () => {
    if (!meta && metaError) reload().catch(() => {});
    else retry();
  };

  return (
    <>
      <a className="skip-link" href="#results-title">
        Skip to jobs
      </a>

      <Topbar
        meta={meta}
        query={query}
        onQuery={setQuery}
        refreshLabel={refreshLabel}
        refreshDisabled={refreshDisabled}
        onRefresh={onRefresh}
      />

      <Tabs view={view} onChange={setView} />

      <div className="layout">
        <FiltersPanel
          meta={meta}
          filters={filters}
          counts={counts}
          tags={tags}
          cityQuery={cityQuery}
          onCityQuery={setCityQuery}
          onToggleCity={toggleCity}
          onToggleRole={(roles) => dispatch({ type: "roles", roles })}
          openGroups={openGroups}
          setOpenGroups={setOpenGroups}
          onClearAll={clearAll}
          onClose={() => setFiltersOpen(false)}
          drawer={drawer}
          savedCount={savedIds.length}
          dispatch={dispatch}
        />

        <div className="scrim" hidden={!filtersOpen} onClick={() => setFiltersOpen(false)} />

        <ResultsPane
          filters={filters}
          total={total}
          jobs={jobs}
          status={shownStatus}
          error={shownError}
          tags={tags}
          companies={companies}
          citiesById={citiesById}
          rolesById={rolesById}
          savedIds={savedIds}
          onClearTag={clearTag}
          onClearAll={clearAll}
          onRetry={onRetry}
          onSort={(sort) => dispatch({ type: "patch", patch: { sort } })}
          onLocate={(job) => {
            locatingRef.current = true;
            locateFromListRef.current = true;
            setView("map");
            setLocateJob(job);
          }}
          onSave={toggleSavedJob}
          onHover={(job) => controller.current?.highlight(job, filtersRef.current.cities)}
          onLoadMore={loadMore}
          onOpenFilters={openFilters}
          filtersOpen={filtersOpen}
        />

        <MapPane
          mapRef={containerRef}
          onOpenFilters={openFilters}
          filtersOpen={filtersOpen}
          filterCount={tags.length}
          empty={shownStatus === "ready" && total === 0}
          onClearAll={clearAll}
        />
      </div>
    </>
  );
}
