import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { SALARIES_WORDS as S } from "@/lib/pay/salaries-words";
import { SHEET_WORDS as W } from "@/lib/pay/sheet-words";

/**
 * Upload sheet on Salaries (docs/pay.md, "Uploading the month's
 * sheet"; pull request 4), with Supabase and "who is asking" mocked. Who may
 * record pay, the month, each row someone on the staff named once, the day
 * paid, the amounts and the repeated key are record_pay_sheet()'s rules,
 * proven in the tenant-isolation suite (supabase/rls.integration.test.ts,
 * "salaries"); here: what is read from the file, what is said back, what is
 * sent, the carry-over of a day or of amounts the sheet leaves out, and the
 * refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath, mockEmailPayslips, mockKeyUsed } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockEmailPayslips: vi.fn(),
  mockKeyUsed: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
// Who gets a payslip by email is lib/leaving/after-days.test.ts's (L13).
vi.mock("@/lib/leaving/after-days", () => ({ emailPayslipsNote: mockEmailPayslips, payKeyUsed: mockKeyUsed }));

import { checkPaySheet, paySheetTemplate, savePaySheet } from "./pay-sheet";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const KEY = id(2);
const ASHA = id(3);
const RAVI = id(4);
const SUNITA = id(5);
const MEENA = id(6);
const GONE = id(7);

const staff = [
  { id: ASHA, full_name: "Asha Verma", email: "asha@school.in", joined_on: null, left_on: null },
  { id: RAVI, full_name: "Ravi Kumar", email: null, joined_on: null, left_on: null },
  { id: SUNITA, full_name: "Sunita Sharma", email: "sunita@school.in", joined_on: null, left_on: null },
  { id: MEENA, full_name: "Meena Joshi", email: null, joined_on: null, left_on: null },
  // Left before October: not on the staff that month.
  { id: GONE, full_name: "Gopal Old", email: null, joined_on: null, left_on: "2026-08-31" },
];

/** Sunita's October already says paid on 1 November, ₹38,800. */
const sunitaSlip = {
  staff_id: SUNITA,
  version: 1,
  paid_on: "2026-11-01",
  net: "38800.00",
  gross: "40000.00",
  deductions: "1200.00",
  lines: [
    { label: "Basic", amount: 40000, side: "earning" },
    { label: "PF", amount: 1200, side: "deduction" },
  ],
};

const isCodes = (chain: CallRecord[]) => chain.some((c) => c.method === "not");

function setup(extra: MockResponses = {}, slips: unknown[] = [sunitaSlip]) {
  const supabase = createMockSupabase({
    user: { id: "user-1" },
    responses: {
      "rpc.schools_i_pay": { data: [SCHOOL] },
      "staff.select": { data: staff },
      "payslips.select": (chain) =>
        isCodes(chain) ? { data: [{ id: id(90), staff_id: ASHA, month: "2026-10-01", sheet_code: "E-014" }] } : { data: slips },
      "pay_batches.select": { data: null },
      ...extra,
    },
  });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role: "custom", fullName: "Arun Mehta", codes: ["pay.manage"] },
  });
  return supabase;
}

const HEADINGS = "S. No.,Name,Emp code,Email,Basic,HRA,PF,Gross,Total deductions,Net pay,Paid on";

function sheet(lines: string[], name = "october.csv", extra: Record<string, string> = {}) {
  const form = new FormData();
  form.set("file", new File([lines.join("\n")], name, { type: "text/csv" }));
  for (const [k, v] of Object.entries(extra)) form.set(k, v);
  return form;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockEmailPayslips.mockResolvedValue(null);
  mockKeyUsed.mockResolvedValue(false);
});

