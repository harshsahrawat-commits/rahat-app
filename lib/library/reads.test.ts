import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
vi.mock("server-only", () => ({}));

import { canBeGiven } from "./may-give";
import { COPIES_SHOWN, copiesToGive, findBorrowers, findCopies, readFoundCharge, readLateFee, readLostFee, readMrps, readPerson, readRules, readSavedLoan, readSettledFee, sameTitleAsked, whoOf } from "./reads";

// What the Library page asks the database for, with Supabase mocked; who may
// borrow is the database's own rule (library_issue(), the tenant-isolation suite).

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const reader = (responses: MockResponses) => {
  const supabase = createMockSupabase({ user: { id: "joshi" }, responses });
  return { supabase, schoolId: id(1), userId: "joshi", slug: "nextgen" } as never as Parameters<typeof findCopies>[0] & { supabase: typeof supabase };
};

describe("finding a book and a person", () => {
  it("a child taken out of their Section but still at the school is found; giving them a book is the database's to allow or refuse", async () => {
    const actor = reader({
      "students.select": { data: [{ id: id(4), full_name: "Kabir Singh", admission_no: "2041" }] },
      // Read a page at a time until an empty one.
      "enrollments.select": (chain) => ({
        data: chain.some((c) => c.method === "range" && c.args[0] === 0)
          ? [{ student_id: id(4), valid_from: "2026-04-01", valid_to: "2026-11-30", status: "withdrawn", sections: { name: "B", class_levels: { name: "Class 8", short_name: "8" } } }]
          : [],
      }),
    });
    const { people } = await findBorrowers(actor, "kabir", "2026-12-22");
    expect(people.map((p) => [p.name, p.kind === "child" ? p.place.kind : null])).toEqual([["Kabir Singh", "withdrawn"]]);
  });

  it("a number with a star in it is looked up exactly, because the star stands for any letters in a search", async () => {
    const actor = reader({ "library_copies.select": { data: null } });
    await findCopies(actor, "10*");
    const asked = actor.supabase.calls.filter((c) => JSON.stringify(c.args).includes('"accession_no"') && ["eq", "ilike"].includes(c.method));
    expect(asked.map((c) => [c.method, ...c.args])).toEqual([["eq", "accession_no", "10*"]]);
  });

  it("a title typed with a star or in capitals finds only copies of that very title, none of them out", async () => {
    const row = (n: number, title: string, loans: { id: string }[] = []) => ({
      id: id(n), accession_no: String(n), standing: "shelf", reference_only: false, library_books: { title, author: null, shelf: null }, library_loans: loans,
    });
    const actor = reader({ "library_copies.select": { data: [row(10, "Godaan"), row(11, "Godaan", [{ id: id(20) }]), row(12, "Godaan and other stories")] } });
    expect((await copiesToGive(actor, " GODAAN ")).copies.map((c) => c.number)).toEqual(["10"]);
  });

  it("the copies that are out are left out by the database, so 21 of 40 copies out never hide the ones on the shelf", async () => {
    const actor = reader({ "library_copies.select": { data: [] } });
    await copiesToGive(actor, "Godaan");
    const calls = actor.supabase.calls.map((c) => [c.method, ...c.args]);
    expect(calls).toContainEqual(["is", "library_loans", null]);
    expect(calls).toContainEqual(["is", "library_loans.ended_on", null]);
    // Nor do the lost and the reference ones.
    expect(calls).toContainEqual(["eq", "standing", "shelf"]);
    expect(calls).toContainEqual(["eq", "reference_only", false]);
  });

  it("30 copies of the Class 8 reader on the shelf: 20 are asked about, those with no number first, and the page knows there are more", async () => {
    const readers = Array.from({ length: COPIES_SHOWN + 1 }, (_, i) => ({
      id: id(100 + i), accession_no: String(3001 + i), standing: "shelf", reference_only: false, library_books: { title: "Class 8 Reader", author: null, shelf: null }, library_loans: [],
    }));
    const actor = reader({ "library_copies.select": { data: readers } });
    const { copies, more } = await copiesToGive(actor, "Class 8 Reader");
    expect([copies.length, more]).toEqual([COPIES_SHOWN, true]);
    expect(actor.supabase.calls.map((c) => [c.method, ...c.args])).toContainEqual(["order", "accession_no", { nullsFirst: true }]);
    const few = await copiesToGive(reader({ "library_copies.select": { data: readers.slice(0, COPIES_SHOWN) } }), "Class 8 Reader");
    expect([few.copies.length, few.more]).toEqual([COPIES_SHOWN, false]);
  });

  it("a reference copy, a lost one and one that is out are never offered", () => {
    const copy = { standing: "shelf", referenceOnly: false, isOut: false };
    expect([copy, { ...copy, referenceOnly: true }, { ...copy, standing: "lost" }, { ...copy, standing: "withdrawn" }, { ...copy, isOut: true }].map(canBeGiven)).toEqual([true, false, false, false, false]);
  });

  it("1984 finds both the copy numbered 1984 and the novel 1984, the numbered copy first", async () => {
    const row = (n: number, no: string, title: string) => ({ id: id(n), accession_no: no, standing: "shelf", reference_only: false, library_books: { title, author: null, shelf: null } });
    const actor = reader({
      "library_copies.select": (chain) =>
        chain.some((c) => c.method === "maybeSingle") ? { data: row(1, "1984", "Malgudi Days") } : { data: [row(2, "0350", "1984"), row(1, "1984", "Malgudi Days")] },
    });
    expect((await findCopies(actor, "1984")).copies.map((c) => c.title)).toEqual(["Malgudi Days", "1984"]);
  });

  it("asks which copy only when there is something to choose: a numbered copy, or the title by another author", () => {
    const copy = (number: string | null, author: string | null) => ({ id: id(9), number, standing: "shelf" as const, referenceOnly: false, title: "Godaan", author, shelf: null });
    expect(sameTitleAsked([], "")).toEqual([]);
    expect(sameTitleAsked([copy(null, "Premchand")], "premchand ")).toEqual([]);
    expect(sameTitleAsked([copy(null, "Premchand")], "")).toHaveLength(1);
    expect(sameTitleAsked([copy("2001", "Premchand")], "Premchand")).toHaveLength(1);
  });

  it("reads the person in the address, and nobody from anything else", () => {
    expect(whoOf(`child:${id(4)}`)).toEqual({ kind: "child", id: id(4) });
    expect(whoOf(`staff:${id(5)}`)).toEqual({ kind: "staff", id: id(5) });
    for (const other of ["", "child", "child:", "parent:" + id(4), "child:4", `child:${id(4)}:x`]) expect(whoOf(other)).toBeNull();
  });
});

