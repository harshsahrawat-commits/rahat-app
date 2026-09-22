import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The /app fork. This entry point is the only thing standing between a
 * signed-in user and a surface: staff go to their school dashboard, and anyone
 * with no school membership is a parent.
 *
 * The rule under test is a LOOP, not a preference. Middleware redirects a
 * signed-in user off /sign-in, so sending a school-less user there from here
 * bounces them straight back to /app — forever. The destination for "no school"
 * has to be a real surface.
 *
 * `redirect()` never returns in Next; the mock below throws the way the real
 * one does, so a page that falls through to a second redirect fails loudly
 * instead of quietly reading `null.slug`.
 */

type RedirectSignal = { __redirect: string };

const { mockRedirect, mockCurrentSchool } = vi.hoisted(() => ({
  mockRedirect: vi.fn((path: string) => {
    throw { __redirect: path } satisfies { __redirect: string };
  }),
  mockCurrentSchool: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("@/lib/supabase/access", () => ({ currentSchool: mockCurrentSchool }));

import AppEntry from "./page";

function isRedirect(e: unknown): e is RedirectSignal {
  return typeof e === "object" && e !== null && "__redirect" in e;
}

/** Run the page and report where it sent the user. */
async function destination(next?: string | string[]): Promise<string> {
  try {
    await AppEntry({ searchParams: Promise.resolve(next === undefined ? {} : { next }) });
  } catch (e) {
    if (isRedirect(e)) return e.__redirect;
    throw e;
  }
  throw new Error("the page returned without redirecting");
}

beforeEach(() => {
  mockRedirect.mockClear();
  mockCurrentSchool.mockReset();
});

describe("/app — the entry fork", () => {
  it("sends a staff member to their school dashboard", async () => {
    mockCurrentSchool.mockResolvedValue({ id: "school-1", slug: "sunrise", role: "principal" });
    expect(await destination()).toBe("/sunrise");
  });

  it("sends an admin to the school's set-up area", async () => {
    mockCurrentSchool.mockResolvedValue({ id: "school-1", slug: "sunrise", role: "admin" });
    expect(await destination()).toBe("/sunrise/admin");
    expect(await destination("/sunrise/students")).toBe("/sunrise/students");
    expect(await destination("/login")).toBe("/sunrise/admin");
  });

  it("sends a user with no school membership to /parent, never back to /sign-in", async () => {
    mockCurrentSchool.mockResolvedValue(null);

    const dest = await destination();

    expect(dest).toBe("/parent");
    // Named explicitly: /sign-in is the destination that loops, because
    // middleware sends a signed-in user straight back here.
    expect(dest).not.toBe("/sign-in");
  });

  it("redirects exactly once", async () => {
    mockCurrentSchool.mockResolvedValue(null);
    await destination();
    expect(mockRedirect).toHaveBeenCalledTimes(1);
  });
});

// destinationFor (lib/redirects) is deliberately NOT mocked: these prove the page
// wires the real rule to the real school lookup. The rule's own edge cases are
// in lib/redirects.test.ts.
describe("/app — a remembered address", () => {
  it("honours an address beneath the person's own school, query intact", async () => {
    mockCurrentSchool.mockResolvedValue({ id: "school-1", slug: "sunrise", role: "principal" });
    expect(await destination("/sunrise/classes/c1/attendance?day=2026-09-01")).toBe(
      "/sunrise/classes/c1/attendance?day=2026-09-01",
    );
  });

  it("sends /login, a typo, and another school's address home", async () => {
    mockCurrentSchool.mockResolvedValue({ id: "school-1", slug: "sunrise", role: "principal" });
    expect(await destination("/login")).toBe("/sunrise");
    expect(await destination("/sunrse")).toBe("/sunrise");
    expect(await destination("/moonrise/classes/c1")).toBe("/sunrise");
  });

  it("delivers an invited parent to /parent", async () => {
    mockCurrentSchool.mockResolvedValue(null);
    expect(await destination("/parent")).toBe("/parent");
  });

  it("sends a person with no school to /parent when a school address was remembered", async () => {
    mockCurrentSchool.mockResolvedValue(null);
    expect(await destination("/sunrise/classes/c1")).toBe("/parent");
  });

  it("ignores an outside website", async () => {
    mockCurrentSchool.mockResolvedValue({ id: "school-1", slug: "sunrise", role: "principal" });
    expect(await destination("https://evil.example.com")).toBe("/sunrise");
    expect(await destination("//evil.example.com")).toBe("/sunrise");
  });

  it("takes the first value of a repeated ?next", async () => {
    mockCurrentSchool.mockResolvedValue({ id: "school-1", slug: "sunrise", role: "principal" });
    expect(await destination(["/sunrise/students", "/moonrise"])).toBe("/sunrise/students");
  });

  it("cannot be pointed back at itself: /app?next=/app goes home, in one redirect", async () => {
    mockCurrentSchool.mockResolvedValue({ id: "school-1", slug: "sunrise", role: "principal" });
    expect(await destination("/app?next=/app")).toBe("/sunrise");
    expect(mockRedirect).toHaveBeenCalledTimes(1);
  });
});
