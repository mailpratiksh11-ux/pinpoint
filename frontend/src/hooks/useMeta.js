import { useCallback, useEffect, useRef, useState } from "react";
import { getMeta } from "../api.js";

/**
 * Totals, cities and the role catalogue. Loaded once, then reloaded when the
 * server finishes a newer fetch.
 */
export function useMeta() {
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const retry = useRef(null);

  const load = useCallback(async () => {
    try {
      const next = await getMeta();
      setMeta(next);
      setError(null);
      return next;
    } catch (err) {
      setError(err);
      throw err;
    }
  }, []);

  useEffect(() => {
    const run = () =>
      load().catch((err) => {
        // A server that is still preparing its first dataset asks for a retry.
        if (err.retry) retry.current = setTimeout(run, 5000);
      });
    run();
    return () => clearTimeout(retry.current);
  }, [load]);

  return { meta, error, reload: load };
}