describe("checkPaySheet", () => {
  it("says what it read: each column, who is ready, who is already so, who is left out, what does not add up and who is missing", async () => {
    const supabase = setup();
    const form = sheet([
      "Sunrise School salary register",
      HEADINGS,
      // Matched by the code an earlier payslip gave Asha.
      '1,,e-014,,"30,000",12000,1800,42000,1800,40200,01/11/2026',
      // Does not add up: the net is 1,000 more than the lines.
      "2,Ravi Kumar,,,20000,,,20000,,21000,",
      // Exactly Sunita's payslip in force: already so.
      "3,Smt. Sunita Sharma,,,40000,,1200,40000,1200,38800,01/11/2026",
      // Meena's row has no amounts and no day: left out.
      "4,Meena Joshi,,,,,,,,,",
      ",Total,,,90000,12000,3000,102000,3000,100000,",
    ]);
    const check = await checkPaySheet("sunrise", "2026-10", form);
    expect(check).toEqual({
      ok: true,
      columns: [
        { heading: "S. No.", role: "skip" },
        { heading: "Name", role: "name" },
        { heading: "Emp code", role: "code" },
        { heading: "Email", role: "email" },
        { heading: "Basic", role: "earning" },
        { heading: "HRA", role: "earning" },
        { heading: "PF", role: "deduction" },
        { heading: "Gross", role: "gross" },
        { heading: "Total deductions", role: "deductions" },
        { heading: "Net pay", role: "net" },
        { heading: "Paid on", role: "paidOn" },
      ],
      columnError: null,
      ready: 2,
      already: 1,
      leftOut: 1,
      problems: [],
      notes: [{ row: 4, words: W.doesNotAddUp("Ravi Kumar") }],
      missing: { names: [], more: 0 },
    });
    // Reading saves nothing.
    expect(supabase.callsFor("rpc.record_pay_sheet")).toHaveLength(0);
  });

  it("names every row to fix: an amount or a day it cannot read, no one, someone not on the staff, two people with one name, the same person twice, a day after today", async () => {
    setup({
      "staff.select": { data: [...staff, { id: id(8), full_name: "Ravi Kumar", email: "ravi.k@school.in", joined_on: null, left_on: null }] },
    });
    const check = await checkPaySheet(
      "sunrise",
      "2026-10",
      sheet([
        HEADINGS,
        "1,Asha Verma,,,abc,,,,,100,",
        "2,Meena Joshi,,,1000,,,,,1000,32/13/2026",
        "3,,,,5000,,,,,5000,",
        "4,Gopal Old,,,5000,,,,,5000,",
        "5,Ravi Kumar,,,5000,,,,,5000,",
        "6,,,asha@school.in,5000,,,,,5000,",
        "7,Sunita Sharma,,,5000,,,,,5000,01/12/2099",
      ]),
    );
    expect(check.ok && check.problems).toEqual([
      { row: 2, words: W.problems.amount("abc", "Basic") },
      { row: 3, words: W.problems.day("32/13/2026") },
      { row: 4, words: W.problems.noOne },
      { row: 5, words: W.problems.notFound("Gopal Old", "October 2026") },
      { row: 6, words: W.problems.sameName("Ravi Kumar") },
      { row: 7, words: W.problems.twice(2) },
      { row: 8, words: W.problems.paidLater },
    ]);
  });

  it("reads the columns as the accounts office chose, and stops at a column problem before reading any row", async () => {
    setup();
    const lines = [HEADINGS, "1,Asha Verma,,,30000,12000,1800,42000,1800,40200,"];
    // HRA chosen as a deduction.
    const roles = ["skip", "name", "code", "email", "earning", "deduction", "deduction", "gross", "deductions", "net", "paidOn"];
    const chosen = await checkPaySheet("sunrise", "2026-10", sheet(lines, "october.csv", { roles: JSON.stringify(roles) }));
    expect(chosen.ok && chosen.columns[5]).toEqual({ heading: "HRA", role: "deduction" });
    expect(chosen.ok && chosen.notes).toEqual([{ row: 2, words: W.doesNotAddUp("Asha Verma") }]);

    const twoNets = roles.map((r) => (r === "gross" ? "net" : r));
    const refused = await checkPaySheet("sunrise", "2026-10", sheet(lines, "october.csv", { roles: JSON.stringify(twoNets) }));
    expect(refused.ok && refused.columnError).toBe(W.errors.twoColumns("Net pay"));
    expect(refused.ok && refused.ready).toBe(0);

    // A choice that is not a list of roles is no choice: Rahat reads the columns itself.
    const junk = await checkPaySheet("sunrise", "2026-10", sheet(lines, "october.csv", { roles: '["boss"]' }));
    expect(junk.ok && junk.columns[5]).toEqual({ heading: "HRA", role: "earning" });
  });

  it("reads the columns the way the school's last sheet did", async () => {
    setup({
      "pay_batches.select": {
        data: { layout: { sheet: "CSV", header_row: 1, columns: [{ heading: "spl pay", role: "earning" }] } },
      },
    });
    const check = await checkPaySheet("sunrise", "2026-10", sheet(["Name,Spl. Pay,Net pay", "Asha Verma,500,500"]));
    expect(check.ok && check.columns).toEqual([
      { heading: "Name", role: "name" },
      { heading: "Spl. Pay", role: "earning" },
      { heading: "Net pay", role: "net" },
    ]);
  });

  it("refuses a file that is missing, too big, not a sheet, or has no headings row, and a day for everyone after today", async () => {
    setup();
    const empty = new FormData();
    expect(await checkPaySheet("sunrise", "2026-10", empty)).toEqual({ ok: false, error: W.errors.noFile });
    const big = new FormData();
    big.set("file", new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.csv"));
    expect(await checkPaySheet("sunrise", "2026-10", big)).toEqual({ ok: false, error: W.errors.tooBig });
    expect(await checkPaySheet("sunrise", "2026-10", sheet(["a,b"], "october.pdf"))).toEqual({ ok: false, error: W.errors.notASheet });
    expect(await checkPaySheet("sunrise", "2026-10", sheet(["Remarks,Basic", "x,1"]))).toEqual({ ok: false, error: W.errors.noHeadings });
    expect(await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS], "october.csv", { paidOn: "2099-01-01" }))).toEqual({
      ok: false,
      error: W.problems.paidLater,
    });
    expect(await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS], "october.csv", { paidOn: "2026-01-01" }))).toEqual({
      ok: false,
      error: W.problems.paidFar("October 2026"),
    });
  });

  it("is only for whoever looks after salaries, and only for a month that has come", async () => {
    const supabase = setup({ "rpc.schools_i_pay": { data: [] } });
    expect(await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS]))).toEqual({ ok: false, error: S.notYours });
    expect(supabase.callsFor("staff")).toHaveLength(0);

    setup({ "rpc.schools_i_pay": { error: { message: "down" } } });
    expect(await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS]))).toEqual({ ok: false, error: S.couldntSave });

    setup();
    expect(await checkPaySheet("sunrise", "2099-01", sheet([HEADINGS]))).toEqual({ ok: false, error: S.month });
    expect(await checkPaySheet("sunrise", "october", sheet([HEADINGS]))).toEqual({ ok: false, error: S.month });

    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS]))).toEqual({ ok: false, error: S.signIn });
  });

  it("says it could not read the school when a read fails, rather than reading the sheet against no one", async () => {
    setup({ "staff.select": { error: { message: "down" } } });
    expect(await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS, "1,Asha Verma,,,1,,,,,1,"]))).toEqual({
      ok: false,
      error: S.couldntSave,
    });
  });
});

