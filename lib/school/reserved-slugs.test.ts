// Rahat's own page names stay out of schools' web addresses (#32): the list
// here, the database's copy, and the pages, public folders and forwarding
// addresses that actually exist must agree.

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, isAllowedSlug } from "./reserved-slugs";

const ROOT = path.resolve(__dirname, "../..");
// The database's list is the one in the latest migration that pours
// school_slug_is_allowed() (first 20261001130000; 'apply' joined in
// 20261005160000, the public admission form, and 'check' in 20261103120000,
// the public check page for issued documents).
const MIGRATIONS_DIR = path.join(ROOT, "supabase/migrations");
const MIGRATION = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"))
  .filter((sql) => sql.includes("function public.school_slug_is_allowed(slug text)"))
  .at(-1)!;

/** The names a request to app.userahat.com/<name> could reach besides a school. */
function rahatPageNames(): string[] {
  const names = new Set<string>();
  for (const entry of readdirSync(path.join(ROOT, "app"))) {
    const full = path.join(ROOT, "app", entry);
    if (!statSync(full).isDirectory()) continue;
    if (entry.startsWith("[")) continue; // the school's own segment
    if (entry.startsWith("(")) {
      // A route group adds no name of its own; its folders are top-level pages.
      for (const inner of readdirSync(full)) {
        if (statSync(path.join(full, inner)).isDirectory()) names.add(inner);
      }
      continue;
    }
    if (entry === "actions") continue; // server actions, not a page
    names.add(entry);
  }
  for (const entry of readdirSync(path.join(ROOT, "public"))) {
    if (statSync(path.join(ROOT, "public", entry)).isDirectory()) names.add(entry);
  }
  const config = readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
  for (const m of config.matchAll(/source:\s*"\/([^"/]+)"/g)) {
    // A name with a dot can never be a school's address anyway, and a pattern
    // such as the protective headers' "/:path*" is no address of its own.
    if (!/[.:*(]/.test(m[1]!)) names.add(m[1]!);
  }
  return [...names].sort();
}

describe("reserved web addresses (#32)", () => {
  it("reserves every top-level page, public folder and forwarding address", () => {
    const missing = rahatPageNames().filter((n) => !(RESERVED_SLUGS as readonly string[]).includes(n));
    expect(missing).toEqual([]);
  });

  it("matches the database's list exactly", () => {
    const block = MIGRATION.match(/slug <> all \(array\[([\s\S]*?)\]\)/);
    expect(block).not.toBeNull();
    const inDb = [...block![1]!.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]).sort();
    expect(inDb).toEqual([...RESERVED_SLUGS].sort());
  });

  it("allows an ordinary address and refuses Rahat's own names and odd ones", () => {
    expect(isAllowedSlug("dev-school")).toBe(true);
    expect(isAllowedSlug("nextgen-school-2")).toBe(true);
    expect(isAllowedSlug("parent")).toBe(false);
    expect(isAllowedSlug("sign-in")).toBe(false);
    expect(isAllowedSlug("Dev-School")).toBe(false);
    expect(isAllowedSlug("dev--school")).toBe(false);
    expect(isAllowedSlug("-dev")).toBe(false);
    expect(isAllowedSlug("dev school")).toBe(false);
    expect(isAllowedSlug("a".repeat(64))).toBe(false);
  });
});
