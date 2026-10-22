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

const visit = (path: string, agent: string) => middleware(new NextRequest(`https://app.userahat.com${path}`, { headers: { "user-agent": agent } }));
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
    expect(shown(await visit("/", ANDROID_CHROME))).toBe("https://app.userahat.com/marketing/phone");
    expect(shown(await visit("/trust", IPHONE_SAFARI))).toBe("https://app.userahat.com/marketing/phone/trust");
  });

  it("keeps the address's query on the phone page", async () => {
    expect(shown(await visit("/meet-rahat?ref=qr", ANDROID_CHROME))).toBe("https://app.userahat.com/marketing/phone/meet-rahat?ref=qr");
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
    expect((await visit("/sign-in", ANDROID_CHROME)).headers.get("vary")).toBeNull();
  });

  it("never changes the design of anything but the six website pages", async () => {
    expect(shown(await visit("/sign-in", ANDROID_CHROME))).toBeNull();
    expect(shown(await visit("/apply/dev-school", ANDROID_CHROME))).toBeNull();
  });

  it("sends a phone page opened directly to the address it belongs to", async () => {
    const res = await visit("/marketing/phone/meet-rahat", WINDOWS_CHROME);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://app.userahat.com/meet-rahat");
    expect((await visit("/marketing/phone", ANDROID_CHROME)).headers.get("location")).toBe("https://app.userahat.com/");
  });
});
