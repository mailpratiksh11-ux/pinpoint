import { useCallback, useEffect, useRef } from "react";
import { fetchVersion } from "../api.js";

/**
 * Watches the server's dataset version: every two minutes, when the tab comes
 * back, and (after "Fetch latest jobs") every fifteen seconds for ten minutes.
 */
export function useUpdateWatcher({ generatedAt, onNewVersion }) {
  const current = useRef(generatedAt);
  const handler = useRef(onNewVersion);
  const fast = useRef(null);

  current.current = generatedAt;
  handler.current = onNewVersion;

  const check = useCallback(async () => {
    if (document.hidden || !current.current) return;
    try {
      const latest = await fetchVersion();
      if (latest && latest !== current.current) await handler.current?.();
    } catch {
      // Offline or busy: try again next time.
    }
  }, []);

  useEffect(() => {
    const id = setInterval(check, 120_000);
    const onVisible = () => {
      if (!document.hidden) check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      clearInterval(fast.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check]);

  const pollFast = useCallback(() => {
    clearInterval(fast.current);
    let left = 40;
    fast.current = setInterval(() => {
      if (--left <= 0) clearInterval(fast.current);
      check();
    }, 15_000);
  }, [check]);

  return { check, pollFast };
}
