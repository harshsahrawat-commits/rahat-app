"use server";

/**
 * Upload sheet, on a month of Salaries (docs/pay.md, "Uploading
 * the month's sheet"; group 2's salary flow, pull request 4; the owner's 2a
 * of 15 November 2026). Whoever looks after salaries uploads the sheet the
 * accounts office already keeps; checkPaySheet reads it and says what it
 * read (each column, how many rows are ready to save, every row to fix,
 * every row that does not add up, who on the staff is not on it);
 * savePaySheet reads the same file again, saves nothing while any row is
 * wrong, and then hands every row to record_pay_sheet() in one go, which
 * saves all of it or none.
 * paySheetTemplate gives a sheet with the month's staff filled in.
 *
 * The file is never stored (the build order's reading 4): the database keeps
 * each saved row, the file's name, its fingerprint and the columns, so next
 * month's sheet is read the same way. A day paid left empty keeps the
 * person's paid or not paid as it is, and a row with only a day keeps their
 * amounts: a sheet never undoes a tick by leaving a cell out.
 *
 * The database holds every rule again (record_pay_sheet(), migration
 * 20261115220000_salaries.sql): who may record, a month up to this one, each
 * row someone on the staff that month and named once, a day paid not after
 * today and near the month, amounts in rupees, and the screen's key, so a
 * second press of the same Save saves nothing again. The person is re-read
 * from their sign-in (staffForAction, supabase.auth.getUser()), and checking
 * also asks schools_i_pay(), since reading the month's payslips is theirs
 * alone.
 */

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { cellWords, eachCsvRow, openWorkbook } from "@/lib/documents/reading/sheet";
import { emailPayslipsNote, payKeyUsed } from "@/lib/leaving/after-days";
import { codeKey, matchRows } from "@/lib/pay/match";
import { monthFromSlug, monthWords, payLines, rupees, type PayLine } from "@/lib/pay/payslip";
import { holderOf, monthOf, onStaffIn, payDayProblem } from "@/lib/pay/salaries";
import { allRows, handOverMonths, namesInMonth } from "@/lib/pay/salaries-reads";
import { SALARIES_WORDS as S } from "@/lib/pay/salaries-words";
import {
  addsUp,
  columnProblems,
  cut,
  findHeadings,
  hasAmounts,
  hasPay,
  layoutOf,
  readColumns,
  readDay,
  readRows,
  ROLES,
  SHEET_MAX_BYTES,
  SHEET_MAX_COLUMNS,
  SHEET_MAX_ROWS,
  type Column,
  type Layout,
  type Role,
  type SheetRow,
} from "@/lib/pay/sheet";
import { SHEET_WORDS as words } from "@/lib/pay/sheet-words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

type Refusal = { ok: false; error: string };
type Actor = Pick<StaffActor, "supabase" | "schoolId">;

/** Who on the staff is not on the sheet: a few names, and how many more. */
const MISSING_NAMED = 10;
/** This many blank rows in a row end the sheet. */
const BLANK_RUN = 1000;

export type SheetCheck =
  | {
      ok: true;
      columns: { heading: string; role: Role }[];
      /** What is wrong with the columns as a whole; the rows are read once it is put right. */
      columnError: string | null;
      ready: number;
      already: number;
      leftOut: number;
      problems: { row: number; words: string }[];
      notes: { row: number; words: string }[];
      missing: { names: string[]; more: number };
    }
  | Refusal;

export type SheetSaved =
  | {
      ok: true;
      changed: number;
      already: number;
      /** Who a new payslip was emailed to, or could not be, among those who no longer sign in to Rahat (L13). */
      emailNote?: string;
    }
  | Refusal;

export type SheetTemplate = { ok: true; name: string; base64: string } | Refusal;

/** The person, when they look after salaries at this school today. */
async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | Refusal> {
  const who = await staffForAction(slug);
  if (!who.ok) return { ok: false, error: who.refusal === "sign_in" ? S.signIn : who.refusal === "try_again" ? S.couldntSave : S.notYours };
  const paying = await who.actor.supabase.rpc("schools_i_pay");
  if (paying.error) {
    console.error("[pay-sheet] schools_i_pay failed:", paying.error);
    return { ok: false, error: S.couldntSave };
  }
  if (!Array.isArray(paying.data) || !paying.data.includes(who.actor.schoolId)) return { ok: false, error: S.notYours };
  return { ok: true, actor: who.actor };
}