describe("a child's late fees on their card", () => {
  const book = (n: number, soFar: number) => ({ loan_id: id(n), late_fee_so_far: soFar });
  const fee = (n: number, standing: string, owed: number, inFees = false) => ({
    fee_id: id(n), kind: "late", title: "Godaan", accession_no: "2001", ended_on: "2027-01-05", days: 5, amount: 50, owed, standing, in_fees: inFees, waived_reason: null,
  });
  const card = (kind: "child" | "staff") => {
    const actor = reader({
      "rpc.library_borrower": { data: [{ at_school: true, loan_days: 14, books_at_once: 2, times_late: 1 }] },
      "rpc.library_child_books": { data: [book(20, 30), book(21, 0)] },
      "rpc.library_child_late_fees": { data: [fee(30, "owed", 50), fee(31, "owed", 20, true), fee(32, "waiting", 50, true), fee(33, "paid", 0), fee(34, "waived", 0), { ...fee(35, "owed", 250), kind: "lost", days: null, amount: 250 }] },
    });
    return { actor, person: readPerson(actor as never, { kind, id: id(4) }, "2027-01-10") };
  };

  it("check 1: shows what Aarav still owes, part paid or waiting for Accounts too, and none that is paid or waived", async () => {
    const person = (await card("child").person)!;
    expect(person.lateFees.map((f) => [f.id, f.owed, f.amount, f.waiting, f.inFees])).toEqual([
      [id(30), 50, 50, false, false],
      [id(31), 20, 50, false, true],
      [id(32), 50, 50, true, true],
      [id(35), 250, 250, false, false],
    ]);
    // A lost book has its own line, with no days counted.
    expect(person.lateFees.map((f) => [f.kind, f.days])).toEqual([["late", 5], ["late", 5], ["late", 5], ["lost", null]]);
    expect([...person.feeSoFar]).toEqual([[id(20), 30]]);
  });

  it("a book given in spite of a late fee says who allowed it: Mrs Joshi (Librarian), or the email of someone with no name saved, read from this school's open loans", async () => {
    const actor = reader({
      "rpc.library_borrower": { data: [{ at_school: true, loan_days: 14, books_at_once: 2, times_late: 1 }] },
      "rpc.library_child_books": { data: [] },
      "rpc.library_child_late_fees": { data: [] },
      "library_loans.select": { data: [{ id: id(20), allowed_by: id(9) }, { id: id(21), allowed_by: id(8) }, { id: id(22), allowed_by: id(7) }] },
      "staff.select": { data: [{ user_id: id(9), full_name: "Mrs Joshi", email: "joshi@sunrise.test" }, { user_id: id(7), full_name: null, email: "office@sunrise.test" }] },
    });
    const person = (await readPerson(actor as never, { kind: "child", id: id(4) }, "2027-01-10"))!;
    expect([...person.allowedBy]).toEqual([[id(20), "Mrs Joshi"], [id(22), "office@sunrise.test"]]);
    for (const table of ["library_loans", "staff"]) {
      expect(actor.supabase.callsFor(table).filter((c) => c.method === "eq")).toContainEqual(expect.objectContaining({ args: ["school_id", expect.any(String)] }));
    }
  });

  it("asks for no late fee of Mrs Sharma (teacher): staff owe none", async () => {
    const { actor, person } = card("staff");
    expect((await person)!.lateFees).toEqual([]);
    expect(actor.supabase.calls.some((c) => c.table.startsWith("rpc.library_child"))).toBe(false);
  });

  it("a school that charges none, or has typed none, has no late fee to say", async () => {
    expect(await readLateFee(reader({ "library_late_fee_rules.select": { data: null } }))).toBeNull();
    expect(await readLateFee(reader({ "library_late_fee_rules.select": { data: { charged: "none", amount: null, most: null } } }))).toBeNull();
    expect(await readLateFee(reader({ "library_late_fee_rules.select": { data: { charged: "day", amount: 10, most: 100 } } }))).toEqual({ charged: "day", amount: 10, most: 100 });
  });
});

