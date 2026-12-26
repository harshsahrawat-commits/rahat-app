import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { heardNamesEnabled, longLeavePlanEnabled, phoneSignInEnabled, robotCheckSiteKey, signInOpen, speakAttendanceEnabled, speakMarksEnabled, TEAM_SIGN_IN, TURNSTILE_TEST_SITE_KEY } from "./feature-flags";

describe("signInOpen", () => {
  const HOSTED = "https://buyjohsdepphcghazcdj.supabase.co";
  const LOCAL = "http://127.0.0.1:54321";

  it("is closed on production and every Preview until the variable says on", () => {
    expect(signInOpen({ NEXT_PUBLIC_SUPABASE_URL: HOSTED })).toBe(false);
    expect(signInOpen({})).toBe(false);
    for (const value of ["", "  ", "true", "1", "yes", "open"]) {
      expect(signInOpen({ SIGN_IN_OPEN: value, NEXT_PUBLIC_SUPABASE_URL: HOSTED }), value).toBe(false);
    }
  });

  it("opens on launch day, when the variable says on, however it was typed", () => {
    for (const value of ["on", "ON", " on "]) {
      expect(signInOpen({ SIGN_IN_OPEN: value, NEXT_PUBLIC_SUPABASE_URL: HOSTED }), value).toBe(true);
    }
  });

  it("is open against the local stack, so local work signs in at /sign-in as before", () => {
    expect(signInOpen({ NEXT_PUBLIC_SUPABASE_URL: LOCAL })).toBe(true);
    expect(signInOpen({ NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321" })).toBe(true);
  });

  it("can be closed locally to see what the public sees", () => {
    expect(signInOpen({ SIGN_IN_OPEN: "off", NEXT_PUBLIC_SUPABASE_URL: LOCAL })).toBe(false);
    expect(signInOpen({ SIGN_IN_OPEN: " OFF ", NEXT_PUBLIC_SUPABASE_URL: LOCAL })).toBe(false);
  });

  it("sends the team to an address under /sign-in, which no school may take", () => {
    // Under a reserved name, so the team's address needs no change to the
    // database's list of reserved school addresses (lib/school/reserved-slugs.ts).
    expect(TEAM_SIGN_IN).toBe("/sign-in/team");
  });
});

describe("heardNamesEnabled", () => {
  it("is off until the variable says on, and stays off without Anthropic's key", () => {
    for (const value of [undefined, "", "off", "true", "1"]) expect(heardNamesEnabled({ HEARD_NAMES: value, ANTHROPIC_API_KEY: "k" }), String(value)).toBe(false);
    expect(heardNamesEnabled({ HEARD_NAMES: "on" })).toBe(false);
    expect(heardNamesEnabled({ HEARD_NAMES: " On ", ANTHROPIC_API_KEY: "k" })).toBe(true);
  });
});

describe("Speak marks and Speak on the class attendance page", () => {
  // Each has its own switch, both off, so the fresh voice test can switch on one without the other (the coordinator,
  // 26 December 2026): the class attendance page saves each status at once and tells the family.
  it("Speak marks is off until SPEAK_MARKS says on, and stays off without Sarvam's key", () => {
    for (const value of [undefined, "", "off", "true", "1", "yes"]) expect(speakMarksEnabled({ SPEAK_MARKS: value, SARVAM_API_KEY: "k" }), String(value)).toBe(false);
    expect(speakMarksEnabled({ SPEAK_MARKS: "on" })).toBe(false);
    expect(speakMarksEnabled({ SPEAK_MARKS: "on", SARVAM_API_KEY: "  " })).toBe(false);
    expect(speakMarksEnabled({ SPEAK_MARKS: " On ", SARVAM_API_KEY: "k" })).toBe(true);
  });

  it("Speak on the class attendance page is off until SPEAK_ATTENDANCE says on, and stays off without Sarvam's key", () => {
    for (const value of [undefined, "", "off", "true", "1", "yes"]) expect(speakAttendanceEnabled({ SPEAK_ATTENDANCE: value, SARVAM_API_KEY: "k" }), String(value)).toBe(false);
    expect(speakAttendanceEnabled({ SPEAK_ATTENDANCE: "on" })).toBe(false);
    expect(speakAttendanceEnabled({ SPEAK_ATTENDANCE: "on", SARVAM_API_KEY: "  " })).toBe(false);
    expect(speakAttendanceEnabled({ SPEAK_ATTENDANCE: " On ", SARVAM_API_KEY: "k" })).toBe(true);
  });

  it("switching one on leaves the other off, and Sarvam's key alone switches on neither", () => {
    expect(speakAttendanceEnabled({ SPEAK_MARKS: "on", SARVAM_API_KEY: "k" })).toBe(false);
    expect(speakMarksEnabled({ SPEAK_ATTENDANCE: "on", SARVAM_API_KEY: "k" })).toBe(false);
    expect(speakMarksEnabled({ SARVAM_API_KEY: "k" })).toBe(false);
    expect(speakAttendanceEnabled({ SARVAM_API_KEY: "k" })).toBe(false);
  });
});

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

describe("longLeavePlanEnabled", () => {
  it("is on, as the owner asked on 22 December 2026, and LONG_LEAVE_PLAN=off switches it off", () => {
    for (const value of [undefined, "", "on"]) expect(longLeavePlanEnabled({ LONG_LEAVE_PLAN: value }), String(value)).toBe(true);
    expect(longLeavePlanEnabled({ LONG_LEAVE_PLAN: " Off " })).toBe(false);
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
