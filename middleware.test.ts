// The website's two designs at one address: a phone is shown the phone pages,
// everything else the laptop pages, and the phone pages are never an address of
// their own. Run without Supabase settings, as a Preview is, so the public pages
// pass straight through the session refresh.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36";
const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const WINDOWS_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";

// The website lives at userahat.com (lib/site-address.ts); a real request names
// its address in the Host header, which a NextRequest made in a test leaves out.
const visit = (path: string, agent: string) =>
  middleware(new NextRequest(`https://userahat.com${path}`, { headers: { "user-agent": agent, host: "userahat.com" } }));
const shown = (res: Response) => res.headers.get("x-middleware-rewrite");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("middleware — the website on a phone", () => {
  it("shows an Android phone and an iPhone the phone page at the same address", async () => {
    expect(shown(await visit("/", ANDROID_CHROME))).toBe("https://userahat.com/marketing/phone");
    expect(shown(await visit("/trust", IPHONE_SAFARI))).toBe("https://userahat.com/marketing/phone/trust");
  });

  it("keeps the address's query on the phone page", async () => {
    expect(shown(await visit("/meet-rahat?ref=qr", ANDROID_CHROME))).toBe("https://userahat.com/marketing/phone/meet-rahat?ref=qr");
  });

  it("shows an iPad and a computer the laptop design", async () => {
    for (const agent of [IPAD_SAFARI, WINDOWS_CHROME]) {
      const res = await visit("/our-journey", agent);
      expect(shown(res)).toBeNull();
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("tells shared caches that a website page depends on the device, and nothing else", async () => {
    expect((await visit("/privacy", WINDOWS_CHROME)).headers.get("vary")).toBe("User-Agent");
    expect((await visit("/privacy", ANDROID_CHROME)).headers.get("vary")).toBe("User-Agent");
    const signIn = await middleware(new NextRequest("https://app.userahat.com/sign-in", { headers: { "user-agent": ANDROID_CHROME, host: "app.userahat.com" } }));
    expect(signIn.headers.get("vary")).toBeNull();
  });

  it("never changes the design of anything but the six website pages", async () => {
    const atApp = (path: string) =>
      middleware(new NextRequest(`https://app.userahat.com${path}`, { headers: { "user-agent": ANDROID_CHROME, host: "app.userahat.com" } }));
    expect(shown(await atApp("/sign-in"))).toBeNull();
    expect(shown(await atApp("/apply/dev-school"))).toBeNull();
  });

  it("sends a phone page opened directly to the address it belongs to", async () => {
    const res = await visit("/marketing/phone/meet-rahat", WINDOWS_CHROME);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://userahat.com/meet-rahat");
    expect((await visit("/marketing/phone", ANDROID_CHROME)).headers.get("location")).toBe("https://userahat.com/");
  });
});

describe("middleware — the website at userahat.com, the product at app.userahat.com", () => {
  const at = (host: string, path: string, init: { method?: string; origin?: string } = {}) =>
    middleware(
      new NextRequest(`https://${host}${path}`, {
        method: init.method ?? "GET",
        headers: { host, "user-agent": WINDOWS_CHROME, ...(init.origin ? { origin: init.origin } : {}) },
      }),
    );

  it("sends an old website address on the product to userahat.com for good", async () => {
    const res = await at("app.userahat.com", "/trust?ref=qr");
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://userahat.com/trust?ref=qr");
  });

  it("opens the product's front door at app.userahat.com/, not the website", async () => {
    const res = await at("app.userahat.com", "/");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://app.userahat.com/app");
  });

  it("sends the product's addresses typed on userahat.com to app.userahat.com", async () => {
    const res = await at("userahat.com", "/apply/dev-school");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://app.userahat.com/apply/dev-school");
  });

  it("lets the website's waitlist form send from userahat.com, and still refuses another site", async () => {
    const own = await at("userahat.com", "/api/waitlist", { method: "POST", origin: "https://userahat.com" });
    expect(own.status).not.toBe(403);
    expect(own.headers.get("location")).toBeNull();
    expect(own.headers.get("x-middleware-next")).toBe("1");
    const stranger = await at("userahat.com", "/api/waitlist", { method: "POST", origin: "https://evil.example" });
    expect(stranger.status).toBe(403);
    // To the origin guard the product is another site, so a post from there is refused too.
    const fromApp = await at("userahat.com", "/api/waitlist", { method: "POST", origin: "https://app.userahat.com" });
    expect(fromApp.status).toBe(403);
  });

  it("keeps a school's admission form at app.userahat.com, where its QR code points", async () => {
    const res = await at("app.userahat.com", "/apply/dev-school");
    expect(res.headers.get("location")).toBeNull();
  });
});