describe("a month's sheet saved after Mr Khan's days in Rahat (L13)", () => {
  const NOTE = "Emailed to Imran Khan, who no longer signs in to Rahat, with the payslip attached.";
  const form = () => sheet(["Name,Emp code,Basic,Net pay", "Asha Verma,,30000,30000"], "november.csv", { paidOn: "2026-11-01" });

  it("check 5: after saving the sheet, the accounts office is told Mr Khan's payslip was emailed to him", async () => {
    const supabase = setup({ "rpc.record_pay_sheet": { data: [{ batch_id: id(50), saved: 1, unchanged: 0 }] } });
    mockEmailPayslips.mockResolvedValue(NOTE);
    expect(await savePaySheet("sunrise", "2026-10", KEY, form())).toEqual({ ok: true, changed: 1, already: 0, emailNote: NOTE });
    expect(mockKeyUsed).toHaveBeenCalledWith(supabase, { schoolId: SCHOOL, key: KEY });
    expect(mockEmailPayslips).toHaveBeenCalledWith(supabase, { schoolId: SCHOOL, batchId: id(50), today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), keyUsed: false });
  });

  it("a second press of the same Save, which the database answers with the first save's counts again, is told the key was used, so emails nothing again", async () => {
    setup({ "rpc.record_pay_sheet": { data: [{ batch_id: KEY, saved: 1, unchanged: 0 }] } });
    mockKeyUsed.mockResolvedValue(true);
    expect(await savePaySheet("sunrise", "2026-10", KEY, form())).toEqual({ ok: true, changed: 1, already: 0 });
    expect(mockEmailPayslips.mock.calls[0]![1]).toMatchObject({ keyUsed: true });
  });
});