/** The month of the address, as its first day, when it has come. */
function monthOfSlug(slug: string): string | null {
  const first = monthFromSlug(slug);
  return first && first <= monthOf(todayInIndia()) ? first : null;
}

type FileRows = { ok: true; rows: string[][]; sheet: string; name: string; sha256: string };

/** The file's first visible sheet (or the CSV) as rows of words, blank rows kept so each keeps its number. */
async function rowsOf(file: FormDataEntryValue | null): Promise<FileRows | Refusal> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: words.errors.noFile };
  if (file.size > SHEET_MAX_BYTES) return { ok: false, error: words.errors.tooBig };
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".csv") && !lower.endsWith(".xlsx")) return { ok: false, error: words.errors.notASheet };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const name = cut(file.name.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim(), 200).trim() || "sheet";
  const rows: string[][] = [];
  let filled = 0;
  let blanks = 0;
  let done = false;
  const keep = (cells: string[]) => {
    if (done) return false;
    if (cells.every((c) => c.trim() === "")) {
      // Blank rows are kept only under a filled one, so each row keeps its
      // number; a long run of them (a sheet formatted far down) ends it.
      blanks += 1;
      done = blanks > BLANK_RUN;
      return !done;
    }
    // A sheet with more people than any month's, its headings and a title above them.
    filled += 1;
    done = filled > SHEET_MAX_ROWS + 20;
    for (; blanks > 0; blanks--) rows.push([]);
    rows.push(cells);
    return !done;
  };
  if (lower.endsWith(".csv")) {
    const read = eachCsvRow(bytes, (row) => {
      keep(row.slice(0, SHEET_MAX_COLUMNS));
    });
    return read ? { ok: true, rows, sheet: "CSV", name, sha256 } : { ok: false, error: words.errors.unreadable };
  }
  const workbook = await openWorkbook(bytes);
  const sheet = workbook?.worksheets.find((ws) => ws.state === "visible");
  if (!sheet) return { ok: false, error: words.errors.unreadable };
  const width = Math.min(sheet.columnCount, SHEET_MAX_COLUMNS);
  for (let r = 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const cells: string[] = [];
    for (let c = 1; c <= width; c++) {
      const cell = row.getCell(c);
      // A merged cell's words belong to its first cell only, as readExcel() reads them.
      cells.push(cell.isMerged && cell.master.address !== cell.address ? "" : cellWords(cell.value));
    }
    if (!keep(cells)) break;
  }
  return { ok: true, rows, sheet: sheet.name, name, sha256 };
}

/** The accounts office's choice of what each column holds, when the screen sent one. */
function chosenRoles(value: FormDataEntryValue | null): Role[] | null {
  if (typeof value !== "string" || value === "") return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.length <= SHEET_MAX_COLUMNS && parsed.every((r) => (ROLES as readonly unknown[]).includes(r))) {
      return parsed as Role[];
    }
  } catch {
    // An unreadable choice is no choice: Rahat reads the columns itself.
  }
  return null;
}

type Slip = {
  staff_id: string;
  version: number;
  paid_on: string | null;
  net: unknown;
  gross: unknown;
  deductions: unknown;
  lines: unknown;
  sheet_name: string | null;
  sheet_code: string | null;
};

