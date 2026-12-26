import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nextConfig from "./next.config";
import { BODY_MAX_BYTES } from "./lib/documents/rules";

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

  it("sends the four protective headers on every address", async () => {
    expect((await everyAddress())?.headers).toEqual([
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
    ]);
  });

  // The script rule is on trial in report-only mode (#351, step 2). Next.js
  // reads a page's stamp from an enforced policy first, so an enforced one
  // without the stamp, as frame-ancestors alone was, leaves every script
  // unstamped on Vercel.
  it("sends no enforced Content-Security-Policy while the script rule is on trial", async () => {
    for (const entry of await nextConfig.headers!()) {
      expect(entry.headers.map((h) => h.key.toLowerCase()), entry.source).not.toContain("content-security-policy");
    }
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

// A Workspace document is saved through a server action (app/actions/documents.ts).
describe("next.config server actions — room for a whole document", () => {
  it("takes a request larger than the biggest document the database keeps, under Vercel's 4.5 MB", () => {
    const limit = nextConfig.experimental?.serverActions?.bodySizeLimit;
    expect(limit).toBe("3mb");
    expect(3 * 1024 * 1024).toBeGreaterThan(BODY_MAX_BYTES * 1.25);
    expect(3 * 1024 * 1024).toBeLessThan(4.5 * 1000 * 1000);
  });
});

// The PDF printer's files reach the download route's function (#334; the
// documents' core, pull request 5): Next.js matches each key with picomatch
// against the route's path, as next/dist/build/collect-build-traces.js does,
// so a key with unescaped brackets matches nothing and the function ships
// without Chromium.
describe("next.config file tracing — the PDF printer", () => {
  it("gives the download route, a Workspace document's page (Issue prints there), a payslip's PDF route, a leaver's handover PDF, the PDF of a school's week-two plan, a month's Salaries page (a leaver's payslip email prints there), the signing page (a completed signing prints there), a notice's page (a copy given in answer prints there), a Section's report cards page (Issue and Issue all print there), Rahat's clock (a leaving child's progress record and cover page print there) a parent's signing of a notice's form (its stamp and its certificate print there), a child's fees page and the Payments to confirm page (a receipt, its cancellation and a fee certificate for income tax print there) and the family's fee certificate for income tax the packed Chromium and the document fonts, and keeps both packages out of the bundle", async () => {
    const { default: picomatch } = (await import("next/dist/compiled/picomatch" as string)) as { default: (glob: string, o: object) => (s: string) => boolean };
    for (const [route, file] of [
      ["/api/documents/[documentId]/download", "route.ts"],
      ["/[school]/workspace/[documentId]", "page.tsx"],
      ["/api/pay/[payslipId]/pdf", "route.ts"],
      ["/api/handover/[staffId]/pdf", "route.ts"],
      ["/api/team/plans/[planId]/pdf", "route.ts"],
      ["/[school]/salaries/[month]", "page.tsx"],
      ["/[school]/signing/[signingId]", "page.tsx"],
      ["/[school]/notices/[noticeId]", "page.tsx"],
      ["/[school]/report-cards/[sectionId]", "page.tsx"],
      ["/api/clock", "route.ts"],
      ["/api/parent/notices/[noticeId]/sign", "route.ts"],
      ["/api/parent/notices/[noticeId]/sign/finish", "route.ts"],
      ["/[school]/fees/children/[studentId]", "page.tsx"],
      ["/[school]/fees/to-confirm", "page.tsx"],
      ["/api/parent/children/[studentId]/fees/tax", "route.ts"],
    ] as const) {
      expect(existsSync(path.join(ROOT, "app", route, file)), route).toBe(true);
      const includes = Object.entries(nextConfig.outputFileTracingIncludes ?? {})
        .filter(([glob]) => picomatch(glob, { dot: true, contains: true })(route))
        .flatMap(([, files]) => files);
      expect(includes, route).toEqual(["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"]);
    }
    // A page beside it gets nothing it does not print with.
    const list = Object.keys(nextConfig.outputFileTracingIncludes ?? {}).filter((glob) => picomatch(glob, { dot: true, contains: true })("/[school]/workspace"));
    expect(list).toEqual([]);
    expect(existsSync(path.join(ROOT, "node_modules/@sparticuz/chromium/bin/chromium.br"))).toBe(true);
    expect(existsSync(path.join(ROOT, "fonts/documents/tinos-400.woff2"))).toBe(true);
    expect(nextConfig.serverExternalPackages).toEqual(expect.arrayContaining(["@sparticuz/chromium", "puppeteer-core", "mammoth", "happy-dom"]));
  });

  // The list above is typed by hand, and twice a page that prints was left off
  // it (#1195, then the fee receipts, #1546), which no check on the Mac or on
  // GitHub sees, because both print with a Chromium of their own. So this one
  // follows the imports of every page and route to the printer.
  it("finds every page and route whose code can print, and each is given the packed Chromium or is named here as one that never prints", async () => {
    const { default: picomatch } = (await import("next/dist/compiled/picomatch" as string)) as { default: (glob: string, o: object) => (s: string) => boolean };
    // Each shares a file with a button that prints, and has no such button itself.
    const NEVER_PRINTS = [
      "/[school]/me", // saves a signature photo
      "/[school]/students/[studentId]", // shows a document already printed to the family
      "/[school]/your-class/report-cards", // the Class teacher types and sends cards; the admin's page issues them
      "/api/signing/[signingId]/pdf", // reads the signed PDF already printed
    ];
    const PRINTER = path.join(ROOT, "lib/documents/print/pdf.ts");
    const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
    const known = new Map<string, string[]>();
    const importsOf = (file: string): string[] => {
      const seen = known.get(file);
      if (seen) return seen;
      const found: string[] = [];
      // Types are gone from the built page, so an "import type" is not followed.
      const pattern = /^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)"|import\(\s*"([^"]+)"\s*\)|^\s*import\s+"([^"]+)"/gm;
      for (const [, from, lazy, bare] of readFileSync(file, "utf8").matchAll(pattern)) {
        const name = from ?? lazy ?? bare;
        const base = name.startsWith("@/") ? path.join(ROOT, name.slice(2)) : name.startsWith(".") ? path.join(path.dirname(file), name) : null;
        const target = base && [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")].find(isFile);
        if (target) found.push(target);
      }
      known.set(file, found);
      return found;
    };
    const canPrint = (start: string): boolean => {
      const seen = new Set([start]);
      for (const file of seen) {
        if (file === PRINTER) return true;
        for (const next of importsOf(file)) seen.add(next);
      }
      return false;
    };
    const app = path.join(ROOT, "app");
    const printing = readdirSync(app, { recursive: true, encoding: "utf8" })
      .filter((file) => /(^|\/)(page\.tsx|route\.tsx?)$/.test(file) && canPrint(path.join(app, file)))
      .map((file) => `/${path.dirname(file)}`);
    const given = (route: string) => Object.keys(nextConfig.outputFileTracingIncludes ?? {}).some((glob) => picomatch(glob, { dot: true, contains: true })(route));
    // Enough of them that the search itself has not gone blind.
    expect(printing.length).toBeGreaterThan(15);
    expect(printing.filter((route) => !given(route)).sort()).toEqual(NEVER_PRINTS);
  });

  // Vercel's default limit is five minutes (the Calendar page, maxDuration),
  // so a time set on a place that prints can only shorten it. Found by the
  // review of #1194 at ead722b; the six places #1194 left are #1198's.
  it("leaves each of the thirteen places that print on a request (a child's fees page, the Payments to confirm page, the family's fee certificate for income tax, a parent's signing of a notice's form and its Finish, a month's Salaries page, a Section's report cards page, the signing page, a Workspace document's page, a notice's page, the download route, a payslip's PDF route and the PDF of a school's week-two plan) Vercel's full five minutes to print, never less", () => {
    // Rahat's clock (app/api/clock/route.ts) also prints, and keeps 180 seconds on purpose, as a background run (#1202).
    for (const file of [
      "api/parent/notices/[noticeId]/sign/route.ts",
      "api/parent/notices/[noticeId]/sign/finish/route.ts",
      "[school]/salaries/[month]/page.tsx",
      "[school]/report-cards/[sectionId]/page.tsx",
      "[school]/signing/[signingId]/page.tsx",
      "[school]/workspace/[documentId]/page.tsx",
      "[school]/notices/[noticeId]/page.tsx",
      "api/documents/[documentId]/download/route.ts",
      "api/pay/[payslipId]/pdf/route.ts",
      "api/team/plans/[planId]/pdf/route.ts",
      "[school]/fees/children/[studentId]/page.tsx",
      "[school]/fees/to-confirm/page.tsx",
      "api/parent/children/[studentId]/fees/tax/route.ts",
    ]) {
      const set = /export const maxDuration = (\d+);/.exec(readFileSync(path.join(ROOT, "app", file), "utf8"));
      expect(set === null || Number(set[1]) >= 300, file).toBe(true);
    }
  });
});
