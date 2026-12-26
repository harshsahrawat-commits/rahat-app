import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createMockSupabase, type MockResponses, type MockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * A school's present buses uploaded from its own Excel sheet (check 19 of the
 * transport plan, 22 December 2026), with Supabase and "who is asking" mocked.
 * What each line is matched to is tested in lib/transport/upload.test.ts, and
 * the whole load on a real database in the tenant-isolation suite
 * ("Transport:"); here: what the file is read as, what is asked of the
 * database and in what order, and what is said when it stops on the way.
 */

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-12-22" }));

import { busTemplate, checkBusUpload, saveBusUpload } from "./upload-buses";
import { TRANSPORT_WORDS } from "@/lib/transport/words";
import { UPLOAD_WORDS } from "@/lib/transport/upload-words";

const SCHOOL = "school-1";
const { errors, why } = UPLOAD_WORDS;

/** A table read page by page answers its rows on the first page only (everyRow()). */
const paged =
  (rows: unknown[]) =>
  (chain: { method: string; args: unknown[] }[]) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? rows : [] });
const inSection = (id: string, name: string, number: string, section: string, level: string) => ({
  id: `enrolment-${id}`,
  student_id: id,
  valid_to: null,
  students: { full_name: name, admission_no: number },
  sections: { name: section, class_levels: { name: `Class ${level}`, short_name: level }, academic_sessions: { ends_on: "2027-03-31" } },
});

/** A school with its staff and children in Rahat and no bus yet, whose database makes what it is asked for. */
const joining: MockResponses = {
  "rpc.schools_i_keep_transport": { data: [SCHOOL] },
  "buses.select": { data: [] },
  "rpc.bus_crew_of": { data: [] },
  "bus_routes.select": { data: [] },
  "bus_route_buses.select": paged([]),
  "bus_stops.select": paged([]),
  "bus_stop_times.select": paged([]),
  "bus_places.select": paged([]),
  "staff.select": paged([
    { id: "ramesh", full_name: "Ramesh Kumar", email: null },
    { id: "kavita", full_name: "Kavita Devi", email: "kavita@school.test" },
  ]),
  "enrollments.select": paged([inSection("diya", "Diya Nair", "1050", "A", "1"), inSection("aarav", "Aarav Sharma", "1042", "B", "6")]),
  "buses.insert": { data: [{ id: "bus-id-4", name: "Bus 4" }] },
  "rpc.add_bus_route": { data: "route-id-rohini" },
};

function setup(responses: MockResponses = {}) {
  let stops = 0;
  const supabase = createMockSupabase({
    user: { id: "khan" },
    responses: { ...joining, "rpc.add_bus_stop": () => ({ data: `stop-id-${++stops}` }), ...responses },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, userId: "khan", slug: "nextgen" } });
  return supabase;
}

const asked = (supabase: MockSupabase, fn: string) => supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0]);
const inserted = (supabase: MockSupabase) => supabase.callsFor("buses").filter((c) => c.method === "insert").map((c) => c.args[0]);
/** Nothing the school keeps was written. */
const nothingSaved = (supabase: MockSupabase) => {
  expect(inserted(supabase)).toEqual([]);
  for (const fn of ["set_bus_crew", "add_bus_route", "add_bus_stop", "place_children_on_buses"]) expect(asked(supabase, fn), fn).toEqual([]);
};

type Cell = string | number | Date | { formula: string; result: number } | null;
const SHEET: Record<string, Cell[][]> = {
  Buses: [
    ["Bus", "Number plate", "Seats", "Driver", "Marshal"],
    ["Bus 4", "dl 1p c 4321", 40, "Ramesh Kumar", "Kavita Devi"],
  ],
  Stops: [
    ["Route", "Bus", "Stop", "Pick-up", "Drop"],
    ["Rohini Sector 21", "Bus 4", "Sector 21 market", "7:05 am", "2:35 pm"],
    ["Rohini Sector 21", "Bus 4", "Shiv temple", "7:10 am", "2:30 pm"],
  ],
  Children: [
    ["Admission number", "Child", "Section", "Route", "Pick-up stop", "Drop stop"],
    [1042, "Aarav Sharma", "6-B", "Rohini Sector 21", "Sector 21 market", "Sector 21 market"],
    [1050, "Diya Nair", "1-A", "Rohini Sector 21", "Shiv temple", "Sector 21 market"],
  ],
};

