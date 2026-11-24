/**
 * Rahat's own page names, which no school's web address may take (#32).
 *
 * Every school lives at app.userahat.com/<slug>, beside Rahat's own pages. A
 * school called `parent` could never open its home page, because Rahat's
 * parent page answers first, and one called `app` would send its staff round
 * in a circle after sign-in. The database refuses these with
 * `school_slug_is_allowed()` (first in migration
 * 20261001130000_small_rules_before_the_first_school.sql; the latest
 * migration that re-pours it holds the list now), which holds the same list; reserved-slugs.test.ts fails if the two differ, or if a new
 * top-level page, folder of public files or forwarding address is not here.
 */

export const RESERVED_SLUGS = [
  "api",
  "app",
  "apply",
  "auth",
  "check",
  "login",
  "log-in",
  "marketing",
  "meet-rahat",
  "our-journey",
  "parent",
  "privacy",
  "register",
  "sign-in",
  "sign-up",
  "signin",
  "signup",
  "team",
  "terms",
  "trust",
] as const;

/** A school's web address: lowercase letters, digits and single hyphens. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Whether a school may be given this web address. */
export function isAllowedSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug) && slug.length <= 63 && !(RESERVED_SLUGS as readonly string[]).includes(slug);
}
