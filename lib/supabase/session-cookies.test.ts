import { describe, expect, it } from "vitest";
import {
  MARKER_COOKIE,
  REMEMBER_SECONDS,
  UNREMEMBERED_SECONDS,
  applySessionPolicy,
  clearedCookie,
  encodeMarker,
  isAuthCookieName,
  isSessionCookieName,
  markerCookie,
  parseMarker,
  sessionPolicy,
  type CookieToSet,
} from "./session-cookies";

const NOW = 1_800_000_000;
const HOUR = 3600;
const DAY = 24 * HOUR;

// What @supabase/ssr hands a writer: its own 400-day life on everything it sets.
const LIBRARY = { path: "/", sameSite: "lax", httpOnly: false, maxAge: 400 * DAY } as const;
const session = (name = "sb-test-auth-token", value = "session"): CookieToSet => ({ name, value, options: { ...LIBRARY } });
const deletion = (name: string): CookieToSet => ({ name, value: "", options: { ...LIBRARY, maxAge: 0 } });

const remembered = (age: number) => encodeMarker({ remembered: true, issuedAt: NOW - age });
const unremembered = (age: number) => encodeMarker({ remembered: false, issuedAt: NOW - age });
const find = (cookies: CookieToSet[], name: string) => cookies.find((cookie) => cookie.name === name);

describe("the marker", () => {
  it("round-trips", () => {
    expect(encodeMarker({ remembered: true, issuedAt: NOW })).toBe(`r.${NOW}`);
    expect(encodeMarker({ remembered: false, issuedAt: NOW })).toBe(`s.${NOW}`);
    expect(parseMarker(`r.${NOW}`)).toEqual({ remembered: true, issuedAt: NOW });
    expect(parseMarker(`s.${NOW}`)).toEqual({ remembered: false, issuedAt: NOW });
  });

  it("is null for anything else", () => {
    for (const raw of [undefined, null, "", "r", "r.", "x.1800000000", "r.abc", "r.-5", "r.1800000000.1", " r.1800000000", "r.18"]) {
      expect(parseMarker(raw), String(raw)).toBeNull();
    }
  });
});

describe("sessionPolicy", () => {
  it("keeps a remembered device for 90 days and counts the time down", () => {
    expect(REMEMBER_SECONDS).toBe(90 * DAY);
    expect(sessionPolicy({ marker: remembered(0), now: NOW })).toMatchObject({ known: true, remembered: true, expired: false, maxAge: 90 * DAY });
    expect(sessionPolicy({ marker: remembered(30 * DAY), now: NOW })).toMatchObject({ expired: false, maxAge: 60 * DAY });
  });

  it("ends a remembered device just after the 90th day, not on it", () => {
    expect(sessionPolicy({ marker: remembered(90 * DAY), now: NOW })).toMatchObject({ expired: false, maxAge: 0 });
    expect(sessionPolicy({ marker: remembered(90 * DAY + 1), now: NOW })).toMatchObject({ expired: true, maxAge: undefined });
  });

  it("gives an un-remembered device no cookie life at all, and 12 hours at most", () => {
    expect(UNREMEMBERED_SECONDS).toBe(12 * HOUR);
    expect(sessionPolicy({ marker: unremembered(0), now: NOW })).toMatchObject({ known: true, remembered: false, expired: false, maxAge: undefined });
    expect(sessionPolicy({ marker: unremembered(12 * HOUR), now: NOW })).toMatchObject({ expired: false });
    expect(sessionPolicy({ marker: unremembered(12 * HOUR + 1), now: NOW })).toMatchObject({ expired: true });
  });

  it("treats a missing or unreadable marker as un-remembered, starting now, and says it did not know", () => {
    for (const marker of [undefined, null, "", "garbage"]) {
      expect(sessionPolicy({ marker, now: NOW })).toEqual({ known: false, remembered: false, issuedAt: NOW, expired: false, maxAge: undefined });
    }
  });

  it("tolerates a device clock a few minutes fast, and nothing more", () => {
    expect(sessionPolicy({ marker: remembered(-120), now: NOW })).toMatchObject({ known: true, expired: false, maxAge: 90 * DAY });
    expect(sessionPolicy({ marker: remembered(-10 * DAY), now: NOW })).toMatchObject({ known: false });
  });
});

describe("cookie names", () => {
  it("knows every cookie @supabase/ssr owns", () => {
    for (const name of ["sb-test-auth-token", "sb-127-auth-token.0", "sb-buyjohsdepphcghazcdj-auth-token.12", "sb-test-auth-token-code-verifier"]) {
      expect(isAuthCookieName(name), name).toBe(true);
    }
    for (const name of [MARKER_COOKIE, "sb-test", "auth-token", "xsb-test-auth-token", "sb-test-auth-token-other"]) {
      expect(isAuthCookieName(name), name).toBe(false);
    }
  });

  it("does not count the PKCE verifier as a session — asking for a code signs nobody in", () => {
    expect(isSessionCookieName("sb-test-auth-token")).toBe(true);
    expect(isSessionCookieName("sb-test-auth-token.1")).toBe(true);
    expect(isSessionCookieName("sb-test-auth-token-code-verifier")).toBe(false);
  });
});

