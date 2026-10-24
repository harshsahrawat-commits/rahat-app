import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WEBSITE_ORIGIN } from "@/lib/site-address";

/**
 * The website's address. The public website lives at `userahat.com` and the
 * product at `app.userahat.com` (lib/site-address.ts, #201). Link previews and
 * search engines are given the website's address, whichever of the two served
 * the page; no canonical address is set for every page at once, because each
 * website page names its own (components/marketing/page-metadata.ts) and one
 * set here would call every other page, a school's admission form included, a
 * copy of the home page.
 *
 * READ AS SOURCE, NOT IMPORTED, and that is a limitation worth naming: this
 * repo's vitest has no JSX transform (tsconfig keeps Next's `jsx: "preserve"`
 * and no react plugin is configured), so importing any `.tsx` file that
 * contains JSX fails at parse time. `app/layout.tsx` renders the HTML shell, so
 * its `metadata` export cannot be imported here. The scan is scoped to the
 * metadata object alone.
 */

const LAYOUT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "layout.tsx",
);

/** Just the `export const metadata = { … }` object. */
function metadataSource(): string {
  const source = readFileSync(LAYOUT, "utf8");
  const start = source.indexOf("export const metadata");
  const end = source.indexOf("export const viewport");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("root metadata — the website's address", () => {
  it("is userahat.com", () => {
    expect(WEBSITE_ORIGIN).toBe("https://userahat.com");
  });

  it("resolves relative URLs, such as the link preview's picture, against the website", () => {
    expect(metadataSource()).toContain("metadataBase: new URL(WEBSITE_ORIGIN)");
  });

  it("names the website in the OpenGraph URL", () => {
    expect(metadataSource()).toContain("url: WEBSITE_ORIGIN");
  });

  it("sets no canonical address for every page at once", () => {
    expect(metadataSource()).not.toMatch(/canonical:/);
  });

  it("names neither address by hand, so the two cannot drift apart", () => {
    expect(metadataSource()).not.toContain("https://app.userahat.com");
    expect(metadataSource()).not.toContain('"https://userahat.com"');
  });
});
