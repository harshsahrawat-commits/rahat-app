import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nextConfig from "./next.config";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const AUTH_ALIASES = new Set(["/login", "/signin", "/log-in", "/signup", "/register"]);
const authRedirects = async () => (await nextConfig.redirects!()).filter(r => AUTH_ALIASES.has(r.source));

// The addresses people type out of habit. They forward to the one sign-in page
// (or to the page that explains accounts are created for you); none of them is a
// page of its own, and without the forward each is read as a school's name.
describe("next.config redirects — habitual sign-in addresses", () => {
  it("forwards each word to the real page", async () => {
    const redirects = await authRedirects();
    const pairs = Object.fromEntries(redirects.map((r) => [r.source, r.destination]));
    expect(pairs).toEqual({
      "/login": "/sign-in",
      "/signin": "/sign-in",
      "/log-in": "/sign-in",
      "/signup": "/sign-up",
      "/register": "/sign-up",
    });
  });

  it("never uses a permanent redirect, which a browser caches for good", async () => {
    const redirects = await authRedirects();
    for (const r of redirects) expect(r.permanent, r.source).toBe(false);
  });

  it("forwards only to pages that exist, and shadows no real page", async () => {
    const redirects = await authRedirects();
    for (const r of redirects) {
      expect(existsSync(path.join(ROOT, "app", r.destination, "page.tsx")), r.destination).toBe(true);
      expect(existsSync(path.join(ROOT, "app", r.source)), r.source).toBe(false);
    }
  });
});

// Old review URLs must resolve to the new public routes rather than a school slug.
describe("marketing redirects", () => {
  it("keeps approved review links working and retires the example", async () => {
    const redirects = (await nextConfig.redirects!()).filter(r => !AUTH_ALIASES.has(r.source));
    expect(Object.fromEntries(redirects.map(r => [r.source, r.destination]))).toEqual({
      "/home.html": "/", "/meet-rahat.html": "/meet-rahat", "/our-journey.html": "/our-journey",
      "/trust.html": "/trust", "/privacy.html": "/privacy", "/terms.html": "/terms", "/example.html": "/meet-rahat",
    });
    for (const redirect of redirects) {
      expect(existsSync(path.join(ROOT, "app/(marketing)", redirect.destination, "page.tsx"))).toBe(true);
      expect(redirect.permanent).toBe(true);
    }
  });
});
