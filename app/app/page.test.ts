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
async function destination(): Promise<string> {
  try {
    await AppEntry();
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
    mockCurrentSchool.mockResolvedValue({ id: "school-1", slug: "sunrise" });
    expect(await destination()).toBe("/sunrise");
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
