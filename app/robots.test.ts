import { describe, expect, it } from "vitest";
import robots from "./robots";

describe("robots.txt", () => {
  it("points crawlers at the sitemap at the website's own address, userahat.com", () => {
    expect(robots().sitemap).toBe("https://userahat.com/sitemap.xml");
  });

  it("keeps the API surface out of the index", () => {
    const { rules } = robots();
    expect([rules].flat()).toContainEqual(
      expect.objectContaining({ userAgent: "*", disallow: ["/api/"] }),
    );
  });
});
