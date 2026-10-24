import { describe, expect, it } from "vitest";
import { addressRedirect, APP_HOST, WEBSITE_HOST } from "./site-address";

const WEBSITE_PAGES = ["/", "/meet-rahat", "/our-journey", "/trust", "/privacy", "/terms"];

describe("addressRedirect — userahat.com, the website", () => {
  it("serves the six website pages and the waitlist's address where they are", () => {
    for (const path of [...WEBSITE_PAGES, "/api/waitlist"]) {
      expect(addressRedirect(WEBSITE_HOST, path, ""), path).toBeNull();
    }
  });

  it("leaves a phone page opened directly to the middleware, which sends it on at this address", () => {
    expect(addressRedirect(WEBSITE_HOST, "/marketing/phone/trust", "")).toBeNull();
  });

  it("sends every address of the product to app.userahat.com, keeping path and query, for now only", () => {
    for (const path of ["/sign-in", "/sign-in/team", "/sign-up", "/app", "/parent", "/dev-school/students", "/apply/dev-school", "/api/health", "/api/apply/dev-school", "/meet-rahat-school"]) {
      expect(addressRedirect(WEBSITE_HOST, path, "?x=1"), path).toEqual({ url: `https://app.userahat.com${path}?x=1`, status: 307 });
    }
  });
});

describe("addressRedirect — app.userahat.com, the product", () => {
  it("sends the website's five other pages to userahat.com for good, keeping the query", () => {
    for (const path of WEBSITE_PAGES.filter((path) => path !== "/")) {
      expect(addressRedirect(APP_HOST, path, "?ref=qr"), path).toEqual({ url: `https://userahat.com${path}?ref=qr`, status: 308 });
    }
  });

  it("opens the product at its front door, because welcome emails say 'open app.userahat.com'", () => {
    expect(addressRedirect(APP_HOST, "/", "")).toEqual({ url: "https://app.userahat.com/app", status: 307 });
  });

  it("sends a website phone page opened here to the website address it belongs to", () => {
    expect(addressRedirect(APP_HOST, "/marketing/phone/trust", "")).toEqual({ url: "https://userahat.com/trust", status: 307 });
    expect(addressRedirect(APP_HOST, "/marketing/phone", "")).toEqual({ url: "https://userahat.com/", status: 307 });
  });

  it("keeps a school's admission form where its printed QR code points, for good", () => {
    for (const path of ["/apply/dev-school", "/apply/dev-school/status", "/apply/dev-school/lists", "/api/apply/dev-school"]) {
      expect(addressRedirect(APP_HOST, path, ""), path).toBeNull();
    }
  });

  it("leaves the product's own pages alone", () => {
    for (const path of ["/sign-in", "/sign-in/team", "/sign-up", "/app", "/parent", "/dev-school", "/dev-school/students", "/api/health", "/api/waitlist", "/auth/callback"]) {
      expect(addressRedirect(APP_HOST, path, ""), path).toBeNull();
    }
  });
});

describe("addressRedirect — anywhere else", () => {
  it("forwards www.userahat.com to the bare address, path and query kept", () => {
    expect(addressRedirect("www.userahat.com", "/trust", "?a=b")).toEqual({ url: "https://userahat.com/trust?a=b", status: 308 });
    expect(addressRedirect("www.userahat.com", "/sign-in", "")).toEqual({ url: "https://userahat.com/sign-in", status: 308 });
  });

  it("serves everything as before on the laptop, a Preview, or a request with no host", () => {
    for (const host of ["localhost:3000", "127.0.0.1:3000", "rahat-git-branch-harsh.vercel.app", "userahat.com.evil.example", null]) {
      for (const path of ["/", "/trust", "/sign-in", "/apply/dev-school"]) {
        expect(addressRedirect(host, path, ""), `${host} ${path}`).toBeNull();
      }
    }
  });
});
