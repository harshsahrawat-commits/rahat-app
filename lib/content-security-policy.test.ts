import { describe, expect, it } from "vitest";
import { POLICY_HEADER, contentSecurityPolicy, makeNonce, type PolicyOptions } from "./content-security-policy";

const SUPABASE = "https://abcdefghijklmnop.supabase.co";

function directives(options: Partial<PolicyOptions> = {}): Record<string, string[]> {
  const policy = contentSecurityPolicy({ nonce: "c3RhbXA=", supabaseUrl: SUPABASE, development: false, ...options });
  return Object.fromEntries(policy.split("; ").map((d) => d.split(" ")).map(([name, ...values]) => [name, values]));
}

// The browser's script rule, on trial (#351, step 2).
describe("contentSecurityPolicy", () => {
  it("is sent for reporting only, so the trial can block nothing", () => {
    expect(POLICY_HEADER).toBe("Content-Security-Policy-Report-Only");
  });

  it("lets a page rendered for the visit run only stamped scripts and the named addresses", () => {
    expect(directives()["script-src"]).toEqual(["'self'", "'nonce-c3RhbXA='", "https://challenges.cloudflare.com"]);
  });

  it("lets a page built ahead run the scripts written into it, and still no other address", () => {
    expect(directives({ nonce: null })["script-src"]).toEqual(["'self'", "'unsafe-inline'", "https://challenges.cloudflare.com"]);
  });

  it("names Supabase for sign-in calls, uploads and a claim's proof", () => {
    const d = directives();
    expect(d["connect-src"]).toEqual(["'self'", SUPABASE]);
    expect(d["img-src"]).toContain(SUPABASE);
    expect(d["frame-src"]).toEqual(["'self'", SUPABASE, "https://challenges.cloudflare.com"]);
  });

  it("lets the product show the picture that goes with feedback from the page's own memory, and the website none", () => {
    expect(directives()["img-src"]).toEqual(["'self'", SUPABASE, "blob:", "data:"]);
    expect(directives({ nonce: null })["img-src"]).toEqual(["'self'", SUPABASE]);
  });

  it("names the Supabase address alone, never a path", () => {
    expect(directives({ supabaseUrl: "http://127.0.0.1:54321/" })["connect-src"]).toContain("http://127.0.0.1:54321");
  });

  it("names no Supabase address where there is none, as on a Preview", () => {
    for (const supabaseUrl of [undefined, "", "not a url"]) {
      const d = directives({ supabaseUrl });
      expect(d["connect-src"]).toEqual(["'self'"]);
      expect(d["frame-src"]).toEqual(["'self'", "https://challenges.cloudflare.com"]);
    }
  });

  it("allows eval only under next dev", () => {
    expect(directives()["script-src"]).not.toContain("'unsafe-eval'");
    expect(directives({ development: true })["script-src"]).toContain("'unsafe-eval'");
  });

  it("keeps the rest closed: plugins, the base address, forms and framing", () => {
    const d = directives();
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["font-src"]).toEqual(["'self'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'self'"]);
    expect(d["form-action"]).toEqual(["'self'"]);
    expect(d["frame-ancestors"]).toEqual(["'self'"]);
  });
});

describe("makeNonce", () => {
  it("makes a fresh 16-byte stamp for every visit", () => {
    const stamps = new Set(Array.from({ length: 50 }, makeNonce));
    expect(stamps.size).toBe(50);
    for (const stamp of stamps) expect(atob(stamp)).toHaveLength(16);
  });
});
