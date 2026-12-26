import { beforeEach, describe, expect, it, vi } from "vitest";
import { LEAVING_LIST_WORDS } from "@/lib/school/leaving-stands";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The list before Save (L7b), as server actions with Supabase and "who is
 * asking" mocked: only the admin reads a member of staff's list and chooses
 * who receives her files, only whoever admits children reads a child's, the
 * typed day is what is asked, and the rows come back as the page's words
 * need them. What each list holds is the database's (migration
 * 20261201150000, the tenant-isolation suite).
 */

const { mockGateAdmin, mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { chooseFilesReceiver, previewChildLeaving, previewStaffLeaving } from "./leaving-list";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SHARMA = id(2);
const RAO = id(3);
const AARAV = id(4);
const w = LEAVING_LIST_WORDS;

const row = (o: Record<string, unknown>) => ({
  item: "",
  ref: id(90),
  on_day: null,
  until_day: null,
  title: null,
  person_id: null,
  group_id: null,
  period_id: null,
  dept_id: null,
  takers: [],
  ...o,
});

function admin(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: id(9) }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise" } });
  return supabase;
}

function office(responses: MockResponses = {}, codes: string[] = ["pupils.admit"]) {
  const supabase = createMockSupabase({ user: { id: id(8) }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "office", fullName: "Meena Clerk", codes },
  });
  return supabase;
}

const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the list before Save on a member of staff's last day", () => {
  it("asks for Mrs Sharma's list on the day being typed, and names who takes her signature, notice and files", async () => {
    const db = admin({
      "rpc.staff_leaving_stands": {
        data: [
          row({ item: "signature", title: "Transfer certificate", takers: [RAO] }),
          row({ item: "notice", title: "Trip money", on_day: "2027-01-04", takers: [RAO] }),
          row({ item: "files", ref: null, takers: [RAO] }),
          row({ item: "files", ref: null, takers: [RAO] }),
        ],
        error: null,
      },
      "staff.select": { data: [{ id: RAO, full_name: "Arjun Rao", email: null }], error: null },
    });
    const result = await previewStaffLeaving("sunrise", { staffId: SHARMA, day: "2026-12-31" });
    const asked = { p_school: SCHOOL, p_staff: SHARMA, p_day: "2026-12-31" };
    expect(rpcs(db)).toEqual([
      ["rpc.staff_leaving_stands", asked],
      ["rpc.bus_jobs_left_by", asked],
      ["rpc.library_leaving_books", { p_school: SCHOOL, p_student: null, p_staff: SHARMA, p_day: "2026-12-31" }],
    ]);
    expect(result).toEqual({
      ok: true,
      items: [
        { kind: "signature", title: "Transfer certificate", takers: ["Arjun Rao"] },
        { kind: "notice", title: "Trip money", due: "2027-01-04", takers: ["Arjun Rao"] },
        { kind: "files", count: 2, takers: ["Arjun Rao"] },
      ],
    });
  });

  it("is the admin's alone, and asks nothing for a day that is not a real day", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only the admin." });
    expect(await previewStaffLeaving("sunrise", { staffId: SHARMA, day: "2026-12-31" })).toEqual({ ok: false, error: "Only the admin." });
    const db = admin();
    expect(await previewStaffLeaving("sunrise", { staffId: SHARMA, day: "2026-11-31" })).toEqual({ ok: false, error: w.tryAgain });
    expect(rpcs(db)).toEqual([]);
  });

  it("says try again when the list cannot be read", async () => {
    admin({ "rpc.staff_leaving_stands": { data: null, error: { message: "boom" } } });
    expect(await previewStaffLeaving("sunrise", { staffId: SHARMA, day: "2026-12-31" })).toEqual({ ok: false, error: w.tryAgain });
  });
});

describe("the library books on both lists (docs/library.md, check 8)", () => {
  const BOOK = { loan_id: id(80), accession_no: "1041", title: "The Blue Umbrella", due_on: "2026-12-31" };
  // Nothing is due later than the last day being typed, 31 December (check 8).
  const shown = { kind: "book", title: "The Blue Umbrella", number: "1041", due: "2026-12-31" };

  it("shows The Blue Umbrella, copy 1041, on Aarav's list and on Mrs Sharma's (teacher), also when nothing else stands", async () => {
    const books = { "rpc.library_leaving_books": { data: [BOOK], error: null } };
    office(books);
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({ ok: true, items: [shown] });
    office({ ...books, "rpc.child_leaving_stands": { data: [{ item: "signing", ref: id(93), on_day: null, title: "Transfer certificate", group_id: null }], error: null } });
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({ ok: true, items: [{ kind: "signing", title: "Transfer certificate" }, shown] });
    admin(books);
    expect(await previewStaffLeaving("sunrise", { staffId: SHARMA, day: "2026-12-31" })).toEqual({ ok: true, items: [shown] });
  });

  it("shows Aarav's list without his library books to a teacher who may admit children only in another Class, and says try again when the books cannot be read for any other reason", async () => {
    const signing = { "rpc.child_leaving_stands": { data: [{ item: "signing", ref: id(93), on_day: null, title: "Transfer certificate", group_id: null }], error: null } };
    office({ ...signing, "rpc.library_leaving_books": { data: null, error: { code: "42501", hint: "leaving_not_allowed", message: "refused" } } });
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({ ok: true, items: [{ kind: "signing", title: "Transfer certificate" }] });
    office({ ...signing, "rpc.library_leaving_books": { data: null, error: { message: "boom" } } });
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({ ok: false, error: w.tryAgain });
  });

  it("keeps the due day of a book that is due before the last day being typed", async () => {
    office({ "rpc.library_leaving_books": { data: [{ ...BOOK, due_on: "2026-12-21" }], error: null } });
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({ ok: true, items: [{ ...shown, due: "2026-12-21" }] });
  });

  it("says try again when the books cannot be read, never that the leaver has none", async () => {
    const failed = { "rpc.library_leaving_books": { data: null, error: { message: "boom" } } };
    office(failed);
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({ ok: false, error: w.tryAgain });
    admin(failed);
    expect(await previewStaffLeaving("sunrise", { staffId: SHARMA, day: "2026-12-31" })).toEqual({ ok: false, error: w.tryAgain });
  });
});