describe("savePaySheet", () => {
  it("sends every row in one go with the screen's key, the file's name and fingerprint and the columns, keeping a day or amounts the sheet leaves out", async () => {
    const supabase = setup({ "rpc.record_pay_sheet": { data: [{ batch_id: KEY, saved: 2, unchanged: 1 }] } });
    const form = sheet([
      "Name,Emp code,Basic,PF,Net pay,Paid on",
      // A new month for Asha, with a day.
      "Asha Verma,E-014,30000,0,30000,01/11/2026",
      // Only a day for Sunita: her amounts stay as they are.
      "Sunita Sharma,,,,,02/11/2026",
      // Amounts for Ravi and no day.
      "Ravi Kumar,,20000,1000,19000,",
    ]);
    expect(await savePaySheet("sunrise", "2026-10", KEY, form)).toEqual({ ok: true, changed: 2, already: 1 });
    const sent = supabase.callsFor("rpc.record_pay_sheet")[0]!.args[0] as Record<string, unknown>;
    expect(sent).toMatchObject({
      p_school: SCHOOL,
      p_month: "2026-10-01",
      p_key: KEY,
      p_file_name: "october.csv",
      p_layout: {
        sheet: "CSV",
        header_row: 1,
        columns: [
          { heading: "name", role: "name" },
          { heading: "emp code", role: "code" },
          { heading: "basic", role: "earning" },
          { heading: "pf", role: "deduction" },
          { heading: "net pay", role: "net" },
          { heading: "paid on", role: "paidOn" },
        ],
      },
    });
    expect(sent.p_file_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(sent.p_rows).toEqual([
      {
        staff_id: ASHA,
        paid_on: "2026-11-01",
        net: 30000,
        gross: null,
        deductions: null,
        // A zero makes no line.
        lines: [{ label: "Basic", amount: 30000, side: "earning" }],
        sheet_name: "Asha Verma",
        sheet_code: "E-014",
      },
      {
        staff_id: SUNITA,
        paid_on: "2026-11-02",
        net: 38800,
        gross: 40000,
        deductions: 1200,
        lines: sunitaSlip.lines,
        sheet_name: "Sunita Sharma",
        sheet_code: null,
      },
      {
        staff_id: RAVI,
        paid_on: null,
        net: 19000,
        gross: null,
        deductions: null,
        lines: [
          { label: "Basic", amount: 20000, side: "earning" },
          { label: "PF", amount: 1000, side: "deduction" },
        ],
        sheet_name: "Ravi Kumar",
        sheet_code: null,
      },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("keeps a person's day paid when their row leaves it empty, and gives every row the day chosen for a sheet with none", async () => {
    let supabase = setup();
    await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Basic,Net pay", "Sunita Sharma,41000,41000"]));
    expect((supabase.callsFor("rpc.record_pay_sheet")[0]!.args[0] as { p_rows: { paid_on: string | null }[] }).p_rows[0]!.paid_on).toBe(
      "2026-11-01",
    );

    supabase = setup();
    await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Basic,Net pay", "Asha Verma,30000,30000"], "october.csv", { paidOn: "2026-11-03" }));
    expect((supabase.callsFor("rpc.record_pay_sheet")[0]!.args[0] as { p_rows: { paid_on: string | null }[] }).p_rows[0]!.paid_on).toBe(
      "2026-11-03",
    );
  });

  it("keeps the employee code and name of the payslip in force when the sheet gives none, as a tick does (#852)", async () => {
    const coded = { ...sunitaSlip, paid_on: null, sheet_name: "Smt. Sunita Sharma", sheet_code: "E-021" };
    // Only Name and Paid on: the amounts, lines, code and name all stay as they are.
    let supabase = setup({}, [coded]);
    await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Paid on", "Sunita Sharma,01/11/2026"]));
    let sent = supabase.callsFor("rpc.record_pay_sheet")[0]!.args[0] as { p_rows: Record<string, unknown>[] };
    expect(sent.p_rows).toEqual([
      {
        staff_id: SUNITA,
        paid_on: "2026-11-01",
        net: 38800,
        gross: 40000,
        deductions: 1200,
        lines: sunitaSlip.lines,
        sheet_name: "Sunita Sharma",
        sheet_code: "E-021",
      },
    ]);

    // Amounts by email, with no name or code column: the code and name in force stay too.
    supabase = setup({}, [coded]);
    await savePaySheet("sunrise", "2026-10", KEY, sheet(["Email,Basic,Net pay", "sunita@school.in,41000,41000"]));
    sent = supabase.callsFor("rpc.record_pay_sheet")[0]!.args[0] as { p_rows: Record<string, unknown>[] };
    expect(sent.p_rows[0]).toMatchObject({ net: 41000, sheet_name: "Smt. Sunita Sharma", sheet_code: "E-021" });

    // A code the sheet does give is the one saved.
    supabase = setup({}, [{ ...coded, staff_id: ASHA, sheet_code: "E-001" }]);
    await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Emp code,Paid on", "Asha Verma,E-014,01/11/2026"]));
    sent = supabase.callsFor("rpc.record_pay_sheet")[0]!.args[0] as { p_rows: Record<string, unknown>[] };
    expect(sent.p_rows[0]).toMatchObject({ staff_id: ASHA, sheet_name: "Asha Verma", sheet_code: "E-014" });
  });

  it("leaves out a blank row, of someone not paid yet, a vacancy or someone who has left, and never makes it paid with the day for everyone", async () => {
    const supabase = setup({ "rpc.record_pay_sheet": { data: [{ batch_id: KEY, saved: 1, unchanged: 0 }] } });
    const form = sheet(
      [
        "Name,Emp code,Basic,Net pay",
        "Asha Verma,,30000,30000",
        // Ravi is not paid yet: his template row is left blank.
        "Ravi Kumar,,,",
        // A vacancy and someone who left: blank, so not rows to fix.
        "Vacant,,,",
        "Gopal Old,,,",
        // Sunita's register row is worked out by formulas that read 0 until her pay is in.
        "Sunita Sharma,,0,0",
      ],
      "october.csv",
      { paidOn: "2026-11-01" },
    );
    const check = await checkPaySheet("sunrise", "2026-10", form);
    expect(check.ok && [check.ready, check.leftOut, check.problems]).toEqual([1, 4, []]);
    // Ravi and Sunita are on the sheet, so not missing; Meena is.
    expect(check.ok && check.missing).toEqual({ names: ["Meena Joshi"], more: 0 });
    await savePaySheet("sunrise", "2026-10", KEY, form);
    const sent = supabase.callsFor("rpc.record_pay_sheet")[0]!.args[0] as { p_rows: { staff_id: string; paid_on: string | null }[] };
    expect(sent.p_rows.map((r) => [r.staff_id, r.paid_on])).toEqual([[ASHA, "2026-11-01"]]);
  });

  it("refuses a day for everyone that is not a real day", async () => {
    setup();
    expect(await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS], "october.csv", { paidOn: "2026-10-32" }))).toEqual({
      ok: false,
      error: W.problems.paidFar("October 2026"),
    });
  });

  it("reads an Excel sheet's first visible sheet, a merged cell's words once, and stops at a long run of blank rows", async () => {
    const supabase = setup({ "rpc.record_pay_sheet": { data: [{ batch_id: KEY, saved: 2, unchanged: 0 }] } });
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    book.addWorksheet("Old", { state: "hidden" }).addRow(["Name", "Net pay"]);
    const ws = book.addWorksheet("October");
    ws.addRow(["Sunrise School, salary register"]);
    ws.mergeCells("A1:D1");
    ws.addRow(["Employee name", "", "Basic", "Net pay"]);
    ws.mergeCells("A2:B2");
    ws.addRow(["Asha Verma", "", 30000, 30000]);
    ws.mergeCells("A3:B3");
    ws.addRow(["Ravi Kumar", "", 20000, 20000]);
    // Formatted far down: a long run of blank rows, then a row that is never read.
    ws.getRow(1500).getCell(1).value = "Meena Joshi";
    ws.getRow(1500).getCell(4).value = 100;
    const form = new FormData();
    form.set("file", new File([(await book.xlsx.writeBuffer()) as ArrayBuffer], "October.xlsx"));
    const check = await checkPaySheet("sunrise", "2026-10", form);
    expect(check.ok && check.columns).toEqual([
      { heading: "Employee name", role: "name" },
      { heading: "Basic", role: "earning" },
      { heading: "Net pay", role: "net" },
    ]);
    expect(check.ok && [check.ready, check.problems]).toEqual([2, []]);
    await savePaySheet("sunrise", "2026-10", KEY, form);
    const sent = supabase.callsFor("rpc.record_pay_sheet")[0]!.args[0] as { p_layout: { sheet: string; header_row: number } };
    expect([sent.p_layout.sheet, sent.p_layout.header_row]).toEqual(["October", 2]);
  });

  it("saves nothing while a row is wrong, when no row has anything, or when every row is already so", async () => {
    const supabase = setup();
    expect(await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Net pay", "Nobody Here,100", "Asha Verma,abc"]))).toEqual({
      ok: false,
      error: W.errors.fixFirst(2),
    });
    // One row with two amounts it cannot read is one row to fix.
    expect(await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Basic,Net pay", "Asha Verma,abc,xyz"]))).toEqual({
      ok: false,
      error: W.errors.fixFirst(1),
    });
    expect(await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Net pay,Remarks", "Asha Verma,,on leave"]))).toEqual({
      ok: false,
      error: W.errors.nothing,
    });
    expect(
      await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Basic,PF,Gross,Total deductions,Net pay,Paid on", "Sunita Sharma,40000,1200,40000,1200,38800,01/11/2026"])),
    ).toEqual({ ok: false, error: W.errors.nothingNew });
    expect(
      await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Net pay,Net salary", "Asha Verma,1,1"])),
    ).toEqual({ ok: false, error: W.errors.twoColumns("Net pay") });
    expect(await savePaySheet("sunrise", "2026-10", "not-a-key", sheet(["Name,Net pay", "Asha Verma,1"]))).toEqual({
      ok: false,
      error: S.couldntSave,
    });
    expect(supabase.callsFor("rpc.record_pay_sheet")).toHaveLength(0);
  });

  it("puts the database's refusals into words", async () => {
    const cases: [string | null, string | undefined, string][] = [
      ["pay_not_yours", "42501", S.notYours],
      ["pay_month", "23514", S.month],
      ["pay_paid_later", "23514", W.problems.paidLater],
      ["pay_rows", "23514", W.errors.tooMany],
      ["pay_staff_unknown", "23514", W.errors.changed],
      ["pay_staff_twice", "23514", W.errors.changed],
      ["pay_key_taken", "23514", W.errors.changed],
      [null, "42501", S.notYours],
      [null, "XX000", S.couldntSave],
    ];
    for (const [hint, code, error] of cases) {
      setup({ "rpc.record_pay_sheet": { error: { hint, code, message: "refused" } } });
      expect(await savePaySheet("sunrise", "2026-10", KEY, sheet(["Name,Net pay", "Asha Verma,1"]))).toEqual({ ok: false, error });
    }
  });
});

