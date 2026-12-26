"use server";

/**
 * Transport › Upload (docs/transport.md, "A school's sheet"): a school that
 * joins gives the buses it already runs, their drivers and marshals, its
 * routes with their stops and times, and which child uses which stop (the
 * owner, 22 December 2026). checkBusUpload() reads the file and says what is
 * new, what is in Rahat already and what could not be placed; saveBusUpload()
 * reads the same file again and adds what is new from today, for good;
 * busTemplate() is the sheet to fill in.
 *
 * The matching is lib/transport/upload.ts. Every step is written through the
 * same functions as the Transport pages, as the signed-in person, so the
 * database decides every rule and writes the log and what a family is told. A
 * save that stops midway keeps what it wrote and says so: the next upload of
 * the same file passes over that and goes on from there. What a colleague set
 * on a page meanwhile is read again just before the drivers and before each
 * part of the children, and stays.
 *
 * The person is re-read from their sign-in (staffForAction,
 * supabase.auth.getUser()), and must keep transport at the school of the
 * address.
 */

import type { CellValue } from "exceljs";
import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { cellWords, openWorkbook } from "@/lib/documents/reading/sheet";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { nameKey } from "@/lib/timetable/upload";
import { keepsTransportAt, readBuses, readHere, readPlaces } from "@/lib/transport/reads";
import { placingRefusalOf, refusalOf } from "@/lib/transport/refusals";
import { inSheetOrder, numberInFull, readBusSheet, SHEETS, stillFree, UPLOAD_MAX_BYTES, UPLOAD_MAX_COLUMNS, UPLOAD_MAX_LINES, type BusUpload, type Left, type SheetName, type Sheets } from "@/lib/transport/upload";
import { countsInWords, UPLOAD_WORDS as words, type UploadCounts } from "@/lib/transport/upload-words";
import { TRANSPORT_ERRORS, type TransportError } from "@/lib/transport/words";

type Refusal = { ok: false; error: string };

/** What an upload adds, or added, and what it leaves out, each with its place on the sheet. */
export type BusUploadAnswer =
  | { ok: true; counts: UploadCounts; already: number; noBus: number; left: { where: string; words: string }[] }
  | Refusal;

export type BusTemplate = { ok: true; name: string; base64: string } | Refusal;

const no = (error: TransportError): Refusal => ({ ok: false, error: TRANSPORT_ERRORS[error] });

/** The person who keeps transport at the school of the address, or why not. */
async function who(slug: string): Promise<{ ok: true; actor: StaffActor } | Refusal> {
  const got = await staffForAction(slug);
  if (!got.ok) return no(got.refusal === "sign_in" ? "sign_in" : got.refusal === "try_again" ? "try_again" : "not_yours");
  try {
    return (await keepsTransportAt(got.actor)) ? got : no("not_yours");
  } catch (error) {
    console.error("[transport] reading who keeps transport failed:", error);
    return no("try_again");
  }
}

/** A cell's words, with a whole number, also one a formula gives, in full. */
function wordsOf(value: CellValue): string {
  const shown = value !== null && typeof value === "object" && "result" in value ? value.result : value;
  return (typeof shown === "number" ? numberInFull(shown) : null) ?? cellWords(value);
}

/** The file's sheets Buses, Stops and Children as rows of words, or why it cannot be read. */
async function sheetsOf(file: unknown): Promise<{ ok: true; sheets: Sheets } | Refusal> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: words.errors.noFile };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { ok: false, error: words.errors.notASheet };
  if (file.size > UPLOAD_MAX_BYTES) return { ok: false, error: words.errors.tooBig };
  const workbook = await openWorkbook(new Uint8Array(await file.arrayBuffer()));
  if (!workbook) return { ok: false, error: words.errors.unreadable };
  const sheets: Partial<Record<SheetName, string[][]>> = {};
  for (const name of SHEETS) {
    const sheet = workbook.worksheets.find((ws) => ws.state === "visible" && nameKey(ws.name) === nameKey(words.sheets[name]));
    if (!sheet) continue;
    const rows: string[][] = [];
    const width = Math.min(sheet.columnCount, UPLOAD_MAX_COLUMNS);
    let filled = 0;
    sheet.eachRow((row, n) => {
      // Past the headings and a title above them, one line too many is enough to say so.
      if (filled > UPLOAD_MAX_LINES + 10) return;
      // Blank rows count too, so each line keeps its number.
      while (rows.length < n - 1) rows.push([]);
      // A box that spans several rows, such as a route beside its stops, says its words on each of them.
      const cells = Array.from({ length: width }, (_, c) => wordsOf(row.getCell(c + 1).value));
      rows.push(cells);
      if (cells.some((c) => c.trim() !== "")) filled += 1;
    });
    sheets[name] = rows;
  }
  return { ok: true, sheets };
}

