import { describe, expect, it } from "vitest";
import sitemap from "./sitemap";

describe("sitemap.xml", () => {
  it("lists every public page on the app host, not the parked apex", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://app.userahat.com/",
      "https://app.userahat.com/meet-rahat",
      "https://app.userahat.com/our-journey",
      "https://app.userahat.com/trust",
      "https://app.userahat.com/privacy",
      "https://app.userahat.com/terms",
    ]);
  });

  it("lists no signed-in surface", () => {
    const paths = sitemap().map((entry) => new URL(entry.url).pathname);
    expect(paths).not.toContain("/parent");
    expect(paths).not.toContain("/app");
  });
});
