import { beforeEach, describe, expect, it, vi } from "vitest";
import { RELIEVING_WORDS } from "@/lib/leaving/relieving-letter";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * "Make letter" on a leaver's page in School set-up (L11b) and in the
 * Workspace page's "Relieving letters", as a server action with Supabase and
 * "who is asking" mocked: only whoever holds "Issue relieving letters" (the
 * admin always) asks, the letter is filled from the person's staff record
 * and the school's name, and create_staff_letter() makes it in the maker's
 * own Workspace. That only they may, and only for someone with a saved last
 * day, is the database's (migrations 20261203090000 and 20261223160000, the
 * tenant-isolation suite).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { makeRelievingLetter } from "./relieving-letter";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const KHAN = id(2);
const LETTER = id(3);
const w = RELIEVING_WORDS;

const khan = { id: KHAN, full_name: "Imran Khan", email: "khan@school.test", joined_on: "2019-04-01", left_on: "2026-11-16", staff_designations: { name: "PGT Mathematics" } };

function maker(codes: string[], responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: id(9) },
    responses: {
      "staff.select": { data: khan, error: null },
      "schools.select": { data: { name: "NextGen Public School" }, error: null },
      "rpc.create_staff_letter": { data: LETTER, error: null },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "nextgen", staffId: id(9), userId: id(9), role: "office", fullName: null, codes } });
  return supabase;
}
/** The admin holds "Issue relieving letters" in every school (admin_holds()), as my_codes() answers. */
const admin = (responses: MockResponses = {}) => maker(["setup.manage", "documents.issue_relieving"], responses);

type Node = { type?: string; text?: string; content?: Node[] };
const textOf = (n: Node): string => (n.text ?? "") + (n.content ?? []).map(textOf).join(" ");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Make letter for Mr Khan, on his page in School set-up or the Workspace", () => {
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
    expect(mockRevalidatePath).toHaveBeenCalledWith("/nextgen/workspace");
  });

  it("Mrs Iyer in the office, given 'Issue relieving letters', makes Mr Khan's letter herself; Mr Verma, who issues only school letters, is told who makes them and the database is never asked (audit F-062)", async () => {
    const iyer = maker(["documents.issue_relieving"]);
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: true, documentId: LETTER });
    expect(iyer.calls.some((c) => c.method === "rpc" && c.table === "rpc.create_staff_letter")).toBe(true);
    const verma = maker(["documents.issue_letters"]);
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: w.errors.notIssuer });
    expect(verma.calls.length).toBe(0);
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
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: w.errors.notIssuer });
  });

  it("tells Mrs Iyer (office; issues relieving letters) that the admin or another issuer makes her own letter, and Mr Verma (office; issues relieving letters) that someone else is writing Mr Khan's, as the database refuses them (audit F-062)", async () => {
    maker(["documents.issue_relieving"], { "rpc.create_staff_letter": { data: null, error: { code: "42501", hint: "documents_own_letter" } } });
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: w.errors.ownLetter });
    maker(["documents.issue_relieving"], { "rpc.create_staff_letter": { data: null, error: { code: "23505", hint: "documents_letter_being_written" } } });
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: w.errors.beingWritten });
  });

  it("asks someone signed out to sign in again, and someone not on the school's staff is told who makes letters", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: "Sign in again." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await makeRelievingLetter("nextgen", { staffId: KHAN })).toEqual({ ok: false, error: w.errors.notIssuer });
  });

  it("refuses an address that is not a member of staff's", async () => {
    admin();
    expect(await makeRelievingLetter("nextgen", { staffId: "not-a-person" })).toEqual({ ok: false, error: w.errors.tryAgain });
  });
});
