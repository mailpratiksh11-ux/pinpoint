import { useCallback, useEffect, useRef, useState } from "react";
import { search } from "../api.js";
import { PAGE_SIZE, toQuery } from "../filters.js";

const INITIAL = {
  status: "loading", // loading | updating | ready | error
  runId: 0,
  total: 0,
  counts: null,
  jobs: [],
  pins: null,
  error: null,
};

/**
 * Runs the current filters through the search API. A sequence number makes
 * sure an older answer that arrives late cannot overwrite a newer one.
 */
export function useSearch({ meta, filters, saved, enabled }) {
  const [result, setResult] = useState(INITIAL);
  const seq = useRef(0);
  const loadingMore = useRef(false);
  const companies = useRef({});
  const filtersRef = useRef(filters);
  const savedRef = useRef(saved);
  const jobsRef = useRef([]);
  const retryTimer = useRef(null);

  filtersRef.current = filters;
  savedRef.current = saved;
  jobsRef.current = result.jobs;

  const run = useCallback(async () => {
    const mine = ++seq.current;
    clearTimeout(retryTimer.current);
    setResult((prev) => ({ ...prev, status: prev.counts ? "updating" : "loading", error: null }));
    try {
      const answer = await search({
        ...toQuery(filtersRef.current, savedRef.current),
        offset: 0,
        limit: PAGE_SIZE,
        pins: true,
      });
      if (mine !== seq.current) return;
      Object.assign(companies.current, answer.companies ?? {});
      setResult({
        status: "ready",
        runId: mine,
        total: answer.total,
        counts: answer.counts,
        jobs: answer.jobs,
        pins: answer.pins ?? [],
        error: null,
      });
    } catch (error) {
      if (mine !== seq.current) return;
      if (error.retry) {
        retryTimer.current = setTimeout(run, 5000);
        return;
      }
      setResult((prev) => ({ ...prev, status: "error", error, jobs: [] }));
    }
  }, []);

  // Only saved ids that are actually used in the query should trigger a search.
  const savedKey = filters.savedOnly ? saved.join(",") : "";

  useEffect(() => {
    if (enabled) run();
  }, [enabled, meta?.generatedAt, filters, savedKey, run]);

  useEffect(
    () => () => {
      clearTimeout(retryTimer.current);
      seq.current++;
    },
    [],
  );

  const loadMore = useCallback(async () => {
    if (loadingMore.current) return;
    const mine = seq.current;
    loadingMore.current = true;
    try {
      const answer = await search({
        ...toQuery(filtersRef.current, savedRef.current),
        offset: jobsRef.current.length,
        limit: PAGE_SIZE,
      });
      if (mine !== seq.current) return;
      Object.assign(companies.current, answer.companies ?? {});
      setResult((prev) => ({ ...prev, total: answer.total, jobs: [...prev.jobs, ...answer.jobs] }));
    } catch {
      // Keep the current list; the button can be pressed again.
    } finally {
      loadingMore.current = false;
    }
  }, []);

  return {
    ...result,
    companies: companies.current,
    hasMore: result.total > result.jobs.length,
    loadMore,
    retry: run,
  };
}
