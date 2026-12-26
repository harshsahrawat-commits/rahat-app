import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Library page's saves (docs/library.md, part 2) with Supabase and "who is
 * asking" mocked. The database's own rules (who keeps the library, how many
 * books, how long) are proven in the tenant-isolation suite; here: what is
 * asked of the database, that a record of another school is never touched, and
 * where each answer sends the page.
 */

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("server-only", () => ({}));

import { giveBook, markBookFound, markBookLost, payLateFee, renewBook, returnBook, waiveLateFee } from "./library";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const COPY = id(2);
const LOAN = id(3);
const AARAV = id(4);
const SHARMA = id(5);
const FEE = id(6);

const HERE: MockResponses = {
  "library_copies.select": { data: { id: COPY } },
  "library_loans.select": { data: { id: LOAN } },
  "library_late_fees.select": { data: { id: FEE } },
  "library_lost_charges.select": { data: null },
};

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "joshi" }, responses: { ...HERE, ...responses } });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, userId: "joshi", slug: "nextgen" } });
  return supabase;
}

/** Every database function a save called, with what it was given. */
const asked = (supabase: ReturnType<typeof setup>) => supabase.calls.filter((c) => c.table.startsWith("rpc.")).map((c) => [c.table, c.args[0]]);

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

/** The page a save opens next, without its `n`, a mark new on every save (#252). */
async function landing(run: Promise<string>): Promise<string> {
  const to = new URL(await run, "https://rahat.test");
  expect(to.searchParams.get("n")).toMatch(/^[0-9a-z]+$/);
  to.searchParams.delete("n");
  return `${to.pathname}${to.search}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const GIVEN: MockResponses = { "rpc.library_issue": { data: [{ loan_id: LOAN, due_on: "2027-01-11" }] }, "rpc.library_give_by_title": { data: [{ loan_id: LOAN, due_on: "2027-01-11" }] }, "rpc.library_give_new_copy": { data: [{ loan_id: LOAN, due_on: "2027-01-11" }] } };
const CHILD = `child:${AARAV}`;
/** Aarav's page, as its address stands after a save. */
const AT = `/nextgen/library?person=child%3A${AARAV}`;
/** The answer to "is a copy of this title on the shelf?", which reads a list; the copy itself is read alone. */
const shelf = (copies: { id: string; accession_no: string | null; author: string | null }[]): MockResponses => ({
  "library_copies.select": (chain) =>
    chain.some((c) => c.method === "maybeSingle")
      ? { data: { id: COPY } }
      : {
          data: copies.map((c) => ({
            id: c.id,
            accession_no: c.accession_no,
            standing: "shelf",
            reference_only: false,
            library_books: { title: "Godaan", author: c.author, shelf: null },
            library_loans: [],
          })),
        },
});

describe("Library's saves", () => {
  it("check 4: gives copy 1041 to Aarav until 11 January, the day Mrs Joshi chose, and his page stays open", async () => {
    const supabase = setup(GIVEN);
    expect(await landing(giveBook("nextgen", form({ person: CHILD, number: " 1041 ", due: "2027-01-11", on: "2027-01-04", list: "all" })))).toBe(
      `${AT}&list=all&done=given&loan=${LOAN}`,
    );
    expect(asked(supabase)).toEqual([["rpc.library_issue", { p_copy: COPY, p_student: AARAV, p_staff: null, p_on: "2027-01-04", p_due: "2027-01-11" }]]);
  });

  it("gives a book to Mrs Sharma (teacher) as staff, today when no day is typed", async () => {
    const supabase = setup(GIVEN);
    await giveBook("nextgen", form({ person: `staff:${SHARMA}`, copy: COPY, due: "2027-02-03" }));
    expect(asked(supabase)).toEqual([["rpc.library_issue", { p_copy: COPY, p_student: null, p_staff: SHARMA, p_due: "2027-02-03" }]]);
  });

  it("check 3: Godaan is not in the school's list and has no number, and is given all the same", async () => {
    const supabase = setup({ ...GIVEN, ...shelf([]) });
    expect(await landing(giveBook("nextgen", form({ person: CHILD, title: " Godaan ", author: "Premchand", due: "2027-01-11" })))).toBe(`${AT}&done=given&loan=${LOAN}`);
    expect(asked(supabase)).toEqual([
      ["rpc.library_give_by_title", { p_school: SCHOOL, p_title: "Godaan", p_author: "Premchand", p_accession_no: null, p_student: AARAV, p_staff: null, p_due: "2027-01-11" }],
    ]);
  });

  it("a number with its title goes to the database together, which refuses a number that is another book's", async () => {
    const supabase = setup({ "rpc.library_give_by_title": { error: { code: "23514", hint: "library_number_taken", message: "on another book" } } });
    expect(await landing(giveBook("nextgen", form({ person: CHILD, number: "1041", title: "Godaan", due: "2027-01-11" })))).toBe(
      `${AT}&number=1041&title=Godaan&due=2027-01-11&error=number_taken`,
    );
    expect(asked(supabase)).toEqual([
      ["rpc.library_give_by_title", { p_school: SCHOOL, p_title: "Godaan", p_author: null, p_accession_no: "1041", p_student: AARAV, p_staff: null, p_due: "2027-01-11" }],
    ]);
  });

  it("asks once which copy it is when the title is on the shelf already, and adds another copy only when told to", async () => {
    const typed = { person: CHILD, title: "Godaan", due: "2027-01-11" };
    const supabase = setup({ ...GIVEN, ...shelf([{ id: COPY, accession_no: "2001", author: "Premchand" }]) });
    expect(await landing(giveBook("nextgen", form(typed)))).toBe(`${AT}&title=Godaan&due=2027-01-11&error=which`);
    expect(asked(supabase)).toEqual([]);
    expect(await landing(giveBook("nextgen", form({ ...typed, copy: COPY })))).toBe(`${AT}&done=given&loan=${LOAN}`);
    expect(await landing(giveBook("nextgen", form({ ...typed, fresh: "1" })))).toBe(`${AT}&done=given&loan=${LOAN}`);
    expect(asked(supabase).map(([name]) => name)).toEqual(["rpc.library_issue", "rpc.library_give_new_copy"]);
    // Never the function that would take the copy with no number she said it is not.
    expect(asked(supabase)[1]).toEqual(["rpc.library_give_new_copy", { p_school: SCHOOL, p_title: "Godaan", p_author: null, p_student: AARAV, p_staff: null, p_due: "2027-01-11" }]);
  });

  it("does not ask when the only copy on the shelf is that very book with no number: it is the one", async () => {
    const supabase = setup({ ...GIVEN, ...shelf([{ id: COPY, accession_no: null, author: "Premchand" }]) });
    await giveBook("nextgen", form({ person: CHILD, title: "Godaan", author: "premchand", due: "2027-01-11" }));
    expect(asked(supabase).map(([name]) => name)).toEqual(["rpc.library_give_by_title"]);
  });

  it("a refused book goes back to Aarav's page with everything typed, and the reason", async () => {
    setup({ "rpc.library_issue": { error: { code: "23514", hint: "library_limit", message: "as many books as the school allows" } } });
    expect(await landing(giveBook("nextgen", form({ person: CHILD, number: "1041", due: "2027-01-11", on: "2027-01-04" })))).toBe(
      `${AT}&number=1041&due=2027-01-11&on=2027-01-04&error=limit`,
    );
  });

  it("Aarav has a book out and a late fee: the book Mrs Joshi picked goes back with the reason, and Allow gives that very copy with her word, never Give by itself", async () => {
    const fee = { error: { code: "23514", hint: "library_late_fee", message: "a book out and a late fee to pay" } };
    const supabase = setup({ ...shelf([{ id: COPY, accession_no: "2001", author: "Premchand" }]), "rpc.library_issue": fee, "rpc.library_give_new_copy": fee });
    const typed = { person: CHILD, title: "Godaan", due: "2027-01-11" };
    expect(await landing(giveBook("nextgen", form({ ...typed, copy: COPY })))).toBe(`${AT}&title=Godaan&due=2027-01-11&copy=${COPY}&error=late_fee`);
    expect(await landing(giveBook("nextgen", form({ ...typed, fresh: "1" })))).toBe(`${AT}&title=Godaan&due=2027-01-11&fresh=1&error=late_fee`);
    // Only Allow says so, and only in that word.
    expect(await landing(giveBook("nextgen", form({ ...typed, copy: COPY, allow: "yes" })))).toContain("error=late_fee");
    expect(asked(supabase).filter(([, given]) => "p_allow" in (given as object))).toEqual([]);

    const allowed = setup({ ...GIVEN, ...shelf([]) });
    const to = { p_student: AARAV, p_staff: null, p_due: "2027-01-11", p_allow: true };
    expect(await landing(giveBook("nextgen", form({ ...typed, copy: COPY, allow: "1" })))).toBe(`${AT}&done=given&loan=${LOAN}`);
    await giveBook("nextgen", form({ ...typed, fresh: "1", allow: "1" }));
    await giveBook("nextgen", form({ ...typed, allow: "1" }));
    expect(asked(allowed)).toEqual([
      ["rpc.library_issue", { p_copy: COPY, ...to }],
      ["rpc.library_give_new_copy", { p_school: SCHOOL, p_title: "Godaan", p_author: null, ...to }],
      ["rpc.library_give_by_title", { p_school: SCHOOL, p_title: "Godaan", p_author: null, p_accession_no: null, ...to }],
    ]);
  });

  it("a number the library has not, nothing typed, and no return date are each said, and nothing is given", async () => {
    const supabase = setup({ "library_copies.select": { data: null } });
    expect(await landing(giveBook("nextgen", form({ person: CHILD, number: "77", due: "2027-01-11" })))).toContain("error=number_unknown");
    expect(await landing(giveBook("nextgen", form({ person: CHILD, due: "2027-01-11" })))).toContain("error=nothing_typed");
    expect(await landing(giveBook("nextgen", form({ person: CHILD, number: "77", due: "" })))).toContain("error=due");
    expect(await landing(giveBook("nextgen", form({ number: "77", due: "2027-01-11" })))).toContain("error=try_again");
    expect(asked(supabase)).toEqual([]);
  });

  it("renews until the day chosen, takes back today or on an earlier day, and marks lost and found", async () => {
    const supabase = setup({ "rpc.library_renew": { data: "2027-02-01" }, "rpc.library_return": { data: null }, "rpc.library_mark_copy": { data: null } });
    expect(await landing(renewBook("nextgen", form({ person: CHILD, loan: LOAN, due: "2027-02-01" })))).toBe(`${AT}&done=renewed&loan=${LOAN}`);
    expect(await landing(returnBook("nextgen", form({ person: CHILD, loan: LOAN })))).toBe(`${AT}&done=returned&loan=${LOAN}`);
    expect(await landing(returnBook("nextgen", form({ loan: LOAN, on: "2027-01-15" })))).toBe(`/nextgen/library?done=returned&loan=${LOAN}`);
    expect(await landing(markBookLost("nextgen", form({ copy: COPY, loan: LOAN })))).toBe(`/nextgen/library?done=lost&copy=${COPY}`);
    expect(await landing(markBookFound("nextgen", form({ copy: COPY })))).toBe(`/nextgen/library?done=found&copy=${COPY}`);
    expect(asked(supabase)).toEqual([
      ["rpc.library_renew", { p_loan: LOAN, p_due: "2027-02-01" }],
      ["rpc.library_return", { p_loan: LOAN }],
      ["rpc.library_return", { p_loan: LOAN, p_on: "2027-01-15" }],
      ["rpc.library_mark_copy", { p_copy: COPY, p_standing: "lost" }],
      ["rpc.library_mark_copy", { p_copy: COPY, p_standing: "shelf" }],
    ]);
  });

  it("Mark lost pressed on Aarav's page, left open since he returned Godaan and Meera borrowed that copy, says the book came back and leaves Meera's loan alone", async () => {
    // The copy's open loan is Meera's now, so the one Mrs Joshi pressed for is not found open.
    const supabase = setup({ "library_loans.select": { data: null }, "rpc.library_mark_copy": { data: null } });
    expect(await landing(markBookLost("nextgen", form({ person: CHILD, copy: COPY, loan: LOAN })))).toBe(`${AT}&error=ended`);
    expect(supabase.callsFor("library_loans").map((c) => [c.method, ...c.args])).toEqual([
      ["select", "id, student_id"],
      ["eq", "id", LOAN],
      ["eq", "copy_id", COPY],
      ["eq", "school_id", SCHOOL],
      ["is", "ended_on", null],
      ["maybeSingle"],
    ]);
    expect(await landing(markBookLost("nextgen", form({ copy: COPY })))).toBe("/nextgen/library?error=try_again");
    expect(asked(supabase)).toEqual([]);
  });

  it("Aarav loses Godaan: the MRP Mrs Joshi (Librarian) sees or types goes with Lost, and 0 charges nothing", async () => {
    const supabase = setup({ "library_loans.select": { data: { id: LOAN, student_id: AARAV } }, "rpc.library_mark_copy": { data: null } });
    for (const typed of ["250", "₹1,250.50", "0"]) expect(await landing(markBookLost("nextgen", form({ person: CHILD, copy: COPY, loan: LOAN, mrp: typed })))).toBe(`${AT}&done=lost&copy=${COPY}`);
    expect(asked(supabase)).toEqual([250, 1250.5, 0].map((mrp) => ["rpc.library_mark_copy", { p_copy: COPY, p_standing: "lost", p_mrp: mrp }]));
  });

  it("a child's book is not marked lost with no MRP, or with one that is no price: the page says so and the loan stands", async () => {
    const supabase = setup({ "library_loans.select": { data: { id: LOAN, student_id: AARAV } } });
    for (const typed of ["", "abc", "-5", "100001"]) expect(await landing(markBookLost("nextgen", form({ copy: COPY, loan: LOAN, mrp: typed }))), typed).toBe("/nextgen/library?error=mrp");
    expect(asked(supabase)).toEqual([]);
  });

  it("Mrs Sharma (teacher) loses a book: no MRP is asked of her, and one put in the form is not passed on", async () => {
    const supabase = setup({ "library_loans.select": { data: { id: LOAN, student_id: null } }, "rpc.library_mark_copy": { data: null } });
    expect(await landing(markBookLost("nextgen", form({ copy: COPY, loan: LOAN, mrp: "250" })))).toBe(`/nextgen/library?done=lost&copy=${COPY}`);
    expect(asked(supabase)).toEqual([["rpc.library_mark_copy", { p_copy: COPY, p_standing: "lost" }]]);
  });

  it("the MRP of a lost book is waived or marked paid as a late fee is, once it is found to be this school's", async () => {
    const supabase = setup({ "library_late_fees.select": { data: null }, "library_lost_charges.select": { data: { id: FEE } }, "rpc.library_waive_late_fee": { data: null }, "rpc.library_late_fee_paid": { data: null } });
    expect(await landing(waiveLateFee("nextgen", form({ person: CHILD, fee: FEE, reason: "Lost in the flood" })))).toBe(`${AT}&done=waived&fee=${FEE}`);
    expect(await landing(payLateFee("nextgen", form({ person: CHILD, fee: FEE })))).toBe(`${AT}&done=paid&fee=${FEE}`);
    expect(asked(supabase).map(([fn]) => fn)).toEqual(["rpc.library_waive_late_fee", "rpc.library_late_fee_paid"]);
    for (const table of ["library_late_fees", "library_lost_charges"]) expect(supabase.callsFor(table)).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("a day a book cannot have come back on is said in words about coming back, not about giving", async () => {
    setup({ "rpc.library_return": { error: { code: "23514", hint: "library_day", message: "after it was given" } } });
    expect(await landing(returnBook("nextgen", form({ loan: LOAN, on: "2026-01-15" })))).toBe("/nextgen/library?error=returned_day");
  });

  it("waives a late fee with the reason Mrs Joshi typed, or marks it paid to the library, and Aarav's page stays open", async () => {
    const supabase = setup({ "rpc.library_waive_late_fee": { data: null }, "rpc.library_late_fee_paid": { data: null } });
    expect(await landing(waiveLateFee("nextgen", form({ person: CHILD, fee: FEE, reason: " He was in hospital " })))).toBe(`${AT}&done=waived&fee=${FEE}`);
    expect(await landing(payLateFee("nextgen", form({ person: CHILD, fee: FEE })))).toBe(`${AT}&done=paid&fee=${FEE}`);
    expect(asked(supabase)).toEqual([
      ["rpc.library_waive_late_fee", { p_fee: FEE, p_reason: "He was in hospital" }],
      ["rpc.library_late_fee_paid", { p_fee: FEE }],
    ]);
  });

  it("a late fee already paid, one taken with the school fees, and a waiver with no reason are each refused in words", async () => {
    const no = (hint: string) => ({ error: { code: "23514", hint, message: "refused" } });
    setup({ "rpc.library_waive_late_fee": no("library_fee_settled"), "rpc.library_late_fee_paid": no("library_fee_in_fees") });
    expect(await landing(waiveLateFee("nextgen", form({ fee: FEE, reason: "Ill" })))).toBe("/nextgen/library?error=fee_settled");
    expect(await landing(payLateFee("nextgen", form({ fee: FEE })))).toBe("/nextgen/library?error=fee_in_fees");
    setup({ "rpc.library_waive_late_fee": no("library_reason") });
    expect(await landing(waiveLateFee("nextgen", form({ fee: FEE })))).toBe("/nextgen/library?error=reason");
  });

  it("changes nothing of a copy, a loan or a late fee that is not this school's, even for someone who keeps both libraries", async () => {
    const supabase = setup({ "library_copies.select": { data: null }, "library_loans.select": { data: null }, "library_late_fees.select": { data: null } });
    expect(await landing(giveBook("nextgen", form({ person: CHILD, copy: COPY, due: "2027-01-11" })))).toContain("error=not_yours");
    expect(await landing(renewBook("nextgen", form({ loan: LOAN, due: "2027-01-11" })))).toBe("/nextgen/library?error=not_yours");
    expect(await landing(returnBook("nextgen", form({ loan: LOAN })))).toBe("/nextgen/library?error=not_yours");
    expect(await landing(markBookLost("nextgen", form({ copy: COPY })))).toBe("/nextgen/library?error=not_yours");
    expect(await landing(waiveLateFee("nextgen", form({ fee: FEE, reason: "Ill" })))).toBe("/nextgen/library?error=not_yours");
    expect(await landing(payLateFee("nextgen", form({ fee: FEE })))).toBe("/nextgen/library?error=not_yours");
    expect(asked(supabase)).toEqual([]);
  });

  it("asks someone signed out to sign in, and changes nothing", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await landing(returnBook("nextgen", form({ loan: LOAN })))).toBe("/nextgen/library?error=sign_in");
  });
});
