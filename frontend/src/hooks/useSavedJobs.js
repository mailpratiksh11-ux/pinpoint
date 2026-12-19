import { useCallback, useState } from "react";
import { saved, toggleSaved } from "../saved.js";

/** Saved job ids, mirrored from the module that owns localStorage. */
export function useSavedJobs() {
  const [ids, setIds] = useState(() => [...saved]);

  const toggle = useCallback((id) => {
    toggleSaved(id);
    setIds([...saved]);
  }, []);

  const has = useCallback((id) => ids.includes(id), [ids]);

  return { ids, has, toggle, count: ids.length };
}