describe("applySessionPolicy — signing in", () => {
  it("ticked: the session lasts 90 days and the marker says so", () => {
    const out = applySessionPolicy([session()], { marker: undefined, choice: true, now: NOW, secure: true });
    expect(find(out, "sb-test-auth-token")?.options).toMatchObject({ path: "/", sameSite: "lax", maxAge: 90 * DAY });
    const marker = find(out, MARKER_COOKIE);
    expect(marker?.value).toBe(`r.${NOW}`);
    expect(marker?.options).toMatchObject({ path: "/", sameSite: "lax", secure: true });
    // The marker outlives the 90 days so the sign-in page can say why she was signed out.
    expect(marker?.options?.maxAge).toBeGreaterThan(REMEMBER_SECONDS);
  });

  it("unticked: session cookies with no life of their own, and a marker that goes with them", () => {
    const out = applySessionPolicy([session(), session("sb-test-auth-token.1", "rest")], { marker: undefined, choice: false, now: NOW, secure: false });
    for (const name of ["sb-test-auth-token", "sb-test-auth-token.1", MARKER_COOKIE]) {
      const options = find(out, name)?.options ?? {};
      expect("maxAge" in options, name).toBe(false);
      expect("expires" in options, name).toBe(false);
    }
    expect(find(out, MARKER_COOKIE)?.value).toBe(`s.${NOW}`);
    expect(find(out, "sb-test-auth-token")?.options).toMatchObject({ path: "/", sameSite: "lax", httpOnly: false });
  });

  it("a new choice replaces whatever the device had", () => {
    const out = applySessionPolicy([session()], { marker: remembered(10 * DAY), choice: false, now: NOW, secure: true });
    expect(find(out, MARKER_COOKIE)?.value).toBe(`s.${NOW}`);
    expect("maxAge" in (find(out, "sb-test-auth-token")?.options ?? {})).toBe(false);
  });

  it("through an emailed link, with no box to tick: the short, safe default", () => {
    const out = applySessionPolicy([session()], { marker: undefined, now: NOW, secure: true });
    expect(find(out, MARKER_COOKIE)?.value).toBe(`s.${NOW}`);
    expect("maxAge" in (find(out, "sb-test-auth-token")?.options ?? {})).toBe(false);
  });
});

describe("applySessionPolicy — a token refresh", () => {
  it("keeps a remembered device remembered, with the time that is LEFT, not a fresh 90 days", () => {
    const out = applySessionPolicy([session()], { marker: remembered(30 * DAY), now: NOW, secure: true });
    expect(find(out, "sb-test-auth-token")?.options?.maxAge).toBe(60 * DAY);
    expect(find(out, MARKER_COOKIE)).toBeUndefined();
  });

  it("never turns an un-remembered device into a remembered one — the bug this module exists to prevent", () => {
    const out = applySessionPolicy([session()], { marker: unremembered(2 * HOUR), now: NOW, secure: true });
    expect("maxAge" in (find(out, "sb-test-auth-token")?.options ?? {})).toBe(false);
    expect(find(out, MARKER_COOKIE)).toBeUndefined();
  });

  it("starts a new un-remembered session when the marker has run out", () => {
    const out = applySessionPolicy([session()], { marker: remembered(91 * DAY), now: NOW, secure: true });
    expect(find(out, MARKER_COOKIE)?.value).toBe(`s.${NOW}`);
    expect("maxAge" in (find(out, "sb-test-auth-token")?.options ?? {})).toBe(false);
  });
});

describe("applySessionPolicy — what it leaves alone", () => {
  it("passes deletions through untouched, and adds no marker to a sign-out", () => {
    const batch = [deletion("sb-test-auth-token"), deletion("sb-test-auth-token.1")];
    expect(applySessionPolicy(batch, { marker: remembered(DAY), choice: true, now: NOW, secure: true })).toEqual(batch);
    expect(applySessionPolicy(batch, { marker: undefined, now: NOW, secure: true })).toEqual(batch);
  });

  it("gives the PKCE verifier the device's life but starts no session for it", () => {
    const out = applySessionPolicy([session("sb-test-auth-token-code-verifier", "v")], { marker: undefined, choice: true, now: NOW, secure: true });
    expect(out).toHaveLength(1);
    expect("maxAge" in (out[0].options ?? {})).toBe(false);
  });

  it("does not touch a cookie that is not Supabase's", () => {
    const other: CookieToSet = { name: "theme", value: "dark", options: { maxAge: 5 } };
    expect(applySessionPolicy([other], { marker: unremembered(0), now: NOW, secure: true })).toEqual([other]);
  });

  it("does not mutate what it was given", () => {
    const input = [session()];
    applySessionPolicy(input, { marker: undefined, choice: false, now: NOW, secure: true });
    expect(input[0].options?.maxAge).toBe(400 * DAY);
  });
});

describe("helpers", () => {
  it("markerCookie is a session cookie unless the device is remembered", () => {
    expect("maxAge" in (markerCookie({ remembered: false, issuedAt: NOW }, true).options ?? {})).toBe(false);
    expect(markerCookie({ remembered: true, issuedAt: NOW }, true).options?.maxAge).toBeGreaterThan(0);
  });

  it("clearedCookie expires a cookie on every path", () => {
    expect(clearedCookie("x")).toEqual({ name: "x", value: "", options: { path: "/", maxAge: 0 } });
  });
});