/** The file matched to what the school holds today. */
async function readTheFile(slug: string, form: FormData): Promise<{ ok: true; actor: StaffActor; upload: BusUpload; today: string } | Refusal> {
  const me = await who(slug);
  if (!me.ok) return me;
  const file = await sheetsOf(form.get("file"));
  if (!file.ok) return file;
  const today = todayInIndia();
  try {
    const read = readBusSheet(file.sheets, await readHere(me.actor, today), today);
    return read.ok ? { ok: true, actor: me.actor, upload: read.upload, today } : read;
  } catch (error) {
    console.error("[transport] reading what the school's sheet is matched to failed:", error);
    return no("try_again");
  }
}

function answerOf(upload: BusUpload, counts: UploadCounts): BusUploadAnswer {
  const left = upload.left.map((l) => ({ where: words.where(l.sheet, l.row), words: l.words }));
  return { ok: true, counts, already: upload.already, noBus: upload.noBus, left };
}

/** The children of these lines, each once: one line may hold the way to school and another the way home. */
const studentsOf = (lines: BusUpload["children"]) => new Set(lines.map((c) => c.student));

const countsOf = (u: BusUpload): UploadCounts => ({
  buses: u.buses.length,
  crew: u.crew.length,
  routes: u.routes.length,
  stops: u.stops.length,
  children: studentsOf(u.children).size,
});

export async function checkBusUpload(slug: string, form: FormData): Promise<BusUploadAnswer> {
  const read = await readTheFile(slug, form);
  return read.ok ? answerOf(read.upload, countsOf(read.upload)) : read;
}

/** How many children's lines one call places: 945 took 2 seconds on a real database, and one call may run for 8. */
const CHILDREN_A_CALL = 500;