describe("the Loan rules page and what the last save says", () => {
  it("a school that lends 3 books for 14 days with 1 renewal sees exactly that, not 14 books for 3 days", async () => {
    const actor = reader({
      "class_levels.select": { data: [{ id: id(3), name: "Class 3" }] },
      "library_rules.select": { data: [{ borrower: "child", class_level_id: null, loan_days: 14, books_at_once: 3, renewals: 1 }] },
      "library_late_fee_rules.select": { data: null },
    });
    expect([...(await readRules(actor)).rules]).toEqual([["every", { days: 14, books: 3, renewals: 1 }]]);
    // Someone who keeps two schools' libraries reads this school's alone.
    for (const table of ["class_levels", "library_rules", "library_late_fee_rules"]) {
      expect(actor.supabase.callsFor(table).map((c) => [c.method, ...c.args]), table).toContainEqual(["eq", "school_id", id(1)]);
    }
  });

  it("a book back 8 days late says what it cost", async () => {
    const loan = { days_kept_late: 8, library_copies: { accession_no: "1041", library_books: { title: "The Blue Umbrella" } }, library_late_fees: { amount: 80 } };
    expect(await readSavedLoan(reader({ "library_loans.select": { data: loan } }), id(30))).toEqual({ number: "1041", title: "The Blue Umbrella", daysLate: 8, lateFee: 80 });
    expect((await readSavedLoan(reader({ "library_loans.select": { data: { ...loan, library_late_fees: null } } }), id(30)))?.lateFee).toBeNull();
  });

  it("the late fee named when a book is marked lost is that of this copy's own loan, ended as lost today, and no other", async () => {
    const actor = reader({ "library_loans.select": { data: { id: id(30), library_late_fees: { amount: "70.00" }, library_lost_charges: { amount: "250.00" } } } });
    expect(await readLostFee(actor, id(40), "2026-12-22")).toEqual({ lateFee: 70, mrp: 250 });
    const asked = actor.supabase.callsFor("library_loans").map((c) => [c.method, ...c.args]);
    for (const only of [["school_id", id(1)], ["copy_id", id(40)], ["outcome", "lost"], ["ended_on", "2026-12-22"]]) expect(asked).toContainEqual(["eq", ...only]);
    expect(asked).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(await readLostFee(reader({ "library_loans.select": { data: { id: id(30), library_late_fees: null, library_lost_charges: null } } }), id(40), "2026-12-22")).toEqual({ lateFee: null, mrp: null });
  });

  it("a lost book found today says what became of its MRP, waived or left for the school to settle, and only this school's copy is asked about", async () => {
    const found = (waived_at: string | null) => reader({ "library_lost_charges.select": { data: { amount: "250.00", waived_at } } });
    const actor = found("2026-12-22T10:00:00Z");
    expect(await readFoundCharge(actor, id(40), "2026-12-22")).toEqual({ amount: 250, settled: "gone" });
    const asked = actor.supabase.callsFor("library_lost_charges").map((c) => [c.method, ...c.args]);
    for (const only of [["eq", "school_id", id(1)], ["eq", "library_loans.copy_id", id(40)], ["gte", "found_at", "2026-12-22T00:00:00+05:30"], ["order", "found_at", { ascending: false }]]) expect(asked).toContainEqual(only);
    expect(await readFoundCharge(found(null), id(40), "2026-12-22")).toEqual({ amount: 250, settled: "paid" });
    expect(await readFoundCharge(reader({ "library_lost_charges.select": { data: null } }), id(40), "2026-12-22")).toBeNull();
  });

  it("Lost proposes the MRP the school gave the book, and nothing for a book it gave none", async () => {
    const actor = reader({ "library_copies.select": { data: [{ id: id(40), library_books: { mrp: "250.00" } }, { id: id(41), library_books: { mrp: null } }] } });
    expect([...(await readMrps(actor, [id(40), id(41)]))]).toEqual([[id(40), 250]]);
    expect(actor.supabase.callsFor("library_copies")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", id(1)] }));
    expect((await readMrps(actor, [])).size).toBe(0);
  });

  it("a late fee Mrs Joshi (Librarian) waived reads as waived, one she took as paid, and one still owed as neither", async () => {
    const fee = (waived_at: string | null, paid_at: string | null) =>
      readSettledFee(reader({ "library_late_fees.select": { data: { waived_at, paid_at, library_loans: { library_copies: { library_books: { title: "Godaan" } } } } } }), id(50));
    expect(await fee("2026-12-22T10:00:00Z", null)).toEqual({ kind: "late", title: "Godaan", settled: "waived" });
    expect(await fee(null, "2026-12-22T10:00:00Z")).toEqual({ kind: "late", title: "Godaan", settled: "paid" });
    expect(await fee(null, null)).toEqual({ kind: "late", title: "Godaan", settled: null });
    const lost = reader({ "library_late_fees.select": { data: null }, "library_lost_charges.select": { data: { waived_at: null, paid_at: "2026-12-22T10:00:00Z", library_loans: { library_copies: { library_books: { title: "Godaan" } } } } } });
    expect(await readSettledFee(lost, id(51))).toEqual({ kind: "lost", title: "Godaan", settled: "paid" });
  });
});