/** What the school holds that the sheet is read against. Throws when a read fails. */
async function schoolFor(actor: Actor, month: string) {
  const [rows, codes, slips, layout, then, handedOver] = await Promise.all([
    allRows<{ id: string; full_name: string | null; email: string | null; joined_on: string | null; left_on: string | null }>((from, to) =>
      actor.supabase.from("staff").select("id, full_name, email, joined_on, left_on").eq("school_id", actor.schoolId).order("id").range(from, to),
    ),
    // Oldest first, so the last code a person had is the one the template gives.
    allRows<{ id: string; staff_id: string; month: string; sheet_code: string }>((from, to) =>
      actor.supabase
        .from("payslips")
        .select("id, staff_id, month, sheet_code")
        .eq("school_id", actor.schoolId)
        .not("sheet_code", "is", null)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    allRows<Slip>((from, to) =>
      actor.supabase
        .from("payslips")
        .select("staff_id, version, paid_on, net, gross, deductions, lines, sheet_name, sheet_code")
        .eq("school_id", actor.schoolId)
        .eq("month", month)
        .order("staff_id")
        .order("version", { ascending: false })
        .range(from, to),
    ),
    actor.supabase
      .from("pay_batches")
      .select("layout")
      .eq("school_id", actor.schoolId)
      .eq("source", "sheet")
      .order("recorded_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    namesInMonth(actor.supabase, actor.schoolId, month),
    handOverMonths(actor.supabase, actor.schoolId),
  ]);
  if (layout.error) throw layout.error;
  // An admin account handed on since is the person before's in their own months (20261223150000): the sheet, its
  // template and "not on the sheet" name Anita, at her address, for her months, though the row now carries Kavita's.
  const staff = rows.map((s) => {
    const held = then.get(s.id);
    return held ? { ...s, full_name: held.name, email: held.email } : s;
  });

  // An admin account's code counts only from payslips of the same holder as the sheet's month (review of #1571,
  // finding 4): the code on Anita's payslips is hers, so in Kavita's months it finds nobody, and her template has none.
  const sameHolder = (c: { staff_id: string; month: string }) => {
    const firsts = handedOver.get(c.staff_id);
    return !firsts || holderOf(firsts, c.month) === holderOf(firsts, month);
  };
  const ownCodes = codes.filter(sameHolder);

  // A code an earlier payslip gave one person only; a code two people had names nobody.
  const owners = new Map<string, Set<string>>();
  for (const c of ownCodes) {
    const key = codeKey(c.sheet_code);
    owners.set(key, (owners.get(key) ?? new Set()).add(c.staff_id));
  }
  const byCode = new Map([...owners].filter(([, ids]) => ids.size === 1).map(([key, ids]) => [key, [...ids][0]!] as const));
  const lastCode = new Map<string, string>();
  for (const c of ownCodes) lastCode.set(c.staff_id, c.sheet_code);

  const inForce = new Map<string, Slip>();
  for (const s of slips) if (!inForce.has(s.staff_id)) inForce.set(s.staff_id, s);

  return {
    onStaff: staff.filter((s) => onStaffIn(s, month)),
    everyone: staff.map((s) => ({ id: s.id, name: s.full_name, email: s.email, here: onStaffIn(s, month) })),
    byCode,
    lastCode,
    inForce,
    remembered: isLayout(layout.data?.layout) ? layout.data.layout : null,
  };
}

function isLayout(value: unknown): value is Layout {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as Layout).columns) &&
    (value as Layout).columns.every((c) => typeof c?.heading === "string" && (ROLES as readonly string[]).includes(c?.role))
  );
}

/** A saved row as record_pay_sheet() takes it. */
type SaveRow = {
  staff_id: string;
  paid_on: string | null;
  net: number | null;
  gross: number | null;
  deductions: number | null;
  lines: PayLine[];
  sheet_name: string | null;
  sheet_code: string | null;
};

function sameLines(a: PayLine[], b: unknown): boolean {
  if (!Array.isArray(b) || a.length !== b.length) return false;
  return a.every((l, i) => {
    const o = b[i] as Partial<PayLine> | null;
    return !!o && o.label === l.label && o.side === l.side && rupees(o.amount) === l.amount;
  });
}

/** Whether the row would change nothing: the person's payslip in force already says all of it. */
function sameAs(row: SaveRow, slip: Slip | undefined): boolean {
  return (
    !!slip &&
    slip.paid_on === row.paid_on &&
    rupees(slip.net as number | string | null) === row.net &&
    rupees(slip.gross as number | string | null) === row.gross &&
    rupees(slip.deductions as number | string | null) === row.deductions &&
    sameLines(row.lines, slip.lines)
  );
}