export async function saveBusUpload(slug: string, form: FormData): Promise<BusUploadAnswer> {
  const read = await readTheFile(slug, form);
  if (!read.ok) return read;
  const { actor, upload, today } = read;
  const { supabase, schoolId } = actor;
  if (Object.values(countsOf(upload)).every((n) => n === 0)) return { ok: false, error: words.nothingNew };

  const done: UploadCounts = { buses: 0, crew: 0, routes: 0, stops: 0, children: 0 };
  /** The ids of what this save makes, by the marks the file's lines name them with. */
  const made = new Map<string, string>();
  const idOf = (ref: string) => made.get(ref) ?? ref;
  const stop = (why: TransportError): Refusal => {
    revalidatePath(`/${slug}/transport`, "layout");
    return { ok: false, error: words.errors.stopped(TRANSPORT_ERRORS[why], countsInWords(done)) };
  };

  if (upload.buses.length) {
    const { data, error } = await supabase
      .from("buses")
      .insert(upload.buses.map((b) => ({ school_id: schoolId, name: b.name, number_plate: b.plate, seats: b.seats })))
      .select("id, name");
    if (error) return stop(refusalOf(error, "uploading buses"));
    // A school's buses never share a name.
    for (const b of upload.buses) made.set(b.ref, data!.find((row) => row.name === b.name)!.id);
    done.buses = upload.buses.length;
  }
  const meanwhile: Left[] = [];
  /** The school read once more, or null when that fails. */
  const again = async <T>(read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch (error) {
      console.error("[transport] reading the school again during an upload failed:", error);
      return null;
    }
  };
  const turns = upload.crew.length ? await again(async () => (await readBuses(actor, today)).turns) : [];
  if (!turns) return stop("try_again");
  const crew = stillFree.crew(upload.crew, turns, idOf);
  meanwhile.push(...crew.left);
  for (const c of crew.free) {
    const { error } = await supabase.rpc("set_bus_crew", { p_bus: idOf(c.bus), p_job: c.job, p_staff: c.staffId, p_from: today });
    if (error) return stop(refusalOf(error, "uploading a driver or marshal"));
    done.crew += 1;
  }
  for (const r of upload.routes) {
    const { data, error } = await supabase.rpc("add_bus_route", { p_school: schoolId, p_name: r.name, p_bus: idOf(r.bus), p_from: today });
    if (error) return stop(refusalOf(error, "uploading a route"));
    made.set(r.ref, data);
    done.routes += 1;
  }
  for (const s of upload.stops) {
    const { data, error } = await supabase.rpc("add_bus_stop", {
      p_route: idOf(s.route),
      p_name: s.name,
      p_to_school: s.times.to_school,
      p_to_home: s.times.to_home,
      p_from: today,
    });
    if (error) return stop(refusalOf(error, "uploading a stop"));
    made.set(s.ref, data);
    done.stops += 1;
  }
  const placed: BusUpload["children"] = [];
  for (let at = 0; at < upload.children.length; at += CHILDREN_A_CALL) {
    const asked = upload.children.slice(at, at + CHILDREN_A_CALL);
    const places = await again(() => readPlaces(actor, { children: asked.map((c) => c.student) }, today));
    if (!places) return stop("try_again");
    const { free: part, left } = stillFree.children(asked, places);
    meanwhile.push(...left);
    if (part.length === 0) continue;
    const { error } = await supabase.rpc("place_children_on_buses", {
      p_school: schoolId,
      p_places: part.flatMap((c) => c.places.map((p) => ({ student: c.student, stop: idOf(p.stop), trips: p.trips }))),
      p_from: today,
    });
    if (error) return stop(placingRefusalOf(error, "uploading the children"));
    placed.push(...part);
    done.children = studentsOf(placed).size;
  }

  revalidatePath(`/${slug}/transport`, "layout");
  return answerOf({ ...upload, left: inSheetOrder([...upload.left, ...meanwhile]) }, done);
}

/**
 * The sheet to fill in: the three sheets' headings, every child in a Section
 * today with only the route and stops left to write, and the staff as Rahat
 * matches them.
 */
export async function busTemplate(slug: string): Promise<BusTemplate> {
  const me = await who(slug);
  if (!me.ok) return me;
  let here: Awaited<ReturnType<typeof readHere>>;
  try {
    here = await readHere(me.actor, todayInIndia());
  } catch (error) {
    console.error("[transport] reading the school's lists for the template failed:", error);
    return no("try_again");
  }
  const byWords = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
  const children = [...here.children].sort((a, b) => byWords(a.section, b.section) || byWords(a.name, b.name));
  const lines: Record<SheetName, string[][]> = { buses: [], stops: [], children: children.map((c) => [c.admissionNo ?? "", c.name, c.section]) };

  const ExcelJS = (await import("exceljs")).default;
  const book = new ExcelJS.Workbook();
  book.creator = "Rahat";
  const add = (name: string, headings: readonly string[], rows: readonly string[][], width: number) => {
    const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.columns = headings.map((header) => ({ header, width }));
    // Every cell is text, so "7:05 am" stays as typed; a plain string is never run, even one starting with "=".
    headings.forEach((_, c) => (sheet.getColumn(c + 1).numFmt = "@"));
    sheet.addRows(rows.map((r) => [...r]));
    sheet.getRow(1).font = { bold: true };
  };
  for (const name of SHEETS) add(words.sheets[name], Object.values(words.columns[name]), lines[name], 22);
  add(words.staffSheet, [words.staffSheet], here.staff.map((p) => (p.email ? `${p.name} (${p.email})` : p.name)).sort(byWords).map((p) => [p]), 44);

  const buffer = await book.xlsx.writeBuffer();
  return { ok: true, name: words.templateName, base64: Buffer.from(buffer as ArrayBuffer).toString("base64") };
}
