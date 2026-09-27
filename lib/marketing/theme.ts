// Keep the first paint and interactive theme control on the same preference rules.
export type ThemePreference = "system" | "light" | "dark";
export const THEME_STORAGE_KEY = "rahat-website-theme";

export function themePreference(value: string | null): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): "light" | "dark" {
  return preference === "system" ? (systemDark ? "dark" : "light") : preference;
}

// This constant contains no user input. It runs before the page is painted so a
// remembered choice never flashes the opposite canvas while React starts.
export const THEME_BOOTSTRAP = `(function(){try{var p=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});document.documentElement.dataset.rahatTheme=p==='light'||p==='dark'?p:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}catch(e){document.documentElement.dataset.rahatTheme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}})();`;
