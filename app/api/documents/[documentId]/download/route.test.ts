import { beforeEach, describe, expect, it, vi } from "vitest";
import { unzipSync, strFromU8 } from "fflate";

/**
 * Downloading a Workspace document or sheet, with the session, the reads and the PDF
 * printer mocked: what is checked first, who the database lets through, and
 * the file that comes back. The printing itself is proven in
 * lib/documents/print/pdf.test.ts, and who may open a document in the
 * tenant-isolation suite.
 */

const { mockResolveApiSession, mockReadDocument, mockReadLook, mockPrintPdf, mockReadPictures } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockReadDocument: vi.fn(),
  mockReadLook: vi.fn(),
  mockPrintPdf: vi.fn(),
  mockReadPictures: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/documents/reads", () => ({ readDocument: mockReadDocument }));
vi.mock("@/lib/documents/look-read", () => ({ readDocumentLook: mockReadLook }));
vi.mock("@/lib/documents/print/pdf", () => ({ printPdf: mockPrintPdf }));
vi.mock("@/lib/slides/pictures-read", () => ({ readDeckPictures: mockReadPictures }));
// The server's key, used only to read the school's look for a leaver's own file in their last days.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ tag: "server" }) }));

import { GET } from "./route";
import { DOCUMENT_DOWNLOADS, DOWNLOAD_KINDS } from "@/lib/documents/print/downloads";
import { ptmDeck } from "@/lib/slides/fixtures";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const DOC = "aaaaaaaa-0000-4000-8000-0000000000d1";
const BODY = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "PTM on 14 November" }] }] };
const LETTERHEAD = { preset: "centred", name: "Dev Public School", lines: ["Sector 4, Rohini, Delhi"], logo: null, boardLogo: null };
const WITH_LETTERHEAD = { type: "doc", content: [{ type: "letterhead" }, ...BODY.content] };
const SHEET = {
  type: "sheet",
  version: 1,
  tabs: [
    {
      id: "marks",
      name: "Marks",
      rows: 20,
      cols: 10,
      cells: { A1: { v: "Name" }, B1: { v: "Marks" }, A2: { v: "Aarav" }, B2: { v: 82 }, A3: { v: "Diya" }, B3: { v: 91 } },
      charts: [{ id: "c1", type: "column", range: "A1:B3", row: 0, col: 3, dx: 0, dy: 0, w: 480, h: 300 }],
    },
    { id: "grades", name: "Grades", rows: 20, cols: 10, cells: { A1: { v: "Grade" }, B1: { v: "Children" }, A2: { v: "A1" }, B2: { f: '=COUNTIF(Marks!B2:B3,">=85")+1' } } },
  ],
};

function signedIn(userId = `t-${Math.random()}`) {
  mockResolveApiSession.mockResolvedValue({ supabase: { tag: "rls" }, user: { id: userId }, via: "cookie" });
}

function view(over: Record<string, unknown> = {}) {
  return { id: DOC, schoolId: SCHOOL, title: "PTM letter: Term 2", kind: "document", deletedAt: null, body: BODY, ...over };
}