type Reading =
  | {
      ok: true;
      columns: Column[];
      columnError: string | null;
      problems: { row: number; words: string }[];
      notes: { row: number; words: string }[];
      rows: SaveRow[];
      already: number;
      leftOut: number;
      missing: { names: string[]; more: number };
      file: FileRows;
      layout: Layout;
    }
  | Refusal;

/** The column problem in words, the first one: the screen fixes them one at a time. */
function columnWords(columns: Column[]): string | null {
  const [first] = columnProblems(columns);
  if (!first) return null;
  if (first.kind === "twoColumns") return words.errors.twoColumns(words.roles[first.role]);
  return first.kind === "noOne" ? words.errors.noOne : words.errors.tooManyLines;
}

/** Reads the sheet against the school's month, saving nothing. */
async function readSheet(actor: Actor, month: string, form: FormData): Promise<Reading> {
  const file = await rowsOf(form.get("file"));
  if (!file.ok) return file;
  const today = todayInIndia();
  const label = monthWords(month);

  // A day for a sheet with no Paid on column, the same for every row.
  const dayAsked = form.get("paidOn");
  let oneDay: string | null = null;
  if (typeof dayAsked === "string" && dayAsked !== "") {
    // A real day only: the database would refuse 2026-02-30 at the save.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayAsked) || readDay(dayAsked) !== dayAsked) return { ok: false, error: words.problems.paidFar(label) };
    const wrong = payDayProblem(dayAsked, month, today);
    if (wrong) return { ok: false, error: wrong === "later" ? words.problems.paidLater : words.problems.paidFar(label) };
    oneDay = dayAsked;
  }

  const headings = findHeadings(file.rows);
  if (headings === null) return { ok: false, error: words.errors.noHeadings };

  let school: Awaited<ReturnType<typeof schoolFor>>;
  try {
    school = await schoolFor(actor, month);
  } catch (error) {
    console.error("[pay-sheet] reading the school's staff and payslips failed:", error);
    return { ok: false, error: S.couldntSave };
  }

  const columns = readColumns(file.rows[headings]!, school.remembered, chosenRoles(form.get("roles")));
  const layout = layoutOf(file.sheet, headings + 1, columns);
  const empty = { problems: [], notes: [], rows: [], already: 0, leftOut: 0, missing: { names: [], more: 0 } };
  const columnError = columnWords(columns);
  if (columnError) return { ok: true, columns, columnError, file, layout, ...empty };

  const read = readRows(file.rows, headings, columns);
  if (read.rows.length + read.problems.filter((p) => p.kind === "noOne").length > SHEET_MAX_ROWS) {
    return { ok: false, error: words.errors.tooMany };
  }

  const problems: { row: number; words: string }[] = read.problems.map((p) => ({
    row: p.row,
    words: p.kind === "amount" ? words.problems.amount(p.words, p.heading) : p.kind === "day" ? words.problems.day(p.words) : words.problems.noOne,
  }));
  const wrongRows = new Set(problems.map((p) => p.row));
  const named = new Set<string>();

  // A row with no amounts and no day of its own (someone not paid yet left
  // blank on the template, or left at 0, 0 and 0 by a register's formulas; a
  // vacancy; someone who has left) is left out, and "Paid on (optional)"
  // never makes it paid. It is matched only to know whether its person is on
  // the sheet; nothing about it is a row to fix.
  const blank = (r: SheetRow) => !hasPay(r) && !wrongRows.has(r.row);
  const leftOut = read.rows.filter(blank);
  for (const r of leftOut) {
    const [m] = matchRows([r], school.everyone, school.byCode);
    if (m && "staffId" in m) named.add(m.staffId);
  }
  const toSave = read.rows.filter((r) => !blank(r));
  const matches = matchRows(toSave, school.everyone, school.byCode);

  const rows: SaveRow[] = [];
  const notes: { row: number; words: string }[] = [];
  let already = 0;
  toSave.forEach((r, i) => {
    const m = matches[i]!;
    if ("problem" in m) {
      const why =
        m.problem === "notFound"
          ? words.problems.notFound(m.words, label)
          : m.problem === "sameName"
            ? words.problems.sameName(m.words)
            : m.problem === "twice"
              ? words.problems.twice(m.other)
              : words.problems.disagree;
      problems.push({ row: r.row, words: why });
      return;
    }
    named.add(m.staffId);
    if (r.paidOn) {
      const wrong = payDayProblem(r.paidOn, month, today);
      if (wrong) {
        problems.push({ row: r.row, words: wrong === "later" ? words.problems.paidLater : words.problems.paidFar(label) });
        return;
      }
    }
    if (wrongRows.has(r.row)) return;
    const slip = school.inForce.get(m.staffId);
    const amounts = hasAmounts(r);
    const row: SaveRow = {
      staff_id: m.staffId,
      // An empty cell keeps the day as it is; a row with only a day keeps the amounts.
      paid_on: r.paidOn ?? oneDay ?? slip?.paid_on ?? null,
      net: amounts ? r.net : rupees(slip?.net as number | string | null),
      gross: amounts ? r.gross : rupees(slip?.gross as number | string | null),
      deductions: amounts ? r.deductions : rupees(slip?.deductions as number | string | null),
      lines: amounts ? r.lines : payLines(slip?.lines),
      // A row that gives no code or name (a sheet of only Name and Paid on,
      // or amounts by email) keeps the ones on this month's payslip in
      // force, as a tick does (mark_pay()), so a new version never takes the
      // employee code off the month's payslip (#852).
      sheet_name: (r.name ? cut(r.name, 120).trim() : null) || slip?.sheet_name || null,
      sheet_code: r.code || slip?.sheet_code || null,
    };
    if (amounts && addsUp(row.lines, row.gross, row.deductions, row.net) === false) {
      notes.push({ row: r.row, words: words.doesNotAddUp(r.name ?? r.email ?? r.code ?? "") });
    }
    if (sameAs(row, slip)) already += 1;
    rows.push(row);
  });

  const absent = school.onStaff
    .filter((s) => !named.has(s.id))
    .map((s) => s.full_name?.trim() || s.email || S.noName)
    .sort((a, b) => a.localeCompare(b, "en-IN", { sensitivity: "base" }));
  problems.sort((a, b) => a.row - b.row);
  return {
    ok: true,
    columns,
    columnError: null,
    problems,
    notes,
    rows,
    already,
    leftOut: leftOut.length,
    missing: { names: absent.slice(0, MISSING_NAMED), more: Math.max(0, absent.length - MISSING_NAMED) },
    file,
    layout,
  };
}