describe("a sheet for a month before the admin account was handed on (20261223150000)", () => {
  // Asha's row is the admin account, handed to Kavita Rao on 22 December: it carries Kavita's name and address now,
  // and October was Anita Rao's, as the database says (pay_names_in_month(), tested on a real database, check 15).
  const handedOn = () =>
    setup({
      "staff.select": { data: [{ ...staff[0], full_name: "Kavita Rao", email: "kavita@school.in" }, ...staff.slice(1)] },
      "rpc.pay_names_in_month": { data: [{ staff_id: ASHA, name: "Anita Rao", email: "anita@school.in" }] },
      // Kavita's months begin in December (admin_hand_over_months(), tested on a real database, check 20).
      "rpc.admin_hand_over_months": { data: [{ staff_id: ASHA, first_month: "2026-12-01" }] },
    });

  it("matches October's row for Anita Rao at her own address to the account, and lists Anita, not Kavita, as not on a sheet without her", async () => {
    const supabase = handedOn();
    const check = await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS, "1,Anita Rao,,anita@school.in,30000,,,30000,,30000,"]));
    expect(check.ok && { ready: check.ready, problems: check.problems }).toEqual({ ready: 1, problems: [] });
    expect(supabase.callsFor("rpc.pay_names_in_month")).toEqual([expect.objectContaining({ args: [{ p_school: SCHOOL, p_month: "2026-10-01" }] })]);
    const without = await checkPaySheet("sunrise", "2026-10", sheet([HEADINGS, "1,Ravi Kumar,,,20000,,,20000,,20000,"]));
    expect(without.ok && without.missing.names).toContain("Anita Rao");
    expect(without.ok && without.missing.names).not.toContain("Kavita Rao");
  });

  it("gives October's template with Anita Rao's name and address on the account's row", async () => {
    handedOn();
    const made = await paySheetTemplate("sunrise", "2026-10");
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(made.ok ? made.base64 : "", "base64") as never);
    const rows: unknown[][] = [];
    book.getWorksheet(W.templateSheet)!.eachRow((row) => rows.push((row.values as unknown[]).slice(1, 4)));
    expect(rows).toContainEqual(["Anita Rao", "E-014", "anita@school.in"]);
    expect(rows.flat()).not.toContain("Kavita Rao");
  });
});

