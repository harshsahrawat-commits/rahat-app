import { describe, it, expect } from "vitest";
import { safeNext } from "./redirects";

describe("safeNext", () => {
  it("returns the fallback for null / undefined / empty", () => {
    expect(safeNext(null)).toBe("/app");
    expect(safeNext(undefined)).toBe("/app");
    expect(safeNext("")).toBe("/app");
  });

  it("preserves valid in-origin paths", () => {
    expect(safeNext("/app")).toBe("/app");
    expect(safeNext("/app/classes/abc")).toBe("/app/classes/abc");
    expect(safeNext("/app/classes/[id]/marks")).toBe("/app/classes/[id]/marks");
  });

  it("rejects absolute URLs (the actual open-redirect attack)", () => {
    expect(safeNext("https://evil.example.com")).toBe("/app");
    expect(safeNext("http://evil.example.com")).toBe("/app");
    expect(safeNext("javascript:alert(1)")).toBe("/app");
  });

  it("rejects protocol-relative URLs", () => {
    // "//evil.com" navigates to evil.com under most user agents.
    expect(safeNext("//evil.com")).toBe("/app");
    expect(safeNext("//evil.com/path")).toBe("/app");
  });

  it("rejects backslash-prefixed bypass attempts", () => {
    // Some browsers normalize "/\evil.com" to "//evil.com".
    expect(safeNext("/\\evil.com")).toBe("/app");
    // Multi-backslash variants trip the same prefix check.
    expect(safeNext("/\\\\evil.com")).toBe("/app");
  });

  it("rejects whitespace-prefixed inputs (caught by startsWith check)", () => {
    expect(safeNext(" /app")).toBe("/app");
    expect(safeNext("\t/app")).toBe("/app");
    expect(safeNext("\r\n//evil.com")).toBe("/app");
  });

  it("rejects whitespace embedded in a path (CR/LF response-splitting defense)", () => {
    // CR/LF in a redirect target could split the response and inject headers
    // if any downstream caller naively concatenates this into a Location.
    expect(safeNext("/foo\r\nLocation: https://evil.com")).toBe("/app");
    expect(safeNext("/foo\nbar")).toBe("/app");
    expect(safeNext("/foo\rbar")).toBe("/app");
    // Tabs and spaces also rejected — never appear in legitimate paths.
    expect(safeNext("/foo bar")).toBe("/app");
    expect(safeNext("/foo\tbar")).toBe("/app");
  });

  it("rejects multi-slash variants beyond simple //", () => {
    expect(safeNext("///evil.com")).toBe("/app");
    expect(safeNext("////evil.com")).toBe("/app");
  });

  it("preserves valid paths with allowed query/fragment/path syntax", () => {
    expect(safeNext("/")).toBe("/");
    expect(safeNext("/app?foo=bar")).toBe("/app?foo=bar");
    expect(safeNext("/app#section")).toBe("/app#section");
    expect(safeNext("/app/classes/abc-123?next=foo")).toBe(
      "/app/classes/abc-123?next=foo",
    );
    // @ in a path is just a path (not credentials — those are //user@host).
    expect(safeNext("/@harsh")).toBe("/@harsh");
  });

  it("respects a custom fallback", () => {
    expect(safeNext(null, "/sign-in")).toBe("/sign-in");
    expect(safeNext("https://evil.com", "/sign-in")).toBe("/sign-in");
  });
});