/** Reads the sheet and says what Rahat read, saving nothing. */
export async function checkPaySheet(slug: string, monthSlugWord: string, form: FormData): Promise<SheetCheck> {
  const gated = await gate(slug);
  if (!gated.ok) return gated;
  const month = monthOfSlug(monthSlugWord);
  if (!month) return { ok: false, error: S.month };
  const read = await readSheet(gated.actor, month, form);
  if (!read.ok) return read;
  return {
    ok: true,
    columns: read.columns.map((c) => ({ heading: c.heading, role: c.role })),
    columnError: read.columnError,
    ready: read.rows.length - read.already,
    already: read.already,
    leftOut: read.leftOut,
    problems: read.problems,
    notes: read.notes,
    missing: read.missing,
  };
}

/** The database's refusals of a save, in words. */
function refusal(error: { code?: string; hint?: string | null; message?: string }): Refusal {
  switch (error.hint) {
    case "pay_not_yours":
      return { ok: false, error: S.notYours };
    case "pay_month":
      return { ok: false, error: S.month };
    case "pay_paid_later":
      return { ok: false, error: words.problems.paidLater };
    case "pay_rows":
      return { ok: false, error: words.errors.tooMany };
    case "pay_paid_on":
    case "pay_staff_unknown":
    case "pay_staff_twice":
    case "pay_key_taken":
      return { ok: false, error: words.errors.changed };
  }
  if (error.code === "42501") return { ok: false, error: S.notYours };
  console.error("[pay-sheet] record_pay_sheet failed:", error);
  return { ok: false, error: S.couldntSave };
}

