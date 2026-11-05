import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Who is asking, in the school named in the address (#34): one person who
 * works at two schools gets, on each school's address, that school's staff
 * row and nothing of the other's. RLS (schools are readable only by their
 * members) is proven in the tenant-isolation suite; here, that the school is
 * the address's and the staff row is read in that school only, and that a
 * failed read is never taken for "not staff" (#33).
 */

const { mockedCreateClient, mockSchoolBySlug } = vi.hoisted(() => ({
  mockedCreateClient: vi.fn(),
  mockSchoolBySlug: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));
vi.mock("@/lib/supabase/access", () => ({ schoolBySlug: mockSchoolBySlug }));

import { staffActorAt, staffForAction, staffForPage } from "./staff-actor";

const SUNRISE = { id: "school-sunrise", slug: "sunrise" };
const RIVERSIDE = { id: "school-riverside", slug: "riverside" };
// The same person's two staff rows: a teacher at Sunrise, the office at Riverside.
const ROWS: Record<string, { id: string; role: string; full_name: string }> = {
  [SUNRISE.id]: { id: "staff-at-sunrise", role: "teacher", full_name: "Neeta Sharma" },
  [RIVERSIDE.id]: { id: "staff-at-riverside", role: "office", full_name: "Neeta Sharma" },
};

/** A client that answers like the database: the school by its address, and
 * the person's staff row in whichever school the query names. */
function clientFor(extra: MockResponses = {}) {
  const schoolOf = (slug: unknown, id: unknown) => [SUNRISE, RIVERSIDE].find((s) => s.slug === slug || s.id === id) ?? null;
  const filter = (chain: { method: string; args: unknown[] }[], column: string) =>
    chain.find((c) => c.method === "eq" && c.args[0] === column)?.args[1];
  const supabase = createMockSupabase({
    user: { id: "user-neeta" },
    responses: {
      "schools.select": (chain) => ({ data: schoolOf(filter(chain, "slug"), filter(chain, "id")) }),
      "staff.select": (chain) => ({
        data: filter(chain, "user_id") === "user-neeta" ? (ROWS[String(filter(chain, "school_id"))] ?? null) : null,
      }),
      ...extra,
    },
  });
  mockedCreateClient.mockResolvedValue(supabase);
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSchoolBySlug.mockImplementation(async (slug: string) => [SUNRISE, RIVERSIDE].find((s) => s.slug === slug) ?? null);
});

describe("staffForAction: one person in two schools (#34)", () => {
  it("answers with the staff row of the school in the address, each time", async () => {
    clientFor();
    expect(await staffForAction("sunrise")).toMatchObject({
      ok: true,
      actor: { schoolId: SUNRISE.id, slug: "sunrise", staffId: "staff-at-sunrise", role: "teacher" },
    });
    expect(await staffForAction("riverside")).toMatchObject({
      ok: true,
      actor: { schoolId: RIVERSIDE.id, slug: "riverside", staffId: "staff-at-riverside", role: "office" },
    });
  });

  it("finds nothing for a school the person is not in, or a mistyped one, and says the same for both", async () => {
    clientFor();
    expect(await staffForAction("elsewhere")).toEqual({ ok: false, refusal: "not_staff" });
  });

  it("asks a signed-out person to sign in, and never takes a failed read for 'not staff' (#33)", async () => {
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user: null }));
    expect(await staffForAction("sunrise")).toEqual({ ok: false, refusal: "sign_in" });
    clientFor({ "schools.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await staffForAction("sunrise")).toEqual({ ok: false, refusal: "try_again" });
    clientFor({ "staff.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await staffForAction("sunrise")).toEqual({ ok: false, refusal: "try_again" });
  });
});

describe("staffActorAt: a person already known, for Rahat's clock while they are away", () => {
  it("reads the school by its id and the person's row there, without asking Supabase Auth who is signed in", async () => {
    const supabase = clientFor();
    const auth = vi.spyOn(supabase.auth, "getUser");
    expect(await staffActorAt(supabase as never, "user-neeta", { id: RIVERSIDE.id })).toMatchObject({
      ok: true,
      actor: { schoolId: RIVERSIDE.id, slug: "riverside", staffId: "staff-at-riverside", role: "office" },
    });
    expect(await staffActorAt(supabase as never, "user-someone-else", { id: RIVERSIDE.id })).toEqual({ ok: false, refusal: "not_staff" });
    expect(auth).not.toHaveBeenCalled();
  });
});

describe("staffForPage: one person in two schools (#34)", () => {
  it("answers with the staff row of the school in the address, or null", async () => {
    clientFor();
    expect(await staffForPage("riverside")).toMatchObject({ schoolId: RIVERSIDE.id, staffId: "staff-at-riverside", role: "office" });
    expect(await staffForPage("sunrise")).toMatchObject({ schoolId: SUNRISE.id, staffId: "staff-at-sunrise", role: "teacher" });
    expect(await staffForPage("elsewhere")).toBeNull();
  });

  it("throws on a failed read, to the 'couldn't load' screen, instead of answering not found", async () => {
    clientFor({ "staff.select": { error: { code: "08006", message: "connection failure" } } });
    await expect(staffForPage("sunrise")).rejects.toThrow(/read failed/);
  });
});
