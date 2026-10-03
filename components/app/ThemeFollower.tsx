"use client";

import { useEffect } from "react";
import { THEME_STORAGE_KEY, resolveTheme, themePreference } from "@/lib/marketing/theme";

/**
 * Keeps an open product page light or dark as the device or the person's
 * choice changes, without a reload. The first paint is already right: the
 * root layout's THEME_BOOTSTRAP sets data-rahat-theme before anything shows.
 * This sets it once more when the page starts, because React may rebuild the
 * html element's attributes when it recovers from a rendering problem (seen
 * right after signing in, 3 October 2026), and then follows later changes:
 * the device switching at sunset, or a choice made in another tab (a "storage"
 * event). The website's own frame does the
 * same for its pages (components/marketing/MarketingSite.tsx); both write the
 * same attribute from the same rules, so they never disagree.
 *
 * The owner decided on 1 October 2026 that the product changes between light
 * and dark only in the person's own settings, never with a button on every
 * screen; the choice is remembered on the device, as on the website.
 */
export default function ThemeFollower() {
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      let stored: string | null = null;
      try {
        stored = localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        // No storage: follow the device.
      }
      document.documentElement.dataset.rahatTheme = resolveTheme(themePreference(stored), media.matches);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) apply();
    };
    apply();
    media.addEventListener("change", apply);
    window.addEventListener("storage", onStorage);
    return () => {
      media.removeEventListener("change", apply);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}