const call = (query: string, id = DOC) => GET(new Request(`http://localhost/api/documents/${id}/download?${query}`), { params: Promise.resolve({ documentId: id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockReadLook.mockResolvedValue({ font: "tinos", letterhead: LETTERHEAD });
  mockPrintPdf.mockResolvedValue(new TextEncoder().encode("%PDF-1.4 made up"));
  mockReadPictures.mockResolvedValue(new Map());
});

describe("GET /api/documents/[documentId]/download", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call(`school=${SCHOOL}&as=pdf`)).status).toBe(401);
  });

  it("refuses an address it cannot read before reading anything", async () => {
    signedIn();
    for (const [q, id] of [
      [`school=${SCHOOL}&as=pdf`, "nope"],
      [`school=nope&as=pdf`, DOC],
      [`school=${SCHOOL}&as=exe`, DOC],
      [`school=${SCHOOL}`, DOC],
    ] as const) {
      expect((await call(q, id)).status, `${q} ${id}`).toBe(400);
    }
    expect(mockReadDocument).not.toHaveBeenCalled();
  });

  it("reads the document through the caller's own client, and prints the PDF under the document's name, never cached", async () => {
    const userId = "u-print";
    signedIn(userId);
    mockReadDocument.mockResolvedValue(view());
    const res = await call(`school=${SCHOOL}&as=pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="PTM letter Term 2.pdf"; filename*=UTF-8''PTM%20letter%20Term%202.pdf`);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new TextDecoder().decode(await res.arrayBuffer())).toBe("%PDF-1.4 made up");
    expect(mockReadDocument).toHaveBeenCalledWith({ tag: "rls" }, { schoolId: SCHOOL, documentId: DOC, userId });
    expect(mockReadLook).toHaveBeenCalledWith({ tag: "rls" }, SCHOOL);
    const page = mockPrintPdf.mock.calls[0]![0] as string;
    expect(page).toContain("<title>PTM letter: Term 2</title>");
    expect(page).toContain("PTM on 14 November");
  });

  it("makes a file of every kind the Download menu offers on a document", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(view());
    for (const kind of DOCUMENT_DOWNLOADS) {
      const res = await call(`school=${SCHOOL}&as=${kind}`);
      expect(res.status, kind).toBe(200);
      expect(res.headers.get("Content-Type"), kind).toBe(DOWNLOAD_KINDS[kind].type);
    }
  });

  it("makes the Word file from the saved version", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(view());
    const word = await call(`school=${SCHOOL}&as=docx`);
    expect(word.headers.get("Content-Type")).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(strFromU8(unzipSync(new Uint8Array(await word.arrayBuffer()))["word/document.xml"]!)).toContain("PTM on 14 November");
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("gives nothing when, on 10 December, Mrs Sharma asks the download address for a plain-text copy of her letter", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(view({ title: "PTM letter", body: BODY }));
    const asked = await call(`school=${SCHOOL}&as=txt`);
    expect(asked.status).toBe(400);
    expect(asked.headers.get("Content-Type")).toContain("application/json");
    expect(asked.headers.get("Content-Disposition")).toBeNull();
    expect(await asked.json()).toEqual({ ok: false, error: "Rahat does not make that kind of file. Reload the page, then choose from the Download menu." });
    // Refused before anything is read, so no text of her letter is made.
    expect(mockReadDocument).not.toHaveBeenCalled();
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("draws the school's letterhead where the document places it, in the PDF and the Word file", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(view({ body: WITH_LETTERHEAD }));
    await call(`school=${SCHOOL}&as=pdf`);
    const page = mockPrintPdf.mock.calls[0]![0] as string;
    expect(page).toContain('<div class="rahat-lh-name">Dev Public School</div>');
    expect(page).toContain(".rahat-lh-name { font-size: 18pt;");

    const word = await call(`school=${SCHOOL}&as=docx`);
    const xml = strFromU8(unzipSync(new Uint8Array(await word.arrayBuffer()))["word/document.xml"]!);
    expect(xml.indexOf("Dev Public School")).toBeGreaterThan(-1);
    expect(xml.indexOf("Dev Public School")).toBeLessThan(xml.indexOf("PTM on 14 November"));
  });

  it("answers 404 for a document the person may not open, and sends an upload, a sheet, a presentation or a deleted one back in words", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(null);
    const gone = await call(`school=${SCHOOL}&as=pdf`);
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual({ ok: false, error: "This document is not there any more, or you cannot open it." });

    mockReadDocument.mockResolvedValue(view({ kind: "upload", body: null }));
    expect((await call(`school=${SCHOOL}&as=pdf`)).status).toBe(409);
    mockReadDocument.mockResolvedValue(view({ kind: "sheet", body: { type: "sheet", version: 1, tabs: [] } }));
    const sheet = await call(`school=${SCHOOL}&as=docx`);
    expect(sheet.status).toBe(409);
    expect((await sheet.json()).error).toBe("A sheet downloads as an Excel or CSV file.");
    mockReadDocument.mockResolvedValue(view({ kind: "slides", body: { type: "slides", version: 1, theme: "school", slides: [] } }));
    const deck = await call(`school=${SCHOOL}&as=docx`);
    expect(deck.status).toBe(409);
    expect((await deck.json()).error).toBe("A presentation downloads as a PowerPoint file or a PDF.");
    mockReadDocument.mockResolvedValue(view());
    for (const as of ["xlsx", "pptx"]) {
      const doc = await call(`school=${SCHOOL}&as=${as}`);
      expect(doc.status).toBe(409);
      expect((await doc.json()).error).toBe("A document downloads as a PDF or Word file.");
    }
    mockReadDocument.mockResolvedValue(view({ kind: "sheet", body: SHEET }));
    expect((await (await call(`school=${SCHOOL}&as=pptx`)).json()).error).toBe("A sheet downloads as an Excel or CSV file.");
    mockReadDocument.mockResolvedValue(view({ deletedAt: "2026-11-01T10:00:00Z" }));
    const deleted = await call(`school=${SCHOOL}&as=docx`);
    expect(deleted.status).toBe(409);
    expect((await deleted.json()).error).toBe("This document is in the Deleted list. Put it back to download it.");
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("makes a sheet's Excel file of every tab, and a CSV of the tab asked for, named after it", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(view({ kind: "sheet", title: "Unit Test 2: 4-A", body: SHEET }));
    const excel = await call(`school=${SCHOOL}&as=xlsx`);
    expect(excel.status).toBe(200);
    expect(excel.headers.get("Content-Type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(excel.headers.get("Content-Disposition")).toContain('filename="Unit Test 2 4-A.xlsx"');
    const parts = unzipSync(new Uint8Array(await excel.arrayBuffer()));
    expect(strFromU8(parts["xl/workbook.xml"]!)).toContain('name="Grades"');
    expect(parts["xl/charts/chart1.xml"]).toBeDefined();

    const csv = await call(`school=${SCHOOL}&as=csv&tab=grades`);
    expect(csv.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(csv.headers.get("Content-Disposition")).toContain('filename="Unit Test 2 4-A - Grades.csv"');
    expect(await csv.text()).toBe("Grade,Children\r\nA1,2\r\n");
    // A tab no longer in the sheet gives its first.
    const first = await call(`school=${SCHOOL}&as=csv&tab=gone`);
    expect(first.headers.get("Content-Disposition")).toContain('filename="Unit Test 2 4-A - Marks.csv"');
    expect(await first.text()).toBe("Name,Marks\r\nAarav,82\r\nDiya,91\r\n");
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("makes a presentation's PowerPoint file in its theme and the school's font, named after it, never cached", async () => {
    signedIn();
    mockReadLook.mockResolvedValue({ font: "carlito", letterhead: LETTERHEAD, headingColour: "#7A1F3D" });
    mockReadDocument.mockResolvedValue(view({ kind: "slides", title: "PTM: 4-A", body: ptmDeck() }));
    const res = await call(`school=${SCHOOL}&as=pptx`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/vnd.openxmlformats-officedocument.presentationml.presentation");
    expect(res.headers.get("Content-Disposition")).toContain('filename="PTM 4-A.pptx"');
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const parts = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const cover = strFromU8(parts["ppt/slides/slide1.xml"]!);
    expect(cover).toContain("Parent-teacher meeting: Class 4-A");
    expect(cover).toContain('<a:srgbClr val="7A1F3D"/>');
    expect(cover).toContain('<a:latin typeface="Calibri"/>');
    expect(mockPrintPdf).not.toHaveBeenCalled();

    // A saved presentation that no longer passes its check is never made into a file.
    mockReadDocument.mockResolvedValue(view({ kind: "slides", body: { type: "slides", version: 1, theme: "school", slides: [] } }));
    expect((await call(`school=${SCHOOL}&as=pptx`)).status).toBe(502);
  });

  it("prints a presentation's shown slides to a PDF, with the pictures the person may see read through their own client", async () => {
    signedIn();
    mockReadLook.mockResolvedValue({ font: "carlito", letterhead: LETTERHEAD, headingColour: null });
    const FILE = "aaaaaaaa-0000-4000-8000-0000000000f1";
    const body = ptmDeck();
    body.slides[5]!.boxes[1] = { id: "p", kind: "picture", x: 5, y: 22, w: 43.5, h: 67, file: FILE, iw: 4, ih: 3 };
    mockReadDocument.mockResolvedValue(view({ kind: "slides", title: "PTM: 4-A", body }));
    const res = await call(`school=${SCHOOL}&as=pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain('filename="PTM 4-A.pdf"');
    expect(mockReadPictures).toHaveBeenCalledWith({ tag: "rls" }, SCHOOL, [FILE]);
    const page = mockPrintPdf.mock.calls[0]![0] as string;
    expect(page).toContain("@page { size: 960pt 540pt; margin: 0; }");
    // Eight of the nine slides: the hidden one is left out.
    expect([...page.matchAll(/<section class="slide"/g)]).toHaveLength(8);
    expect(page).not.toContain("Children on each bus");

    // A presentation whose every slide is hidden has nothing to print, and says so.
    mockReadDocument.mockResolvedValue(view({ kind: "slides", body: { ...ptmDeck(), slides: ptmDeck().slides.map((s) => ({ ...s, hidden: true as const })) } }));
    const none = await call(`school=${SCHOOL}&as=pdf`);
    expect(none.status).toBe(409);
    expect((await none.json()).error).toBe("Every slide in this presentation is hidden. Show a slide to download it as a PDF.");

    // A picture that cannot be fetched is an error, never a file quietly made without it.
    mockReadDocument.mockResolvedValue(view({ kind: "slides", body }));
    mockReadPictures.mockRejectedValueOnce(new Error("storage down"));
    expect((await call(`school=${SCHOOL}&as=pptx`)).status).toBe(502);
  });

  it("says so in words when the read or the printing fails", async () => {
    signedIn();
    mockReadDocument.mockRejectedValue(new Error("down"));
    expect((await call(`school=${SCHOOL}&as=pdf`)).status).toBe(502);
    // A logo that cannot be fetched fails the download, rather than printing the letterhead without it.
    mockReadDocument.mockResolvedValue(view());
    mockReadLook.mockRejectedValueOnce(new Error("the logo could not be fetched"));
    expect((await call(`school=${SCHOOL}&as=pdf`)).status).toBe(502);
    mockReadDocument.mockResolvedValue(view());
    mockPrintPdf.mockRejectedValue(new Error("Chromium did not start"));
    const failed = await call(`school=${SCHOOL}&as=pdf`);
    expect(failed.status).toBe(502);
    expect((await failed.json()).error).toBe("Rahat could not make the file just now. Try again in a moment.");
  });

  it("keeps one person to thirty downloads a minute", async () => {
    signedIn("u-many");
    mockReadDocument.mockResolvedValue(view());
    for (let i = 0; i < 30; i++) expect((await call(`school=${SCHOOL}&as=pdf`)).status).toBe(200);
    const tooMany = await call(`school=${SCHOOL}&as=pdf`);
    expect(tooMany.status).toBe(429);
    expect(tooMany.headers.get("Retry-After")).toMatch(/^\d+$/);
  });

  it("prints Mr Khan's lesson plans on Greenfield School's letterhead on 17 November, the day after his last day, though the school's look is closed to him then", async () => {
    const leaving = { data: [{ school_id: SCHOOL, staff_id: "s1", last_day: "2026-11-16", until_on: "2026-11-18" }], error: null };
    mockResolveApiSession.mockResolvedValue({ supabase: { tag: "rls", rpc: async () => leaving }, user: { id: `t-${Math.random()}` }, via: "cookie" });
    mockReadDocument.mockResolvedValue(view({ access: "view", title: "7-A lesson plans", body: WITH_LETTERHEAD }));
    const GREENFIELD = { preset: "centred", name: "Greenfield School", lines: [], logo: null, boardLogo: null };
    mockReadLook
      .mockResolvedValueOnce({ font: "tinos", letterhead: { ...GREENFIELD, name: "Your school" }, schoolName: "" })
      .mockResolvedValueOnce({ font: "tinos", letterhead: GREENFIELD, schoolName: "Greenfield School" });
    const res = await call(`school=${SCHOOL}&as=pdf`);
    expect(res.status).toBe(200);
    expect(mockReadLook).toHaveBeenLastCalledWith({ tag: "server" }, SCHOOL);
    expect(mockPrintPdf.mock.calls[0]![0] as string).toContain("Greenfield School");
  });

  it("never reads the school's look with the server's key for a colleague a file is shared with", async () => {
    mockResolveApiSession.mockResolvedValue({ supabase: { tag: "rls", rpc: async () => ({ data: [], error: null }) }, user: { id: `t-${Math.random()}` }, via: "cookie" });
    mockReadDocument.mockResolvedValue(view({ access: "view" }));
    mockReadLook.mockResolvedValueOnce({ font: "tinos", letterhead: LETTERHEAD, schoolName: "" });
    const res = await call(`school=${SCHOOL}&as=pdf`);
    expect(res.status).toBe(200);
    expect(mockReadLook).toHaveBeenCalledTimes(1);
  });
});