async function formOf(book: ExcelJS.Workbook, name = "Our buses.xlsx"): Promise<FormData> {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(await book.xlsx.writeBuffer())], name));
  return form;
}
function bookOf(sheets: Record<string, Cell[][]>): ExcelJS.Workbook {
  const book = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) book.addWorksheet(name).addRows(rows);
  return book;
}
const upload = (sheets: Record<string, Cell[][]> = SHEET) => formOf(bookOf(sheets));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("check 19: Mr Khan (Transport in-charge) uploads the buses the school already runs", () => {
  it("the check counts what is on the sheet and saves nothing", async () => {
    const supabase = setup();
    expect(await checkBusUpload("nextgen", await upload())).toEqual({
      ok: true,
      counts: { buses: 1, crew: 2, routes: 1, stops: 2, children: 2 },
      already: 0,
      noBus: 0,
      left: [],
    });
    nothingSaved(supabase);
  });

  it("the save writes the bus, its driver and marshal, its route, its stops with their times, and each child's stops, from today and for good", async () => {
    const supabase = setup();
    expect(await saveBusUpload("nextgen", await upload())).toMatchObject({ ok: true, counts: { buses: 1, crew: 2, routes: 1, stops: 2, children: 2 }, left: [] });
    expect(inserted(supabase)).toEqual([[{ school_id: SCHOOL, name: "Bus 4", number_plate: "DL 1P C 4321", seats: 40 }]]);
    expect(asked(supabase, "set_bus_crew")).toEqual([
      { p_bus: "bus-id-4", p_job: "driver", p_staff: "ramesh", p_from: "2026-12-22" },
      { p_bus: "bus-id-4", p_job: "marshal", p_staff: "kavita", p_from: "2026-12-22" },
    ]);
    expect(asked(supabase, "add_bus_route")).toEqual([{ p_school: SCHOOL, p_name: "Rohini Sector 21", p_bus: "bus-id-4", p_from: "2026-12-22" }]);
    expect(asked(supabase, "add_bus_stop")).toEqual([
      { p_route: "route-id-rohini", p_name: "Sector 21 market", p_to_school: "07:05", p_to_home: "14:35", p_from: "2026-12-22" },
      { p_route: "route-id-rohini", p_name: "Shiv temple", p_to_school: "07:10", p_to_home: "14:30", p_from: "2026-12-22" },
    ]);
    expect(asked(supabase, "place_children_on_buses")).toEqual([
      {
        p_school: SCHOOL,
        p_from: "2026-12-22",
        p_places: [
          { student: "aarav", stop: "stop-id-1", trips: ["to_school", "to_home"] },
          { student: "diya", stop: "stop-id-2", trips: ["to_school"] },
          { student: "diya", stop: "stop-id-1", trips: ["to_home"] },
        ],
      },
    ]);
  });

  it("a child Rahat cannot find is listed with its sheet and row, before the save and after it, and the rest is saved", async () => {
    const sheets = { ...SHEET, Children: [...SHEET.Children!, ["1999", "Riya Sen", "2-A", "Rohini Sector 21", "Shiv temple", "Shiv temple"]] };
    const left = [{ where: "Children, row 4", words: why.noChildNumber("1999") }];
    setup();
    expect(await checkBusUpload("nextgen", await upload(sheets))).toMatchObject({ ok: true, counts: { children: 2 }, left });
    const supabase = setup();
    expect(await saveBusUpload("nextgen", await upload(sheets))).toMatchObject({ ok: true, counts: { children: 2 }, left });
    expect(asked(supabase, "place_children_on_buses")).toHaveLength(1);
  });

  it("a route written once in a box that spans its stops, and times kept as Excel keeps them, are read as they look", async () => {
    const book = bookOf({
      ...SHEET,
      Stops: [
        ["Route", "Bus", "Stop", "Pick-up", "Drop"],
        ["Rohini Sector 21", "Bus 4", "Sector 21 market", new Date(Date.UTC(1899, 11, 30, 7, 5)), new Date(Date.UTC(1899, 11, 30, 14, 35))],
        [null, null, "Shiv temple", new Date(Date.UTC(1899, 11, 30, 7, 10)), new Date(Date.UTC(1899, 11, 30, 14, 30))],
      ],
    });
    book.getWorksheet("Stops")!.mergeCells("A2:A3");
    const supabase = setup();
    expect(await saveBusUpload("nextgen", await formOf(book))).toMatchObject({ ok: true, counts: { routes: 1, stops: 2, children: 2 }, left: [] });
    expect(asked(supabase, "add_bus_stop")).toMatchObject([
      { p_to_school: "07:05", p_to_home: "14:35" },
      { p_to_school: "07:10", p_to_home: "14:30" },
    ]);
  });

  it("an admission number kept as a number is read in full, and one too long for Excel to keep is listed", async () => {
    const school = { "enrollments.select": paged([inSection("aarav", "Aarav Sharma", "2026000001042", "B", "6"), inSection("diya", "Diya Nair", "2026000001040", "A", "1"), inSection("kabir", "Kabir Khan", "202600000104205", "B", "6")]) };
    const line = (number: Cell) => [number, null, null, "Rohini Sector 21", "Sector 21 market", null];
    const supabase = setup(school);
    const got = await saveBusUpload("nextgen", await upload({ ...SHEET, Children: [SHEET.Children![0]!, line(2026000001042), line({ formula: "A1+1", result: 202600000104205 }), line(20260000010420512)] }));
    expect(got).toMatchObject({ ok: true, counts: { children: 2 }, left: [{ where: "Children, row 4", words: why.longNumber("2.02600000104205E+16") }] });
    expect((asked(supabase, "place_children_on_buses")[0] as { p_places: { student: string }[] }).p_places.map((p) => p.student)).toEqual(["aarav", "kabir"]);
    // The noise a sum leaves behind is no part of a number: 40 seats stay 40.
    setup();
    expect(await checkBusUpload("nextgen", await upload({ Buses: [SHEET.Buses![0]!, ["Bus 4", null, { formula: "SUM(A1)", result: 40.000000000000007 }, null, null]] }))).toMatchObject({ ok: true, counts: { buses: 1 }, left: [] });
  });

  it("a child whose two journeys stand on two lines is one child, before the save and after it", async () => {
    const market = "Sector 21 market";
    const sheets = { ...SHEET, Children: [SHEET.Children![0]!, [1050, null, null, "Rohini Sector 21", market, null], [1050, null, null, "Rohini Sector 21", null, market], [1042, null, null, "Rohini Sector 21", market, market]] };
    setup();
    expect(await checkBusUpload("nextgen", await upload(sheets))).toMatchObject({ ok: true, counts: { children: 2 }, left: [] });
    const supabase = setup();
    expect(await saveBusUpload("nextgen", await upload(sheets))).toMatchObject({ ok: true, counts: { children: 2 }, left: [] });
    expect((asked(supabase, "place_children_on_buses")[0] as { p_places: unknown[] }).p_places).toHaveLength(3);
  });

  it("a line below empty rows is listed with the number Excel shows beside it", async () => {
    setup();
    const book = bookOf({ ...SHEET, Children: [[], [], SHEET.Children![0]!, [], SHEET.Children![1]!] });
    book.getWorksheet("Children")!.getRow(9).values = ["1999", "Riya Sen", "2-A", "Rohini Sector 21", "Shiv temple", ""];
    expect(await checkBusUpload("nextgen", await formOf(book))).toMatchObject({ ok: true, counts: { children: 1 }, left: [{ where: "Children, row 9", words: why.noChildNumber("1999") }] });
  });

  it("a sheet hidden in the file, such as last year's buses, is not read", async () => {
    setup();
    const book = bookOf(SHEET);
    book.getWorksheet("Buses")!.state = "hidden";
    expect(await checkBusUpload("nextgen", await formOf(book))).toMatchObject({ ok: true, counts: { buses: 0, crew: 0 } });
    for (const sheet of book.worksheets) sheet.state = "hidden";
    // Excel keeps one sheet in sight.
    book.addWorksheet("Notes");
    expect(await checkBusUpload("nextgen", await formOf(book))).toEqual({ ok: false, error: errors.noSheets });
  });

  it("a save that stops on the way says what was saved and what to do next", async () => {
    const supabase = setup({ "rpc.add_bus_stop": { error: { code: "23514", hint: "transport_removed" } } });
    expect(await saveBusUpload("nextgen", await upload())).toEqual({
      ok: false,
      error: errors.stopped(TRANSPORT_WORDS.removed, "1 bus, 2 drivers and marshals and 1 route"),
    });
    expect(asked(supabase, "place_children_on_buses")).toEqual([]);

    setup({ "buses.insert": { error: { code: "23505" } } });
    expect(await saveBusUpload("nextgen", await upload())).toEqual({ ok: false, error: errors.stopped(TRANSPORT_WORDS.nameTaken, "") });
    // The last seat was given on a page meanwhile: said of the children, not of the bus's seats.
    setup({ "rpc.place_children_on_buses": { error: { code: "23514", hint: "bus_full" } } });
    expect(await saveBusUpload("nextgen", await upload())).toEqual({
      ok: false,
      error: errors.stopped(TRANSPORT_WORDS.noSeat, "1 bus, 2 drivers and marshals, 1 route and 2 stops"),
    });
  });

  it("a stop or a driver a colleague sets on a page while the sheet is being saved stays, and is listed", async () => {
    let reads = 0;
    const supabase = setup({
      // Nobody on the first read; by the time Bus 4 is made, a colleague has named its driver.
      "rpc.bus_crew_of": () => ({ data: ++reads === 1 ? [] : [{ bus_id: "bus-id-4", job: "driver", staff_id: "suresh", valid_from: "2026-12-22", valid_to: null }] }),
      // Diya's place, given on her own page after the sheet was read.
      "bus_places.select": paged([{ id: "p", student_id: "diya", stop_id: "elsewhere", trip: "to_school", valid_from: "2026-12-22", valid_to: null }]),
    });
    expect(await saveBusUpload("nextgen", await upload())).toEqual({
      ok: true,
      counts: { buses: 1, crew: 1, routes: 1, stops: 2, children: 1 },
      already: 0,
      noBus: 0,
      left: [
        { where: "Buses, row 2", words: why.namedMeanwhile("driver") },
        { where: "Children, row 3", words: why.placedMeanwhile },
      ],
    });
    expect(asked(supabase, "set_bus_crew")).toMatchObject([{ p_job: "marshal", p_staff: "kavita" }]);
    expect((asked(supabase, "place_children_on_buses")[0] as { p_places: { student: string }[] }).p_places.map((p) => p.student)).toEqual(["aarav"]);
  });

  it("a sheet with nothing new on it saves nothing and says so", async () => {
    const supabase = setup();
    const sheets = { Children: [SHEET.Children![0]!, [1042, "Aarav Sharma", "6-B", null, null, null]] };
    expect(await checkBusUpload("nextgen", await upload(sheets))).toMatchObject({ ok: true, counts: { children: 0 }, noBus: 1, left: [] });
    expect(await saveBusUpload("nextgen", await upload(sheets))).toEqual({ ok: false, error: UPLOAD_WORDS.nothingNew });
    nothingSaved(supabase);
  });

  it("a very large school's children are placed 500 lines at a time, so no one step runs out of time, and what a colleague set before each part stays", async () => {
    const many = Array.from({ length: 95 }, (_, bus) => bus);
    const children = Array.from({ length: 600 }, (_, n) => n);
    // While the first 500 are placed, a colleague gives Child 599 a stop on the child's own page.
    const elsewhere = { id: "p", student_id: "child-599", stop_id: "elsewhere", trip: "to_school", valid_from: "2026-12-22", valid_to: null };
    const supabase: MockSupabase = setup({
      "bus_places.select": (chain) => paged(asked(supabase, "place_children_on_buses").length ? [elsewhere] : [])(chain),
      "enrollments.select": paged(children.map((n) => inSection(`child-${n}`, `Child ${n}`, `A${n}`, "A", "1"))),
      "buses.insert": { data: many.map((n) => ({ id: `bus-id-${n}`, name: `Bus ${n}` })) },
      "rpc.add_bus_route": { data: "route-id" },
    });
    const got = await saveBusUpload(
      "nextgen",
      await upload({
        Buses: [SHEET.Buses![0]!, ...many.map((n) => [`Bus ${n}`, null, 100, null, null])],
        Stops: [SHEET.Stops![0]!, ...many.slice(0, 7).map((n) => [`Route ${n}`, `Bus ${n}`, "Market", "7:05 am", "2:35 pm"])],
        Children: [SHEET.Children![0]!, ...children.map((n) => [`A${n}`, null, null, `Route ${n % 7}`, "Market", "Market"])],
      }),
    );
    expect(got).toMatchObject({ ok: true, counts: { children: 599 }, left: [{ where: "Children, row 601", words: why.placedMeanwhile }] });
    expect(asked(supabase, "place_children_on_buses").map((a) => (a as { p_places: unknown[] }).p_places.length)).toEqual([500, 99]);
  });
});

