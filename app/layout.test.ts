import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The canonical host. `userahat.com` is the parked apex; the product — and now
 * the parent surface on it — is served from `app.userahat.com`. Metadata that
 * names the apex tells every crawler and link preview that the app lives
 * somewhere it does not.
 *
 * READ AS SOURCE, NOT IMPORTED, and that is a limitation worth naming: this
 * repo's vitest has no JSX transform (tsconfig keeps Next's `jsx: "preserve"`
 * and no react plugin is configured), so importing any `.tsx` file that
 * contains JSX fails at parse time. `app/layout.tsx` renders the HTML shell, so
 * its `metadata` export cannot be imported here. The scan is scoped to the
 * metadata object alone, so the JSON-LD block and the analytics domain — which
 * legitimately name the marketing apex — are out of its reach.
 */

const LAYOUT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "layout.tsx",
);

const APP_ORIGIN = "https://app.userahat.com";

/** Just the `export const metadata = { … }` object. */
function metadataSource(): string {
  const source = readFileSync(LAYOUT, "utf8");
  const start = source.indexOf("export const metadata");
  const end = source.indexOf("export const viewport");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("root metadata — the canonical host", () => {
  it("resolves relative URLs against the app host", () => {
    expect(metadataSource()).toContain(`metadataBase: new URL("${APP_ORIGIN}")`);
  });

  it("names the app host in the OpenGraph URL", () => {
    expect(metadataSource()).toContain(`url: "${APP_ORIGIN}"`);
  });

  it("names the app host as the canonical URL", () => {
    expect(metadataSource()).toContain(`canonical: "${APP_ORIGIN}"`);
  });

  it("leaves no bare apex host anywhere in the metadata", () => {
    expect(metadataSource()).not.toContain('"https://userahat.com"');
  });
});
