import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { phoneSignInEnabled, robotCheckSiteKey, TURNSTILE_TEST_SITE_KEY } from "./feature-flags";

describe("phoneSignInEnabled", () => {
  it("is off unless the variable says exactly on", () => {
    expect(phoneSignInEnabled({})).toBe(false);
    for (const value of ["", "off", "false", "0", "true", "1", "yes", "enabled"]) {
      expect(phoneSignInEnabled({ PHONE_SIGN_IN: value }), value).toBe(false);
    }
  });

  it("is on for on, however it was typed", () => {
    for (const value of ["on", "ON", " on "]) {
      expect(phoneSignInEnabled({ PHONE_SIGN_IN: value }), value).toBe(true);
    }
  });
});

describe("robotCheckSiteKey", () => {
  const HOSTED = "https://buyjohsdepphcghazcdj.supabase.co";

  it("is the site key the deployment is given, trimmed", () => {
    expect(robotCheckSiteKey({ TURNSTILE_SITE_KEY: " 0x4AAAAAAA-real ", NEXT_PUBLIC_SUPABASE_URL: HOSTED })).toBe(
      "0x4AAAAAAA-real",
    );
    expect(robotCheckSiteKey({ TURNSTILE_SITE_KEY: "0x4AAAAAAA-real", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" })).toBe(
      "0x4AAAAAAA-real",
    );
  });

  it("is no check at all against hosted Supabase without a key, so sign-in works as before", () => {
    expect(robotCheckSiteKey({ NEXT_PUBLIC_SUPABASE_URL: HOSTED })).toBeNull();
    expect(robotCheckSiteKey({ TURNSTILE_SITE_KEY: "  ", NEXT_PUBLIC_SUPABASE_URL: HOSTED })).toBeNull();
    expect(robotCheckSiteKey({})).toBeNull();
    expect(robotCheckSiteKey({ NEXT_PUBLIC_SUPABASE_URL: "not a url" })).toBeNull();
  });

  it("is Cloudflare's always-pass test key against the local stack, which checks it (supabase/config.toml)", () => {
    expect(TURNSTILE_TEST_SITE_KEY).toBe("1x00000000000000000000AA");
    for (const url of ["http://127.0.0.1:54321", "http://localhost:54321", "http://[::1]:54321"]) {
      expect(robotCheckSiteKey({ NEXT_PUBLIC_SUPABASE_URL: url }), url).toBe(TURNSTILE_TEST_SITE_KEY);
    }
    // A hosted address that merely contains the words is not local.
    expect(robotCheckSiteKey({ NEXT_PUBLIC_SUPABASE_URL: "https://localhost.example.com" })).toBeNull();
  });

  it("is checked by the local stack with the matching always-pass test secret", () => {
    const config = readFileSync("supabase/config.toml", "utf8");
    const captcha = /^\[auth\.captcha\]\n([\s\S]*?)\n\[/m.exec(config)?.[1] ?? "";
    expect(captcha).toMatch(/^enabled = true$/m);
    expect(captcha).toMatch(/^provider = "turnstile"$/m);
    expect(captcha).toMatch(/^secret = "1x0000000000000000000000000000000AA"$/m);
  });
});
