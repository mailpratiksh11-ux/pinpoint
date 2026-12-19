// Light/dark theme. The inline <head> script (see inlineThemeScript) sets
// data-theme before first paint, so this module only handles the toggle and
// tells the maps when the theme changes.
const KEY = "pinpoint:theme";

/**
 * Run before paint, inlined into each page's <head>, so there is no flash.
 * A saved choice wins; otherwise the system setting decides.
 */
export const inlineThemeScript = `(function(){try{var t=localStorage.getItem('${KEY}');if(t!=='dark'&&t!=='light'){t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='light';}})();`;

export const currentTheme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

/** Set the theme explicitly, or flip it. The maps listen for themechange. */
export const setTheme = (theme) => applyTheme(theme);
export const toggleTheme = () => applyTheme(currentTheme() === "dark" ? "light" : "dark");

const SUN = `<svg class="i-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M4.5 4.5l1.7 1.7M17.8 17.8l1.7 1.7M2.5 12h2.4M19.1 12h2.4M4.5 19.5l1.7-1.7M17.8 6.2l1.7-1.7"/></svg>`;
const MOON = `<svg class="i-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.2A8 8 0 1 1 9.8 4a6.4 6.4 0 0 0 10.2 10.2Z"/></svg>`;

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private mode or blocked storage: the choice still holds until reload.
  }
  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
  }
  window.dispatchEvent(new CustomEvent("themechange", { detail: theme }));
}

/** Wire every [data-theme-toggle] button on the page. */
export function initTheme() {
  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.innerHTML = SUN + MOON;
  }
  applyTheme(currentTheme());
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-theme-toggle]")) applyTheme(currentTheme() === "dark" ? "light" : "dark");
  });
}