describe("a sheet for a month after the admin account was handed on (20261223150000; review of #1571, finding 4)", () => {
  // December is Kavita Rao's own month: the database names nobody before her (pay_names_in_month() answers no row),
  // and E-014 is the code Anita's October payslip carried, so in December it is nobody's.
  const kavitasMonth = () =>
    setup({
      "staff.select": { data: [{ ...staff[0], full_name: "Kavita Rao", email: "kavita@school.in" }, ...staff.slice(1)] },
      "rpc.pay_names_in_month": { data: [] },
      "rpc.admin_hand_over_months": { data: [{ staff_id: ASHA, first_month: "2026-12-01" }] },
    });

  it("reads December's row for Anita Rao with her old code E-014 and her address as not found, never as Kavita's pay", async () => {
    const supabase = kavitasMonth();
    const check = await checkPaySheet("sunrise", "2026-12", sheet([HEADINGS, "1,Anita Rao,E-014,anita@school.in,30000,,,30000,,30000,"]));
    expect(check.ok && check.ready).toBe(0);
    expect(check.ok && check.problems).toContainEqual({ row: 2, words: W.problems.notFound("Anita Rao", "December 2026") });
    expect(supabase.callsFor("rpc.admin_hand_over_months")).toEqual([expect.objectContaining({ args: [{ p_school: SCHOOL }] })]);
  });

  it("gives December's template with Kavita Rao's name and address on the account's row and no code: E-014 was Anita's", async () => {
    kavitasMonth();
    const made = await paySheetTemplate("sunrise", "2026-12");
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(made.ok ? made.base64 : "", "base64") as never);
    const rows: unknown[][] = [];
    book.getWorksheet(W.templateSheet)!.eachRow((row) => rows.push((row.values as unknown[]).slice(1, 4)));
    expect(rows).toContainEqual(["Kavita Rao", "", "kavita@school.in"]);
    expect(rows.flat()).not.toContain("E-014");
  });
});

