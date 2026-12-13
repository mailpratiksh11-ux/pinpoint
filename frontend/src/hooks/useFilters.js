import { useEffect, useReducer, useRef, useState } from "react";
import { DEFAULT_RANGE, createState, readUrl, writeUrl } from "../filters.js";

const toggleValue = (list, value) =>
  list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];

function reducer(state, action) {
  switch (action.type) {
    case "hydrate":
      return action.state;
    case "patch":
      return { ...state, ...action.patch };
    case "toggle":
      return { ...state, [action.key]: toggleValue(state[action.key], action.value) };
    case "roles":
      return { ...state, roles: action.roles };
    case "remove":
      return { ...state, [action.key]: state[action.key].filter((entry) => entry !== action.value) };
    case "clear":
      return { ...state, range: DEFAULT_RANGE, exp: "any", roles: [], modes: [], cities: [], savedOnly: false, q: "" };
    default:
      return state;
  }
}

/**
 * Filter state, hydrated once from the address bar, then written back on every
 * change so the view stays shareable.
 */
export function useFilters(meta) {
  const [filters, dispatch] = useReducer(reducer, undefined, createState);
  const [hydrated, setHydrated] = useState(false);
  const once = useRef(false);

  useEffect(() => {
    if (!meta || once.current) return;
    once.current = true;
    dispatch({ type: "hydrate", state: readUrl(createState(), meta) });
    setHydrated(true);
  }, [meta]);

  useEffect(() => {
    if (hydrated) writeUrl(filters);
  }, [filters, hydrated]);

  return { filters, dispatch, hydrated };
}

export { toggleValue };
