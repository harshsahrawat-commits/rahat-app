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

// The browser's protective headers on every response (#351, step 1).
describe("next.config headers — protection on every address", () => {
  const everyAddress = async () => (await nextConfig.headers!()).find((h) => h.source === "/:path*");

  it("sends the five protective headers on every address", async () => {
    expect((await everyAddress())?.headers).toEqual([
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
    ]);
  });

  it("holds only frame-ancestors in the policy, so it can never block a script", async () => {
    const policy = (await everyAddress())?.headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(policy.split(";").map((d) => d.trim().split(/\s+/)[0]).filter(Boolean)).toEqual(["frame-ancestors"]);
  });

  it("has no condition, so no request can step around it", async () => {
    const entry = await everyAddress();
    expect(entry?.has).toBeUndefined();
    expect(entry?.missing).toBeUndefined();
  });

  it("keeps the website's pictures cached alongside", async () => {
    const pictures = (await nextConfig.headers!()).find((h) => h.source.startsWith("/marketing/"));
    expect(pictures?.headers).toEqual([{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }]);
  });

  it("does not announce Next.js", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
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
