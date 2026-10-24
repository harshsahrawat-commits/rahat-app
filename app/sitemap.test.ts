import { describe, expect, it } from "vitest";
import sitemap from "./sitemap";

describe("sitemap.xml", () => {
  it("lists every website page at the website's own address, userahat.com", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://userahat.com/",
      "https://userahat.com/meet-rahat",
      "https://userahat.com/our-journey",
      "https://userahat.com/trust",
      "https://userahat.com/privacy",
      "https://userahat.com/terms",
    ]);
  });

  it("lists no signed-in surface", () => {
    const paths = sitemap().map((entry) => new URL(entry.url).pathname);
    expect(paths).not.toContain("/parent");
    expect(paths).not.toContain("/app");
  });
});
