// A phone gets the website's phone design at the same address; everything else
// gets the laptop design, and the phone pages are never an address of their own.

import { describe, expect, it } from "vitest";
import { PHONE_PAGES, isWebsitePage, phonePageFor, websiteAddressOf } from "./website-design";

describe("phonePageFor", () => {
  it("shows a phone the phone page for each of the six website pages", () => {
    expect(phonePageFor("/", "mobile")).toBe(PHONE_PAGES);
    expect(phonePageFor("/meet-rahat", "mobile")).toBe(`${PHONE_PAGES}/meet-rahat`);
    expect(phonePageFor("/our-journey", "mobile")).toBe(`${PHONE_PAGES}/our-journey`);
    expect(phonePageFor("/trust", "mobile")).toBe(`${PHONE_PAGES}/trust`);
    expect(phonePageFor("/privacy", "mobile")).toBe(`${PHONE_PAGES}/privacy`);
    expect(phonePageFor("/terms", "mobile")).toBe(`${PHONE_PAGES}/terms`);
  });

  it("keeps tablets, laptops and desktops on the laptop design", () => {
    expect(phonePageFor("/", "tablet")).toBeNull();
    expect(phonePageFor("/", undefined)).toBeNull();
    expect(phonePageFor("/trust", "smarttv")).toBeNull();
  });

  it("leaves every other address alone, on a phone too", () => {
    expect(phonePageFor("/sign-in", "mobile")).toBeNull();
    expect(phonePageFor("/dev-school", "mobile")).toBeNull();
    expect(phonePageFor("/apply/dev-school", "mobile")).toBeNull();
    expect(phonePageFor("/trusted", "mobile")).toBeNull();
  });
});

describe("websiteAddressOf", () => {
  it("sends a phone page opened directly to the address it belongs to", () => {
    expect(websiteAddressOf(PHONE_PAGES)).toBe("/");
    expect(websiteAddressOf(`${PHONE_PAGES}/meet-rahat`)).toBe("/meet-rahat");
    expect(websiteAddressOf(`${PHONE_PAGES}/terms`)).toBe("/terms");
    expect(websiteAddressOf(`${PHONE_PAGES}/nothing-here`)).toBe("/");
  });

  it("leaves the website's pictures and every other address alone", () => {
    expect(websiteAddressOf("/marketing/home.webp")).toBeNull();
    expect(websiteAddressOf("/marketing/phonebook")).toBeNull();
    expect(websiteAddressOf("/meet-rahat")).toBeNull();
  });
});

describe("isWebsitePage", () => {
  it("knows the six pages and nothing that merely resembles them", () => {
    expect(["/", "/meet-rahat", "/our-journey", "/trust", "/privacy", "/terms"].every(isWebsitePage)).toBe(true);
    expect(isWebsitePage("/trust/")).toBe(false);
    expect(isWebsitePage("/meet")).toBe(false);
  });
});