describe("the list before Save on a child's leaving", () => {
  it("asks for Aarav's list on the day being typed, the test that would refuse the save among it", async () => {
    const db = office({
      "rpc.child_leaving_stands": {
        data: [
          { item: "test", ref: id(91), on_day: "2027-01-02", title: "Chess quiz", group_id: id(90) },
          { item: "test", ref: id(92), on_day: null, title: null, group_id: id(90) },
          { item: "signing", ref: id(93), on_day: null, title: "Transfer certificate", group_id: null },
          { item: "notice", ref: id(94), on_day: "2099-01-10", title: "Bus form", group_id: null },
        ],
        error: null,
      },
      "teaching_groups.select": { data: [{ id: id(90), kind: "custom", name: "Chess club", subject_id: id(89), closed_on: null }], error: null },
    });
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({
      ok: true,
      items: [
        { kind: "test", title: "Chess quiz", group: "Chess club", on: "2027-01-02" },
        { kind: "test", title: null, group: "Chess club", on: null },
        { kind: "signing", title: "Transfer certificate" },
        { kind: "notice", title: "Bus form", due: "2099-01-10" },
      ],
    });
    expect(rpcs(db)).toEqual([
      ["rpc.child_leaving_stands", { p_school: SCHOOL, p_student: AARAV, p_day: "2026-12-31" }],
      ["rpc.library_leaving_books", { p_school: SCHOOL, p_student: AARAV, p_staff: null, p_day: "2026-12-31" }],
    ]);
  });

  it("names Aarav's house and his club for what each is, and says try again when that cannot be read", async () => {
    const stands: MockResponses = {
      "rpc.child_leaving_stands": {
        data: [
          { item: "student_group", ref: id(95), on_day: null, title: "Chess Club", group_id: null },
          { item: "student_group", ref: id(96), on_day: null, title: "Nilgiri", group_id: null },
        ],
        error: null,
      },
    };
    office({ ...stands, "student_groups.select": { data: [{ id: id(95), kind: "club" }, { id: id(96), kind: "house" }], error: null } });
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({
      ok: true,
      items: [
        { kind: "studentGroup", name: "Chess Club", of: "club" },
        { kind: "studentGroup", name: "Nilgiri", of: "house" },
      ],
    });
    office({ ...stands, "student_groups.select": { data: null, error: { message: "boom" } } });
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({ ok: false, error: w.tryAgain });
  });

  it("is only for whoever admits children", async () => {
    const db = office({}, ["pupils.details"]);
    expect(await previewChildLeaving("sunrise", { studentId: AARAV, day: "2026-12-31" })).toEqual({ ok: false, error: w.notAllowed });
    expect(rpcs(db)).toEqual([]);
  });
});

describe("choosing who receives a leaver's working files", () => {
  it("saves Mr Rao as the colleague who receives Mrs Sharma's working files, and refreshes her page", async () => {
    const db = admin({ "rpc.choose_files_receiver": { data: null, error: null } });
    expect(await chooseFilesReceiver("sunrise", { staffId: SHARMA, receiverId: RAO })).toEqual({ ok: true });
    expect(rpcs(db)).toEqual([["rpc.choose_files_receiver", { p_school: SCHOOL, p_staff: SHARMA, p_receiver: RAO }]]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/admin/staff/${SHARMA}`);
  });

  it("says the database's refusals in words", async () => {
    admin({ "rpc.choose_files_receiver": { data: null, error: { hint: "files_receiver" } } });
    expect(await chooseFilesReceiver("sunrise", { staffId: SHARMA, receiverId: SHARMA })).toEqual({ ok: false, error: w.receiverNotColleague });
    admin({ "rpc.choose_files_receiver": { data: null, error: { hint: "files_passed" } } });
    expect(await chooseFilesReceiver("sunrise", { staffId: SHARMA, receiverId: null })).toEqual({ ok: false, error: w.filesPassed });
  });

  it("tells a leaving admin that another admin chooses who receives her own files, not that she isn't the admin", async () => {
    admin({ "rpc.choose_files_receiver": { data: null, error: { code: "42501", hint: "files_own" } } });
    expect(await chooseFilesReceiver("sunrise", { staffId: SHARMA, receiverId: RAO })).toEqual({ ok: false, error: w.filesOwn });
  });
});