/** Reads the sheet again and saves every row in one go, or nothing while any row is wrong. */
export async function savePaySheet(slug: string, monthSlugWord: string, key: string, form: FormData): Promise<SheetSaved> {
  const gated = await gate(slug);
  if (!gated.ok) return gated;
  const { actor } = gated;
  const month = monthOfSlug(monthSlugWord);
  if (!month) return { ok: false, error: S.month };
  if (!isUuid(key ?? "")) return { ok: false, error: S.couldntSave };
  const read = await readSheet(actor, month, form);
  if (!read.ok) return read;
  if (read.columnError) return { ok: false, error: read.columnError };
  // A row can have more than one problem (two amounts it cannot read): count rows, as the screen does.
  if (read.problems.length > 0) return { ok: false, error: words.errors.fixFirst(new Set(read.problems.map((p) => p.row)).size) };
  if (read.rows.length === 0) return { ok: false, error: words.errors.nothing };
  if (read.rows.length === read.already) return { ok: false, error: words.errors.nothingNew };

  // Asked before the save: a second press of the same Save must not email again (L13).
  const keyUsed = await payKeyUsed(actor.supabase, { schoolId: actor.schoolId, key });
  const { data, error } = await actor.supabase.rpc("record_pay_sheet", {
    p_school: actor.schoolId,
    p_month: month,
    p_key: key,
    p_file_name: read.file.name,
    p_file_sha256: read.file.sha256,
    p_layout: read.layout,
    p_rows: read.rows,
  });
  if (error) return refusal(error);
  const row = Array.isArray(data) ? data[0] : null;
  // Every page of the school reads pay: My pay, Salaries, and the counts.
  revalidatePath("/[school]", "layout");
  // Someone whose days in Rahat after their last day are over gets their new payslip by email (L13).
  const emailNote =
    row?.batch_id && (row.saved ?? 0) > 0
      ? await emailPayslipsNote(actor.supabase, { schoolId: actor.schoolId, batchId: row.batch_id, today: todayInIndia(), keyUsed })
      : null;
  return { ok: true, changed: row?.saved ?? 0, already: row?.unchanged ?? 0, ...(emailNote ? { emailNote } : {}) };
}

/**
 * A template for the month: the headings Rahat reads, and a row for everyone
 * on the staff that month with their name, email and the employee code an
 * earlier payslip gave them, so every row matches as it is.
 */
export async function paySheetTemplate(slug: string, monthSlugWord: string): Promise<SheetTemplate> {
  const gated = await gate(slug);
  if (!gated.ok) return gated;
  const month = monthOfSlug(monthSlugWord);
  if (!month) return { ok: false, error: S.month };
  let school: Awaited<ReturnType<typeof schoolFor>>;
  try {
    school = await schoolFor(gated.actor, month);
  } catch (error) {
    console.error("[pay-sheet] reading the school's staff failed:", error);
    return { ok: false, error: S.couldntSave };
  }
  const people = [...school.onStaff].sort((a, b) =>
    (a.full_name?.trim() || "￿").localeCompare(b.full_name?.trim() || "￿", "en-IN", { sensitivity: "base" }),
  );

  const ExcelJS = (await import("exceljs")).default;
  const book = new ExcelJS.Workbook();
  book.creator = "Rahat";
  const sheet = book.addWorksheet(words.templateSheet, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = words.templateColumns.map((header, i) => ({ header, width: i < 3 ? 28 : 16 }));
  sheet.getRow(1).font = { bold: true };
  // Name, code and email are text, so a code like "0014" keeps its zeros.
  for (const c of [1, 2, 3]) sheet.getColumn(c).numFmt = "@";
  for (const p of people) {
    // Plain strings: Excel shows them as text and never runs one starting with "=".
    sheet.addRow([p.full_name?.trim() ?? "", school.lastCode.get(p.id) ?? "", p.email ?? ""]);
  }
  const buffer = await book.xlsx.writeBuffer();
  return { ok: true, name: words.templateName(monthWords(month)), base64: Buffer.from(buffer as ArrayBuffer).toString("base64") };
}
