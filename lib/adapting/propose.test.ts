import ExcelJS from "exceljs";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The entry point that runs one of Rahat's five readers on a file from an
 * onboarding case (propose.ts), with Anthropic's client mocked so no paid call
 * runs: each reader's file checks, what the model is told for a planner, the
 * reading made a proposal, the logos cut from a letterhead beside it, a sheet
 * read from Excel and from CSV, and every failure a reason, never an
 * exception.
 */

const { mockCreate, MockAPIError } = vi.hoisted(() => {
  class MockAPIError extends Error {}
  return { mockCreate: vi.fn(), MockAPIError };
});
vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    static APIError = MockAPIError;
    messages = { create: mockCreate };
  }
  return { default: Anthropic, AnthropicError: MockAPIError };
});

import { DEFAULT_MODEL, EXAMPLE_CARD_MODEL, EXAMPLE_DOCUMENT_MODEL, LETTERHEAD_MODEL } from "@/lib/ai-models";
import { bodyFromHtml } from "@/lib/documents/editor/import-html";
import { WORD_TYPE } from "@/lib/documents/example";
import { letterheadPicture } from "@/lib/documents/letterhead-reader";
import { documentWord } from "@/lib/documents/print/word";
import { proposeSetUp, readList, type CaseFile, type ProposeRequest } from "./propose";
import { LAYOUT_PROMPT } from "./student-layout-reader";

const USAGE = { input_tokens: 12000, output_tokens: 900 };
const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const PDF: CaseFile = { name: "planner.pdf", type: "application/pdf", bytes: Buffer.from("%PDF-1.4 planner") };
const csv = (name: string, text: string): CaseFile => ({ name, type: "text/csv", bytes: Buffer.from(text, "utf8") });

let photo: Buffer;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  photo = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();
});
afterEach(() => vi.unstubAllEnvs());

