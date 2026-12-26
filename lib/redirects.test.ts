import { describe, it, expect } from "vitest";
import { busDestination, destinationFor, safeNext, teamDestination, viaEntry, yourBusPath } from "./redirects";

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

describe("destinationFor", () => {
  it("honours an address beneath the person's own school, query intact", () => {
    expect(destinationFor("/sunrise", "sunrise")).toBe("/sunrise");
    expect(
      destinationFor("/sunrise/classes/c1/attendance?day=2026-09-01", "sunrise"),
    ).toBe("/sunrise/classes/c1/attendance?day=2026-09-01");
  });

  it("sends a non-existent or mistyped address home instead of to a 404", () => {
    // The walkthrough bug: /login is read as "the school called login".
    expect(destinationFor("/login", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/sunrse/classes/c1", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/app/classes/c1", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/", "sunrise")).toBe("/sunrise");
  });

  it("treats another school's address exactly like a typo", () => {
    expect(destinationFor("/moonrise/classes/c1", "sunrise")).toBe("/sunrise");
  });

  it("goes home when nothing was remembered", () => {
    expect(destinationFor(null, "sunrise")).toBe("/sunrise");
    expect(destinationFor(undefined, null)).toBe("/parent");
    expect(destinationFor("", "sunrise")).toBe("/sunrise");
  });

  it("allows the parent surface for a parent and for staff alike", () => {
    expect(destinationFor("/parent", null)).toBe("/parent");
    expect(destinationFor("/parent/children?x=1", null)).toBe("/parent/children?x=1");
    expect(destinationFor("/parent", "sunrise")).toBe("/parent");
  });

  it("does not mistake a lookalike for the parent surface", () => {
    expect(destinationFor("/parentx", null)).toBe("/parent");
    expect(destinationFor("/parentx", "sunrise")).toBe("/sunrise");
  });

  it("sends a person with no school to /parent when a school address was remembered", () => {
    expect(destinationFor("/sunrise/classes/c1", null)).toBe("/parent");
  });

  it("resolves dot segments before checking, so a path cannot climb out of the school", () => {
    // A browser resolves these; a check on the raw string would pass them.
    expect(destinationFor("/sunrise/../moonrise/x", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/sunrise/%2e%2e/moonrise/x", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/sunrise/%2E%2E/parent", "sunrise")).toBe("/parent");
    expect(destinationFor("/sunrise/./classes", "sunrise")).toBe("/sunrise/classes");
  });

  it("rejects encoded or doubled slashes and backslashes in the path", () => {
    expect(destinationFor("/sunrise/..%2fmoonrise", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/sunrise/..%5cmoonrise", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/sunrise//evil.example.com", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/sunrise\\..\\moonrise", "sunrise")).toBe("/sunrise");
  });

  it("leaves an encoded slash in the QUERY alone", () => {
    expect(destinationFor("/sunrise/classes?from=a%2Fb", "sunrise")).toBe(
      "/sunrise/classes?from=a%2Fb",
    );
  });

  it("keeps the open-redirect guard", () => {
    expect(destinationFor("https://evil.example.com", "sunrise")).toBe("/sunrise");
    expect(destinationFor("//evil.example.com", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/\\evil.example.com", "sunrise")).toBe("/sunrise");
    expect(destinationFor("/sunrise\r\nSet-Cookie: x=1", "sunrise")).toBe("/sunrise");
  });

  it("forgives the slug's case and restores its real spelling", () => {
    expect(destinationFor("/Sunrise/classes/c1", "sunrise")).toBe("/sunrise/classes/c1");
  });

  it("returns a percent-encoded address, safe for a Location header", () => {
    expect(destinationFor("/sunrise/students?q=अनु", "sunrise")).toBe(
      "/sunrise/students?q=%E0%A4%85%E0%A4%A8%E0%A5%81",
    );
  });

  it("never returns /app or /sign-in, whatever was remembered (no loops)", () => {
    for (const next of ["/app", "/app?next=/app", "/sign-in", "/sign-in?next=/app"]) {
      expect(destinationFor(next, "sunrise")).toBe("/sunrise");
      expect(destinationFor(next, null)).toBe("/parent");
    }
  });
});

describe("destinationFor — an admin", () => {
  it("lands an admin on the school's set-up area", () => {
    expect(destinationFor(null, "sunrise", true)).toBe("/sunrise/admin");
    expect(destinationFor("", "sunrise", true)).toBe("/sunrise/admin");
  });

  it("still honours an address beneath the admin's own school", () => {
    expect(destinationFor("/sunrise/students", "sunrise", true)).toBe("/sunrise/students");
    expect(destinationFor("/sunrise/admin/staff", "sunrise", true)).toBe("/sunrise/admin/staff");
  });

  it("sends junk, another school and the entry points to the set-up area", () => {
    for (const next of ["/login", "/moonrise/classes/c1", "/app", "/sign-in", "https://evil.example.com"]) {
      expect(destinationFor(next, "sunrise", true), next).toBe("/sunrise/admin");
    }
  });

  it("changes nothing for a principal or teacher, or for a parent", () => {
    expect(destinationFor(null, "sunrise", false)).toBe("/sunrise");
    expect(destinationFor(null, "sunrise")).toBe("/sunrise");
    expect(destinationFor(null, null, true)).toBe("/parent");
  });
});

describe("viaEntry", () => {
  it("is /app when nothing, or nothing safe, was remembered", () => {
    expect(viaEntry(null)).toBe("/app");
    expect(viaEntry("https://evil.example.com")).toBe("/app");
    expect(viaEntry("//evil.example.com")).toBe("/app");
  });

  it("leaves /app alone, with or without its own next", () => {
    expect(viaEntry("/app")).toBe("/app");
    expect(viaEntry("/app?next=%2Fsunrise")).toBe("/app?next=%2Fsunrise");
  });

  it("wraps any other address once, encoded the way AuthForm encodes it", () => {
    expect(viaEntry("/login")).toBe("/app?next=%2Flogin");
    expect(viaEntry("/sunrise/classes/c1/attendance?day=2026-09-01")).toBe(
      "/app?next=%2Fsunrise%2Fclasses%2Fc1%2Fattendance%3Fday%3D2026-09-01",
    );
  });
});

describe("the whole sign-in round trip", () => {
  /**
   * Replays every hop an address makes, with the same encode/decode calls the
   * real code uses, and asserts it comes back unchanged. This is what keeps a
   * bookmarked or expired-tab address working (the must-not-regress case).
   */
  function roundTrip(requested: string, schoolSlug: string | null): string {
    // 1. middleware: /sign-in?next=<path + search>
    const signIn = new URL("http://localhost/sign-in");
    signIn.searchParams.set("next", requested);
    // 2. sign-in page reads it; AuthForm puts it in the emailed link
    const remembered = new URL(signIn.toString()).searchParams.get("next")!;
    const emailed = `http://localhost/auth/callback?next=${encodeURIComponent(remembered)}`;
    // 3. callback reads it and routes through the entry point
    const atCallback = new URL(emailed).searchParams.get("next");
    const entry = new URL(viaEntry(atCallback), "http://localhost");
    expect(entry.pathname).toBe("/app");
    // 4. /app reads its own next and decides
    return destinationFor(entry.searchParams.get("next"), schoolSlug);
  }

  it("returns a real address of the person's own school exactly", () => {
    const wanted = "/sunrise/classes/c1/attendance?day=2026-09-01&tab=marks";
    expect(roundTrip(wanted, "sunrise")).toBe(wanted);
  });

  it("ends at home for /login, another school, and a parent with a school address", () => {
    expect(roundTrip("/login", "sunrise")).toBe("/sunrise");
    expect(roundTrip("/moonrise/classes/c1", "sunrise")).toBe("/sunrise");
    expect(roundTrip("/sunrise/classes/c1", null)).toBe("/parent");
  });

  it("still delivers a parent to /parent", () => {
    expect(roundTrip("/parent", null)).toBe("/parent");
  });
});

describe("teamDestination", () => {
  it("is the team's home when nothing was remembered", () => {
    expect(teamDestination(undefined)).toBe("/team");
    expect(teamDestination(null)).toBe("/team");
    expect(teamDestination("")).toBe("/team");
  });

  it("honours an address at or beneath the team's area, with its query", () => {
    expect(teamDestination("/team")).toBe("/team");
    expect(teamDestination("/team/schools/abc?tab=notes")).toBe("/team/schools/abc?tab=notes");
  });

  it("never goes anywhere else: a school, the parent side, a look-alike or another origin", () => {
    for (const next of [
      "/sunrise",
      "/parent",
      "/teams",
      "/team-notes",
      "/Team",
      "//evil.example.com/team",
      "https://evil.example.com/team",
      "/\\evil.example.com",
      "/team/../sunrise",
      "/team/%2e%2e/sunrise",
      "/team%2fx",
      "/team/x\\y",
    ]) {
      expect(teamDestination(next), next).toBe("/team");
    }
  });
});

describe("busDestination — where a driver or a marshal lands", () => {
  it("is Your bus at their school, whatever address of a school was remembered", () => {
    expect(yourBusPath("sunrise")).toBe("/sunrise/your-bus");
    for (const next of [undefined, null, "", "/sunrise/your-bus", "/sunrise/students", "/sunrise/admin", "/moonrise", "/parents", "/parentside"]) {
      expect(busDestination(next, "sunrise"), String(next)).toBe("/sunrise/your-bus");
    }
  });

  it("is the parent side only when the address names it, query intact", () => {
    expect(busDestination("/parent", "sunrise")).toBe("/parent");
    expect(busDestination("/parent/s1?tab=fees", "sunrise")).toBe("/parent/s1?tab=fees");
  });

  it("never leaves Rahat", () => {
    for (const next of ["https://evil.example.com/parent", "//evil.example.com/parent", "/\\evil.example.com", "/parent/../sunrise/students"]) {
      expect(busDestination(next, "sunrise"), next).toBe("/sunrise/your-bus");
    }
  });
});
