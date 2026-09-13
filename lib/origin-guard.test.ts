import { describe, expect, it } from "vitest";
import { crossSiteOrigin } from "./origin-guard";

describe("crossSiteOrigin — the explicit layer beside SameSite=Lax", () => {
  it("the app posting to itself is not cross-site", () => {
    expect(crossSiteOrigin("https://rahat.school", "rahat.school")).toBe(false);
    // Path and trailing slash on the Origin are noise; only the host is compared.
    expect(crossSiteOrigin("https://rahat.school/", "rahat.school")).toBe(false);
    // Local development, port matched on both sides.
    expect(crossSiteOrigin("http://localhost:3000", "localhost:3000")).toBe(false);
  });

  it("an absent Origin is not cross-site — non-browser clients omit it, and auth still gates them", () => {
    expect(crossSiteOrigin(null, "rahat.school")).toBe(false);
  });

  it("another site posting at us IS cross-site", () => {
    expect(crossSiteOrigin("https://evil.example", "rahat.school")).toBe(true);
    // A subdomain is a different host, and so is a different scheme's host:port.
    expect(crossSiteOrigin("https://rahat.school.evil.example", "rahat.school")).toBe(true);
  });

  it("the same host on a different port is cross-site — ports are part of the origin", () => {
    expect(crossSiteOrigin("http://localhost:3001", "localhost:3000")).toBe(true);
  });

  it("an unparseable Origin fails CLOSED", () => {
    expect(crossSiteOrigin("not a url", "rahat.school")).toBe(true);
    // The literal `null` an opaque origin (sandboxed iframe) sends.
    expect(crossSiteOrigin("null", "rahat.school")).toBe(true);
    // A parseable URL with no host at all (an opaque scheme) is refused too.
    expect(crossSiteOrigin("data:text/html,x", "rahat.school")).toBe(true);
  });

  it("a missing Host header with an Origin present is cross-site, not a free pass", () => {
    expect(crossSiteOrigin("https://rahat.school", null)).toBe(true);
  });
});