describe("who may upload, and what file", () => {
  it("a colleague who does not keep transport is refused, and nothing of the school is read or saved", async () => {
    const supabase = setup({ "rpc.schools_i_keep_transport": { data: [] } });
    const refused = { ok: false, error: TRANSPORT_WORDS.notYours };
    expect(await checkBusUpload("nextgen", await upload())).toEqual(refused);
    expect(await saveBusUpload("nextgen", await upload())).toEqual(refused);
    expect(await busTemplate("nextgen")).toEqual(refused);
    nothingSaved(supabase);
    for (const table of ["enrollments", "staff", "buses"]) expect(supabase.callsFor(table), table).toEqual([]);
  });

  it("someone signed out is asked to sign in, and a read that fails asks for another try", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await saveBusUpload("nextgen", await upload())).toEqual({ ok: false, error: TRANSPORT_WORDS.signIn });
    for (const broken of ["rpc.schools_i_keep_transport", "enrollments.select", "bus_places.select", "bus_stops.select"]) {
      const supabase = setup({ "bus_stops.select": paged([{ id: "s", name: "Market", route_id: "r" }]), "bus_routes.select": { data: [{ id: "r", name: "Rohini" }] }, [broken]: { error: { message: "down" } } });
      expect(await saveBusUpload("nextgen", await upload()), broken).toEqual({ ok: false, error: TRANSPORT_WORDS.couldntSave });
      nothingSaved(supabase);
    }
  });

  it("no file, another kind of file, one too large, one that is no workbook, and one without the three sheets are each said in words", async () => {
    setup();
    const one = (file: File) => {
      const form = new FormData();
      form.set("file", file);
      return form;
    };
    const error = async (form: FormData) => {
      const got = await checkBusUpload("nextgen", form);
      return got.ok ? null : got.error;
    };
    expect(await error(new FormData())).toBe(errors.noFile);
    expect(await error(one(new File(["Bus,Seats"], "buses.csv")))).toBe(errors.notASheet);
    expect(await error(one(new File([new Uint8Array(2 * 1024 * 1024 + 1)], "buses.xlsx")))).toBe(errors.tooBig);
    expect(await error(one(new File(["not a workbook"], "buses.xlsx")))).toBe(errors.unreadable);
    expect(await error(await upload({ "Sheet 1": SHEET.Buses! }))).toBe(errors.noSheets);
    expect(await error(await upload({ Buses: [["Name", "Colour"], ["Bus 4", "Yellow"]] }))).toBe(errors.noHeadings("Buses", ["Bus", "Seats"]));
  });
});