describe("a sheet for a month of an admin account handed on twice (20261223150000; part 64's review of #1571)", () => {
  // Anita Rao handed the account to Kavita Rao on 1 November and Kavita to Ravi Kumar on 15 December: November and
  // December are Kavita's, January on Ravi's (admin_hand_over_months(), tested on a real database, check 20). E-014 is
  // the code Anita's October payslip carried, so on December's sheet, Kavita's month, it is nobody's. (Months a sheet
  // may be for have come already, so the two hand-overs are before today.)
  const kavitasDecember = () =>
    setup({
      "staff.select": { data: [{ ...staff[0], full_name: "Ravi Kumar", email: "ravi@school.in" }, ...staff.slice(1)] },
      "rpc.pay_names_in_month": { data: [{ staff_id: ASHA, name: "Kavita Rao", email: "kavita@school.in" }] },
      "rpc.admin_hand_over_months": {
        data: [
          { staff_id: ASHA, first_month: "2026-11-01" },
          { staff_id: ASHA, first_month: "2027-01-01" },
        ],
      },
    });

  it("reads December's row for Anita Rao with her old code E-014 as not found, never as Kavita's pay, counting both hand-overs", async () => {
    kavitasDecember();
    const check = await checkPaySheet("sunrise", "2026-12", sheet([HEADINGS, "1,Anita Rao,E-014,anita@school.in,30000,,,30000,,30000,"]));
    expect(check.ok && check.ready).toBe(0);
    expect(check.ok && check.problems).toContainEqual({ row: 2, words: W.problems.notFound("Anita Rao", "December 2026") });
  });
});

describe("paySheetTemplate", () => {
  it("gives a register with the headings Rahat reads and a row for everyone on the staff that month, with their last code and email", async () => {
    setup();
    const made = await paySheetTemplate("sunrise", "2026-10");
    expect(made.ok && made.name).toBe(W.templateName("October 2026"));
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(made.ok ? made.base64 : "", "base64") as never);
    const ws = book.getWorksheet(W.templateSheet)!;
    const rows: unknown[][] = [];
    ws.eachRow((row) => rows.push((row.values as unknown[]).slice(1, 4)));
    expect(rows).toEqual([
      ["Name", "Employee code", "Email"],
      ["Asha Verma", "E-014", "asha@school.in"],
      ["Meena Joshi", "", ""],
      ["Ravi Kumar", "", ""],
      ["Sunita Sharma", "", "sunita@school.in"],
    ]);
    expect((ws.getRow(1).values as unknown[]).slice(1)).toEqual([...W.templateColumns]);
  });

  it("is only for whoever looks after salaries", async () => {
    setup({ "rpc.schools_i_pay": { data: [id(99)] } });
    expect(await paySheetTemplate("sunrise", "2026-10")).toEqual({ ok: false, error: S.notYours });
  });
});
