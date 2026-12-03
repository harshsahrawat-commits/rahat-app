import { beforeEach, describe, expect, it, vi } from "vitest";
import { RELIEVING_WORDS } from "@/lib/leaving/relieving-letter";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * "Make the relieving letter" on a leaver's page in School set-up (L11b), as
 * a server action with Supabase and "who is asking" mocked: only the admin
 * asks, the letter is filled from the person's staff record and the
 * school's name, and create_staff_letter() makes it in the admin's own
 * Workspace. That only the admin may, and only for someone with a saved
 * last day, is the database's (migration 20261203090000, the
 * tenant-isolation suite).
 */

const { mockGateAdmin, mockRevalidatePath } = vi.hoisted(() => ({ mockGateAdmin: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { makeRelievingLetter } from "./relieving-letter";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const KHAN = id(2);
const LETTER = id(3);
const w = RELIEVING_WORDS;

const khan = { id: KHAN, full_name: "Imran Khan", email: "khan@school.test", joined_on: "2019-04-01", left_on: "2026-11-16", staff_designations: { name: "PGT Mathematics" } };

function admin(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: id(9) },
    responses: {
      "staff.select": { data: khan, error: null },
      "schools.select": { data: { name: "NextGen Public School" }, error: null },
      "rpc.create_staff_letter": { data: LETTER, error: null },
      ...responses,
    },
  });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "nextgen", staffId: id(9) } });
  return supabase;
}

type Node = { type?: string; text?: string; content?: Node[] };
const textOf = (n: Node): string => (n.text ?? "") + (n.content ?? []).map(textOf).join(" ");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Make the relieving letter on Mr Khan's page in School set-up", () => {
  it("check 1: makes a letter in the school's letterhead, filled with his name, post, the day he joined and his last day, in the admin's Workspace", async () => {
    const db = admin();
    const result = await makeRelievingLetter("nextgen", { staffId: KHAN });
    expect(result).toEqual({ ok: true, documentId: LETTER });
    const call = db.calls.find((c) => c.method === "rpc" && c.table === "rpc.create_staff_letter");
    expect(call).toBeDefined();
    const args = call!.args[0] as { p_school_id: string; p_staff: string; p_title: string; p_body: Node };
    expect(args.p_school_id).toBe(SCHOOL);
    expect(args.p_staff).toBe(KHAN);
    expect(args.p_title).toBe("Relieving letter: Imran Khan");
    expect(args.p_body.content?.[0]?.type).toBe("letterhead");
    const words = textOf(args.p_body);
    for (const fact of ["Imran Khan", "PGT Mathematics", "1 April 2019", "16 November 2026", "NextGen Public School"]) expect(words).toContain(fact);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/nextgen/admin/staff/${KHAN}`);
  });

  it("is not offered before his last day is saved", async () => {
    const db = admin({ "staff.select": { data: { ...khan, left_on: null }, error: null } });
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: w.errors.noLastDay });
    expect(db.calls.some((c) => c.method === "rpc")).toBe(false);
  });

  it("asks for the person's name first when the record has neither a name nor an email, never writing a letter to nobody", async () => {
    const db = admin({ "staff.select": { data: { ...khan, full_name: "  ", email: null }, error: null } });
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: w.errors.noName });
    expect(db.calls.some((c) => c.method === "rpc")).toBe(false);
  });

  it("says so when the database refuses the person asking", async () => {
    admin({ "rpc.create_staff_letter": { data: null, error: { code: "42501", hint: "documents_not_issuer" } } });
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: w.errors.notAdmin });
  });

  it("asks nothing of the database for someone who is not the admin", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only the school's admin can do this." });
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: "Only the school's admin can do this." });
  });

  it("refuses an address that is not a member of staff's", async () => {
    admin();
    expect(await makeRelievingLetter("nextgen", { staffId: "not-a-person" })).toEqual({ ok: false, error: w.errors.tryAgain });
  });
});