describe("the year planner", () => {
  const planner = (over: Partial<Extract<ProposeRequest, { reader: "planner" }>> = {}): ProposeRequest => ({ reader: "planner", files: [PDF], session: SESSION, ...over });
  const READING = {
    saturdays: "second_fourth_off",
    days: [{ kind: "exam", name: "Half-yearly examination", starts_on: "2026-09-21", ends_on: "2026-09-30", whole_school: false, classes: ["Class VI"], unsure: false, note: null }],
  };

  it("reads the pages for the session named, with the Classes given, into a calendar proposal", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(READING) }], usage: USAGE });
    const result = await proposeSetUp(planner({ classes: [{ id: "c6", name: "Class VI" }, { id: "c7", name: " Class VII " }, { id: "", name: "Class VIII" }] }));
    expect(result).toMatchObject({ ok: true, model: DEFAULT_MODEL, usage: null, pictures: [] });
    if (!result.ok || result.proposal.kind !== "calendar") throw new Error("expected a calendar proposal");
    expect(result.proposal.saturdays).toBe("second_fourth_off");
    expect(result.proposal.days).toEqual([
      { kind: "exam", name: "Half-yearly examination", startsOn: "2026-09-21", endsOn: "2026-09-30", wholeSchool: false, classes: ["c6"], flags: [], note: null, noClasses: false },
    ]);
    const asked = mockCreate.mock.calls[0]![0].messages[0].content.at(-1).text;
    expect(asked).toContain("The session: 2026-27, from 2026-04-01 to 2027-03-31.");
    expect(asked).toContain("The school's Classes, in order: Class VI, Class VII.");
  });

  it("with no Classes, asks for every day as the whole school's", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ saturdays: "all", days: [] }) }], usage: USAGE });
    await proposeSetUp(planner());
    expect(mockCreate.mock.calls[0]![0].messages[0].content.at(-1).text).toContain("(none added yet: use whole_school)");
  });

  it("takes up to three photos as the pages of one planner", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ saturdays: "all", days: [] }) }], usage: USAGE });
    const page = { name: "page.jpg", type: "image/jpeg", bytes: photo };
    const result = await proposeSetUp(planner({ files: [page, page, page] }));
    expect(result.ok).toBe(true);
    expect(mockCreate.mock.calls[0]![0].messages[0].content.filter((b: { type: string }) => b.type === "image")).toHaveLength(3);
  });

  it("refuses a session that is not one, before any call", async () => {
    for (const session of [
      { ...SESSION, name: " " },
      { ...SESSION, startsOn: "2026-02-30" },
      { ...SESSION, startsOn: "2027-04-01" },
    ]) {
      expect(await proposeSetUp(planner({ session }))).toEqual({ ok: false, reason: "session" });
    }
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("refuses pages the Calendar page would refuse, before any call", async () => {
    const page = { name: "page.jpg", type: "image/jpeg", bytes: photo };
    expect(await proposeSetUp(planner({ files: [] }))).toEqual({ ok: false, reason: "empty" });
    expect(await proposeSetUp(planner({ files: [page, page, page, page] }))).toEqual({ ok: false, reason: "pages" });
    expect(await proposeSetUp(planner({ files: [PDF, page] }))).toEqual({ ok: false, reason: "pages" });
    expect(await proposeSetUp(planner({ files: [{ ...page, type: "image/webp" }] }))).toEqual({ ok: false, reason: "type" });
    expect(await proposeSetUp(planner({ files: [{ ...page, bytes: Buffer.alloc(11 * 1024 * 1024, 0xff) }] }))).toEqual({ ok: false, reason: "size" });
    expect(await proposeSetUp(planner({ files: [{ ...page, bytes: Buffer.from("not a picture") }] }))).toEqual({ ok: false, reason: "unreadable" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("passes a failed reading on as its reason", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await proposeSetUp(planner())).toEqual({ ok: false, reason: "no_key" });
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    mockCreate.mockResolvedValueOnce({ stop_reason: "refusal", content: [], usage: USAGE });
    expect(await proposeSetUp(planner())).toEqual({ ok: false, reason: "refused" });
    mockCreate.mockRejectedValueOnce(new MockAPIError("overloaded"));
    expect(await proposeSetUp(planner())).toEqual({ ok: false, reason: "failed" });
  });
});

describe("the report card and the school's other documents", () => {
  const run = (text: string, record = "none") => ({ text, record, bold: false });
  const block = (kind: string, runs: ReturnType<typeof run>[] = []) => ({ kind, align: "left", runs, rows: [], column_widths: [] });
  const PAGE = {
    blocks: [block("letterhead"), block("heading1", [run("Report Card")]), block("paragraph", [run("Name of the student: "), run("", "child.name")])],
    unplaced: [],
  };
  const CARD: CaseFile = { name: "card.pdf", type: "application/pdf", bytes: Buffer.from("%PDF-1.4 card") };

  it("rebuilds a report card as a checked layout, with the model and its tokens", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ is_card: true, ...PAGE }) }], usage: USAGE });
    const result = await proposeSetUp({ reader: "report_card", file: CARD });
    expect(result).toMatchObject({ ok: true, model: EXAMPLE_CARD_MODEL, usage: { inputTokens: 12000, outputTokens: 900 }, pictures: [] });
    if (!result.ok || result.proposal.kind !== "report_card") throw new Error("expected a report card proposal");
    expect(result.proposal.placed).toBe(1);
    expect(result.proposal.body).toMatchObject({ type: "doc" });
    expect(mockCreate.mock.calls[0]![0].messages[0].content[0]).toMatchObject({ type: "document" });
  });

  it("rebuilds another document of the kind said, and sends a picture as a picture", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ is_document: true, ...PAGE }) }], usage: USAGE });
    const result = await proposeSetUp({ reader: "document", kind: "certificate", file: { name: "bonafide.jpg", type: "image/jpeg", bytes: photo } });
    expect(result).toMatchObject({ ok: true, model: EXAMPLE_DOCUMENT_MODEL, proposal: { kind: "document", documentKind: "certificate", placed: 1 } });
    expect(mockCreate.mock.calls[0]![0].system).toContain("a certificate the school issues for one child");
    expect(mockCreate.mock.calls[0]![0].messages[0].content[0]).toMatchObject({ type: "image" });
  });

  it("sends a Word file as its words and tables", async () => {
    const made = bodyFromHtml("<h1>Bonafide Certificate</h1><p>This is to certify that the student is studying in this school.</p>");
    if (!made.ok) throw new Error("the page could not be made");
    const word = await documentWord({ title: "Bonafide", body: made.body, font: "tinos" });
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ is_document: true, ...PAGE }) }], usage: USAGE });
    const result = await proposeSetUp({ reader: "document", kind: "certificate", file: { name: "bonafide.docx", type: WORD_TYPE, bytes: word } });
    expect(result.ok).toBe(true);
    const sent = mockCreate.mock.calls[0]![0].messages[0].content[0];
    expect(sent.type).toBe("text");
    expect(sent.text).toContain("<document>");
    expect(sent.text).toContain("Bonafide Certificate");
  });

  it("says when the model found the file is not a card or a school's document, with what the call used", async () => {
    mockCreate.mockResolvedValueOnce({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ is_card: false, blocks: [], unplaced: [] }) }], usage: USAGE });
    expect(await proposeSetUp({ reader: "report_card", file: CARD })).toEqual({
      ok: false,
      reason: "not_this_kind",
      model: EXAMPLE_CARD_MODEL,
      usage: { inputTokens: 12000, outputTokens: 900 },
    });
    mockCreate.mockResolvedValueOnce({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ is_document: false, blocks: [], unplaced: [] }) }], usage: USAGE });
    expect(await proposeSetUp({ reader: "document", kind: "letter", file: CARD })).toMatchObject({ ok: false, reason: "not_this_kind" });
  });

  it("refuses a file of another kind, too large, not what it says, or a document kind Rahat does not know, before any call", async () => {
    expect(await proposeSetUp({ reader: "report_card", file: { name: "card.txt", type: "text/plain", bytes: Buffer.from("hello") } })).toEqual({ ok: false, reason: "type" });
    expect(await proposeSetUp({ reader: "report_card", file: { ...CARD, bytes: Buffer.alloc(0) } })).toEqual({ ok: false, reason: "empty" });
    expect(await proposeSetUp({ reader: "report_card", file: { ...CARD, bytes: Buffer.alloc(11 * 1024 * 1024, 0x25) } })).toEqual({ ok: false, reason: "size" });
    expect(await proposeSetUp({ reader: "report_card", file: { ...CARD, bytes: Buffer.from("PK not a pdf") } })).toEqual({ ok: false, reason: "unreadable" });
    expect(await proposeSetUp({ reader: "document", file: { ...CARD, type: WORD_TYPE, bytes: Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2]) }, kind: "letter" })).toEqual({
      ok: false,
      reason: "unreadable",
    });
    expect(await proposeSetUp({ reader: "document", file: CARD, kind: "receipt" as never })).toEqual({ ok: false, reason: "type" });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe("the letterhead", () => {
  // White paper with a blue disc for the school's logo, 120 pixels across, at 440 to 560 by 40 to 160.
  async function paper() {
    const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><circle cx="60" cy="60" r="60" fill="#2a4d8f"/></svg>`);
    return sharp({ create: { width: 1000, height: 1300, channels: 3, background: "#ffffff" } })
      .composite([{ input: disc, left: 440, top: 40 }])
      .jpeg({ quality: 92 })
      .toBuffer();
  }
  const NO_LOGO = { found: false, left: 0, top: 0, right: 0, bottom: 0 };
  const answered = (answer: unknown) => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }], usage: USAGE });

  it("reads the letterhead's words and cuts its logo out, beside the proposal", async () => {
    const bytes = await paper();
    const picture = await letterheadPicture(bytes);
    const scale = picture.width / 1000;
    const box = { found: true, left: Math.round(420 * scale), top: Math.round(20 * scale), right: Math.round(580 * scale), bottom: Math.round(180 * scale) };
    mockCreate.mockResolvedValue(
      answered({ has_letterhead: true, name: "GREEN VALLEY PUBLIC SCHOOL", lines: ["Sector 12, Dwarka"], layout: "centred", school_logo: box, board_logo: NO_LOGO, font: "tinos" }),
    );
    const result = await proposeSetUp({ reader: "letterhead", file: { name: "letter.jpg", type: "image/jpeg", bytes } });
    expect(result).toMatchObject({
      ok: true,
      model: LETTERHEAD_MODEL,
      usage: { inputTokens: 12000, outputTokens: 900 },
      proposal: { kind: "letterhead", preset: "centred", name: "GREEN VALLEY PUBLIC SCHOOL", lines: ["Sector 12, Dwarka"], font: "tinos", logo: true, boardLogo: false },
    });
    if (!result.ok) return;
    expect(result.pictures).toHaveLength(1);
    expect(result.pictures[0]).toMatchObject({ role: "logo" });
    expect((await sharp(result.pictures[0]!.bytes).metadata()).format).toMatch(/png|jpeg/);
    // The pictures travel beside the proposal; the proposal itself is plain JSON.
    expect(JSON.parse(JSON.stringify(result.proposal))).toEqual(result.proposal);
  });

  it("gives no picture for a logo box that holds none", async () => {
    mockCreate.mockResolvedValue(answered({ has_letterhead: true, name: "GREEN VALLEY", lines: [], layout: "logo_left", school_logo: NO_LOGO, board_logo: NO_LOGO, font: "arimo" }));
    const result = await proposeSetUp({ reader: "letterhead", file: { name: "letter.jpg", type: "image/jpeg", bytes: photo } });
    expect(result).toMatchObject({ ok: true, pictures: [], proposal: { logo: false, boardLogo: false } });
  });

  it("says when the paper has no letterhead, with what the call used", async () => {
    mockCreate.mockResolvedValue(answered({ has_letterhead: false }));
    expect(await proposeSetUp({ reader: "letterhead", file: { name: "letter.jpg", type: "image/jpeg", bytes: photo } })).toEqual({
      ok: false,
      reason: "not_this_kind",
      model: LETTERHEAD_MODEL,
      usage: { inputTokens: 12000, outputTokens: 900 },
    });
  });

  it("takes a picture only: a PDF's first page is drawn by the browser first", async () => {
    expect(await proposeSetUp({ reader: "letterhead", file: { name: "letter.pdf", type: "application/pdf", bytes: Buffer.from("%PDF-1.4") } })).toEqual({ ok: false, reason: "type" });
    expect(await proposeSetUp({ reader: "letterhead", file: { name: "letter.png", type: "image/png", bytes: photo } })).toEqual({ ok: false, reason: "unreadable" });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe("the timetable sheet", () => {
  const WEEK = "Time Table 2026-27\n\nDay,Period,Section,Subject,Teacher,Room\nMonday,1,4-A,Mathematics,Sara Khan,Room 4\nMonday,2,4-A,English,Ravi Verma,\n";

  it("reads a CSV by names alone, with teachers matched to the staff list, and no model", async () => {
    const result = await proposeSetUp({ reader: "timetable", file: csv("week.csv", WEEK), staff: [{ id: "s-sara", name: "Sara Khan" }] });
    expect(result).toMatchObject({ ok: true, model: null, usage: null, pictures: [] });
    if (!result.ok || result.proposal.kind !== "timetable") throw new Error("expected a timetable proposal");
    expect(result.proposal.lessons.map((l) => [l.row, l.period, l.section, l.subject, l.teacher, l.room])).toEqual([
      [4, "1", "4-A", "Mathematics", "Sara Khan", "Room 4"],
      [5, "2", "4-A", "English", "Ravi Verma", null],
    ]);
    expect(result.proposal.teachers.map((t) => t.staffId)).toEqual(["s-sara", null]);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("reads an Excel file's first visible sheet, a merged cell's words once", async () => {
    const book = new ExcelJS.Workbook();
    book.addWorksheet("Old").state = "hidden";
    const ws = book.addWorksheet("Week");
    ws.addRow(["Time Table 2026-27"]);
    ws.mergeCells("A1:F1");
    ws.addRow([]);
    ws.addRow(["Day", "Period", "Section", "Subject", "Teacher", "Room"]);
    ws.addRow(["Tuesday", 3, "5-B", "Science", "Meena Rao", "Lab 1"]);
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const result = await proposeSetUp({ reader: "timetable", file: { name: "Week.XLSX", type: "", bytes } });
    if (!result.ok || result.proposal.kind !== "timetable") throw new Error("expected a timetable proposal");
    expect(result.proposal.lessons).toEqual([{ row: 4, day: 2, period: "3", section: "5-B", subject: "Science", teacher: "Meena Rao", room: "Lab 1" }]);
  });

  it("reads a Day merged down a day's rows as each row's day, as the timetable upload does", async () => {
    const book = new ExcelJS.Workbook();
    const ws = book.addWorksheet("Week");
    ws.addRow(["Day", "Period", "Section", "Subject", "Teacher"]);
    ws.addRow(["Monday", 1, "4-A", "Mathematics", "Sara Khan"]);
    ws.addRow(["", 2, "4-A", "English", "Ravi Verma"]);
    ws.addRow(["", 3, "4-A", "Science", "Meena Rao"]);
    ws.mergeCells("A2:A4");
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const result = await proposeSetUp({ reader: "timetable", file: { name: "week.xlsx", type: "", bytes } });
    if (!result.ok || result.proposal.kind !== "timetable") throw new Error("expected a timetable proposal");
    expect(result.proposal.lessons.map((l) => [l.row, l.day])).toEqual([
      [2, 1],
      [3, 1],
      [4, 1],
    ]);
    expect(result.proposal.problems).toEqual([]);
  });

  it("reads past a long empty gap, as the timetable upload does", async () => {
    const gap = "\n".repeat(1200);
    const result = await proposeSetUp({ reader: "timetable", file: csv("week.csv", `Day,Period,Section,Subject,Teacher\nMonday,1,4-A,Art,Sara Khan\n${gap}Saturday,1,4-A,Music,Ravi Verma\n`) });
    if (!result.ok || result.proposal.kind !== "timetable") throw new Error("expected a timetable proposal");
    expect(result.proposal.lessons.map((l) => [l.row, l.day])).toEqual([
      [2, 1],
      [1203, 6],
    ]);
  });

  it("says what is wrong with a sheet it cannot read", async () => {
    expect(await proposeSetUp({ reader: "timetable", file: csv("week.txt", WEEK) })).toEqual({ ok: false, reason: "type" });
    expect(await proposeSetUp({ reader: "timetable", file: csv("week.csv", "") })).toEqual({ ok: false, reason: "empty" });
    expect(await proposeSetUp({ reader: "timetable", file: { ...csv("week.csv", ""), bytes: Buffer.alloc(2 * 1024 * 1024 + 1, 0x41) } })).toEqual({ ok: false, reason: "size" });
    expect(await proposeSetUp({ reader: "timetable", file: { name: "week.xlsx", type: "", bytes: Buffer.from("not a zip") } })).toEqual({ ok: false, reason: "unreadable" });
    expect(await proposeSetUp({ reader: "timetable", file: csv("week.csv", "Name,Phone\nSara,98\n") })).toEqual({ ok: false, reason: "no_headings" });
    expect(await proposeSetUp({ reader: "timetable", file: csv("week.csv", "Day,Period,Section,Subject,Teacher\n,,,,\n") })).toEqual({ ok: false, reason: "empty" });
    const many = Array.from({ length: 3001 }, (_, i) => `Monday,1,S${i},Art,T${i}`).join("\n");
    expect(await proposeSetUp({ reader: "timetable", file: csv("week.csv", `Day,Period,Section,Subject,Teacher\n${many}\n`) })).toEqual({ ok: false, reason: "too_many" });
  });
});

describe("the salary sheet", () => {
  const MONTH = "Salary register for November 2026\nS.No.,Employee Name,Basic Pay,HRA,PF,Net Pay\n1,Sunita Sharma,\"42,000\",\"8,400\",\"5,040\",\"45,360\"\n";

  it("gives the layout and the pay lines' names, and no one's name or amount", async () => {
    const result = await proposeSetUp({ reader: "salary_sheet", file: csv("november.csv", MONTH) });
    expect(result).toMatchObject({ ok: true, model: null, usage: null, proposal: { kind: "salary_sheet", earnings: ["Basic Pay", "HRA"], deductions: ["PF"], layout: { sheet: "CSV", header_row: 2 } } });
    const json = JSON.stringify(result);
    for (const words of ["Sunita", "42,000", "42000", "8,400", "45,360"]) expect(json).not.toContain(words);
  });

  it("gives a merged heading's words to its first column only, as the salary upload does", async () => {
    const book = new ExcelJS.Workbook();
    const ws = book.addWorksheet("Nov");
    ws.addRow(["Employee Name", "Allowances", "", "Net Pay"]);
    ws.mergeCells("B1:C1");
    ws.addRow(["Sunita Sharma", 42000, 8400, 50400]);
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const result = await proposeSetUp({ reader: "salary_sheet", file: { name: "nov.xlsx", type: "", bytes } });
    if (!result.ok || result.proposal.kind !== "salary_sheet") throw new Error("expected a salary proposal");
    expect(result.proposal.columns.map((c) => [c.index, c.heading])).toEqual([
      [0, "Employee Name"],
      [1, "Allowances"],
      [3, "Net Pay"],
    ]);
    expect(result.proposal.unknown).toEqual([]);
  });

  it("keeps no sheet's own name, which may be a person's", async () => {
    const book = new ExcelJS.Workbook();
    const ws = book.addWorksheet("Sunita Sharma");
    ws.addRow(["Employee Name", "Basic Pay", "Net Pay"]);
    ws.addRow(["Sunita Sharma", 42000, 42000]);
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const result = await proposeSetUp({ reader: "salary_sheet", file: { name: "payslips.xlsx", type: "", bytes } });
    expect(result).toMatchObject({ ok: true, proposal: { layout: { sheet: "Excel", header_row: 1 } } });
    expect(JSON.stringify(result)).not.toContain("Sunita");
  });

  it("takes the Rahat team's choice of what each column holds, and says when there are no headings", async () => {
    const chosen = await proposeSetUp({ reader: "salary_sheet", file: csv("november.csv", MONTH), roles: ["name", "earning", "skip", "deduction", "net"] });
    expect(chosen).toMatchObject({ ok: true, proposal: { earnings: ["Basic Pay"], deductions: ["PF"] } });
    expect(await proposeSetUp({ reader: "salary_sheet", file: csv("november.csv", "Month,November\n") })).toEqual({ ok: false, reason: "no_headings" });
  });
});

describe("a student list's layout, read by a model where the code leaves something unread", () => {
  const NONE = { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null };
  const PREP = csv("Class lists.csv", ["Name,Class,Section,Date of Admission,Father's Mobile", "Rose Thomas,Prep-II,A,06/04/2026,98100 00001", "Kabir Jain,VIII,A,06/04/2026,98100 00002"].join("\n"));
  const LAYOUT = {
    headings_row: null,
    columns: [],
    classes: [{ words: "Prep-II", kind: "named", level: -1, short_name: null, class_words: null, section: null }],
    under: null,
    unsure: [{ about: "Prep-II", why: "Prep-II could also be the school's UKG." }],
  };
  const list = (over: Partial<Extract<ProposeRequest, { reader: "student_list" }>> = {}): Extract<ProposeRequest, { reader: "student_list" }> => ({ reader: "student_list", file: PREP, session: SESSION, answers: NONE, layout: true, ...over });

  it("asks the model for the Class words alone, keeps its checked answer in the reading's answers, and makes the same records again without it", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(LAYOUT) }], usage: USAGE });
    const result = await proposeSetUp(list());
    expect(result).toMatchObject({ ok: true, model: DEFAULT_MODEL, usage: { inputTokens: 12000, outputTokens: 900 } });
    if (!result.ok || result.proposal.kind !== "student_list") throw new Error("expected a student list");
    expect(result.proposal.counts.children).toBe(2);
    expect(result.proposal.answers.classes).toEqual([{ key: "prep ii", words: "Prep-II", choice: { kind: "named", level: -1 } }]);
    expect(result.proposal.layout).toEqual({ read: true, proposed: [{ what: "class", key: "prep ii", words: "Prep-II" }], unsure: LAYOUT.unsure, dropped: [] });
    const call = mockCreate.mock.calls[0]![0];
    expect(call).toMatchObject({ model: DEFAULT_MODEL, system: LAYOUT_PROMPT, output_config: { effort: "medium" } });
    const sent = call.messages[0].content as string;
    expect(sent).toContain('Row 2: A "Rose Thomas" | B "Prep-II" | C "A" | D "06/04/2026" | E "98XXXXXXXX"');
    expect(sent).not.toContain("98100");
    expect(sent).toContain("Answer: classes.");
    // The download reads the file again with the answers kept, and no model: the same records, so the fingerprint matches.
    const again = await readList({ reader: "student_list", file: PREP, session: SESSION, answers: result.proposal.answers });
    if (!again.ok || again.proposal.kind !== "student_list") throw new Error("expected a student list");
    expect(again.proposal.fingerprint).toBe(result.proposal.fingerprint);
    expect(again.model).toBeNull();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("asks no model when the reading is not the Rahat team's, or nothing is left", async () => {
    const plain = await proposeSetUp(list({ layout: undefined }));
    expect(plain).toMatchObject({ ok: true, model: null, usage: null });
    const answered = await proposeSetUp(list({ answers: { ...NONE, classes: [{ key: "prep ii", words: "Prep-II", choice: { kind: "named", level: -1 } }] } }));
    expect(answered).toMatchObject({ ok: true, model: null, usage: null });
    if (!answered.ok || answered.proposal.kind !== "student_list") throw new Error("expected a student list");
    expect(answered.proposal.layout).toBeUndefined();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("keeps the code's reading, with a note, when the model refuses, fails or has no key", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "refusal", content: [], usage: USAGE });
    const refused = await proposeSetUp(list());
    expect(refused).toMatchObject({ ok: true, model: DEFAULT_MODEL, usage: { inputTokens: 12000, outputTokens: 900 } });
    if (!refused.ok || refused.proposal.kind !== "student_list") throw new Error("expected a student list");
    expect(refused.proposal.layout).toEqual({ read: false, reason: "refused" });
    expect(refused.proposal.answers).toEqual(NONE);
    expect(refused.proposal.counts.children).toBe(1);
    mockCreate.mockRejectedValue(new MockAPIError("overloaded"));
    const failed = await proposeSetUp(list());
    expect(failed).toMatchObject({ ok: true, model: null, usage: null, proposal: { layout: { read: false, reason: "failed" } } });
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const noKey = await proposeSetUp(list());
    expect(noKey).toMatchObject({ ok: true, model: null, proposal: { layout: { read: false, reason: "no_key" } } });
  });

  it("reads the sheet's Class and Section from the name the file was uploaded under, where the case gives the file a made-up one", async () => {
    const oneSection = csv("file.csv", ["Green Valley School - Student List", "Name,Date of Admission", "Asha Rani,06/04/2026", "Ravi Kumar,06/04/2026"].join("\n"));
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ headings_row: null, columns: [], classes: [], under: "VIII-B", unsure: [] }) }], usage: USAGE });
    const result = await proposeSetUp(list({ file: oneSection, fileName: "VIII-B students.csv" }));
    if (!result.ok || result.proposal.kind !== "student_list") throw new Error("expected a student list");
    expect(result.proposal.answers.under).toBe("VIII-B");
    expect(result.proposal.counts.children).toBe(2);
    const sent = mockCreate.mock.calls[0]![0].messages[0].content as string;
    expect(sent).toContain('The file: "VIII-B students.csv".');
    expect(sent).not.toContain('"file.csv"');
    // With only the made-up name, the same answer is not in the sheet or its name, and is left out.
    const unnamed = await proposeSetUp(list({ file: oneSection }));
    if (!unnamed.ok || unnamed.proposal.kind !== "student_list") throw new Error("expected a student list");
    expect(unnamed.proposal.answers.under).toBeNull();
    expect(unnamed.proposal.layout).toMatchObject({ read: true, dropped: [{ what: "under", words: "VIII-B", why: "notInSheet" }] });
  });

  it("reads a list whose headings the code could not find, from the model's headings and columns", async () => {
    const odd = csv("list.csv", ["Learner,Form,Group,Date of Admission", "Asha Rani,8,B,06/04/2026", "Ravi Kumar,8,A,06/04/2026"].join("\n"));
    mockCreate.mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify({ headings_row: 1, columns: [{ column: "A", holds: "name" }, { column: "B", holds: "class" }, { column: "C", holds: "section" }], classes: [], under: null, unsure: [] }) }],
      usage: USAGE,
    });
    const result = await proposeSetUp(list({ file: odd }));
    if (!result.ok || result.proposal.kind !== "student_list") throw new Error("expected a student list");
    expect(result.proposal.answers).toMatchObject({ headingsRow: 1, columns: ["name", "class", "section", "admittedOn"] });
    expect(result.proposal.counts.children).toBe(2);
    // Without the model, the same list has no headings Rahat knows, and the reading's cost is still recorded.
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ headings_row: null, columns: [], classes: [], under: null, unsure: [] }) }], usage: USAGE });
    expect(await proposeSetUp(list({ file: odd }))).toEqual({ ok: false, reason: "no_headings", model: DEFAULT_MODEL, usage: { inputTokens: 12000, outputTokens: 900 } });
  });
});

describe("any request", () => {
  it("names a reader Rahat has, or comes back as a reason", async () => {
    expect(await proposeSetUp({ reader: "fees" } as never)).toEqual({ ok: false, reason: "type" });
    expect(await proposeSetUp(null as never)).toEqual({ ok: false, reason: "type" });
  });

  it("never throws, even on a request missing its file", async () => {
    expect(await proposeSetUp({ reader: "timetable" } as never)).toMatchObject({ ok: false });
    expect(await proposeSetUp({ reader: "report_card" } as never)).toMatchObject({ ok: false });
    expect(await proposeSetUp({ reader: "planner", session: SESSION } as never)).toEqual({ ok: false, reason: "empty" });
  });
});