describe("the template", () => {
  it("has every child's name written already, lists the staff, and is read back as it is", async () => {
    const supabase = setup();
    const got = await busTemplate("nextgen");
    if (!got.ok) throw new Error(got.error);
    expect(got.name).toBe("School buses.xlsx");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(got.base64, "base64") as unknown as ArrayBuffer);
    expect(book.worksheets.map((w) => w.name)).toEqual(["Buses", "Stops", "Children", "Staff"]);
    const words = (sheet: string, row: number) => (book.getWorksheet(sheet)!.getRow(row).values as unknown[]).slice(1);
    expect(words("Buses", 1)).toEqual(["Bus", "Number plate", "Seats", "Driver", "Marshal"]);
    expect(words("Stops", 1)).toEqual(["Route", "Bus", "Stop", "Pick-up", "Drop"]);
    expect(words("Children", 1)).toEqual(["Admission number", "Child", "Section", "Route", "Pick-up stop", "Drop stop"]);
    // Section by Section.
    expect([words("Children", 2), words("Children", 3)]).toEqual([["1050", "Diya Nair", "1-A"], ["1042", "Aarav Sharma", "6-B"]]);
    expect([words("Staff", 1), words("Staff", 2), words("Staff", 3)]).toEqual([["Staff"], ["Kavita Devi (kavita@school.test)"], ["Ramesh Kumar"]]);

    // Filled in as the page says, it goes in whole: her name with her email, as the Staff sheet writes it.
    book.getWorksheet("Buses")!.addRow(["Bus 4", "DL 1P C 4321", "40", "Ramesh Kumar", "Kavita Devi (kavita@school.test)"]);
    book.getWorksheet("Stops")!.addRow(["Rohini Sector 21", "Bus 4", "Sector 21 market", "7:05 am", "2:35 pm"]);
    for (const [cell, value] of [["D2", "Rohini Sector 21"], ["E2", "Sector 21 market"]] as const) book.getWorksheet("Children")!.getCell(cell).value = value;
    expect(await checkBusUpload("nextgen", await formOf(book))).toEqual({
      ok: true,
      counts: { buses: 1, crew: 2, routes: 1, stops: 1, children: 1 },
      already: 0,
      noBus: 1,
      left: [],
    });
    nothingSaved(supabase);
  });
});
