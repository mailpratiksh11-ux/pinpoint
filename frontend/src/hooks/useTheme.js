import { useEffect, useState } from "react";
import { currentTheme, toggleTheme } from "../theme.js";

/** The current theme, kept in sync with the toggle and the map basemap. */
export function useTheme() {
  const [theme, setTheme] = useState(currentTheme);

  useEffect(() => {
    const onChange = (event) => setTheme(event.detail);
    window.addEventListener("themechange", onChange);
    return () => window.removeEventListener("themechange", onChange);
  }, []);

  return { theme, toggle: toggleTheme };
}
