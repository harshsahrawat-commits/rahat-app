// Each kind of working file read for Rahat's sort (file-sort-input.ts;
// docs/leaving-plan.md, Part 11, check 12): a Rahat document, sheet or
// presentation as its words, an uploaded Word, Excel, CSV, PowerPoint or text
// file as its words, a PDF and a picture sent as they are, and an older Office
// file or a damaged one left unread, so the file is not sure.

import { Document, Packer, Paragraph, TextRun } from "docx";
import { strToU8, zipSync } from "fflate";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { sheetFromRows } from "@/lib/sheets/rahat";
import { emptyDeck } from "@/lib/slides/edit";
import { deckFromOutline, type SlideOutline } from "@/lib/slides/rahat";
import { findPassage, SORT_TEXT_MAX } from "./file-sort";
import { rahatFileInput, uploadInput } from "./file-sort-input";

const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const plan = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Hindi plan, 6-B" }] },
    { type: "paragraph", content: [{ type: "text", text: "Week 3: Vilom shabd, then the dictation on Friday." }] },
    { type: "paragraph", content: [{ type: "text", text: "Aarav's inhaler is in the class teacher's drawer; he needs it before games." }] },
  ],
};

const text = (input: Awaited<ReturnType<typeof uploadInput>>) => (input && input.kind === "text" ? input.text : null);

describe("reading each kind of working file for Rahat's sort (check 12)", () => {
  it("reads a Rahat document as its words, so a paragraph in it can be found word for word", () => {
    const input = rahatFileInput("Hindi plan, 6-B", "document", plan);
    expect(input).toMatchObject({ kind: "text", title: "Hindi plan, 6-B" });
    const words = input && input.kind === "text" ? input.text : "";
    expect(words).toContain("Week 3: Vilom shabd");
    expect(findPassage(words, "Aarav's inhaler is in the class teacher's drawer; he needs it before games.")).not.toBeNull();
  });

  it("reads a Rahat sheet row by row, each row's cells in one line, with what each cell shows", () => {
    const made = sheetFromRows([{ name: "UT2", rows: [["Name", "Marks", "Out of"], ["Aarav Mehta", "18", "20"], ["Diya Rao", "=10+9", "20"]], headings: true }]);
    if (!made.ok) throw new Error(made.why);
    const input = rahatFileInput("Unit Test 2 marks draft", "sheet", made.sheet);
    const words = input && input.kind === "text" ? input.text : "";
    expect(words).toContain('Tab "UT2"');
    expect(words).toContain("Aarav Mehta | 18 | 20");
    expect(words).toContain("Diya Rao | 19 | 20");
  });

  it("reads a Rahat presentation slide by slide, with its points, tables and speaker notes", () => {
    const outline = (o: Partial<SlideOutline>): SlideOutline => ({ layout: "title-points", title: null, subtitle: null, points: null, points2: null, table: null, chart: null, notes: null, ...o });
    let n = 0;
    const made = deckFromOutline(
      "school",
      [
        outline({ title: "6-B PTM, 12 December", points: ["- Fee reminders", "- Zoo trip forms"], notes: "Ask Mrs Rao about the bus." }),
        outline({ layout: "table", title: "Timings", table: [["Item", "Time"], ["Hindi", "10 am"]] }),
      ],
      () => `s${++n}`,
    );
    if (!made.ok) throw new Error(made.why);
    const input = rahatFileInput("6-B PTM slides", "slides", made.deck);
    const words = input && input.kind === "text" ? input.text : "";
    expect(words).toContain("Slide 1");
    expect(words).toContain("6-B PTM, 12 December");
    expect(words).toContain("Zoo trip forms");
    expect(words).toContain("Speaker notes: Ask Mrs Rao about the bus.");
    expect(words).toContain("Hindi | 10 am");
  });

  it("leaves a Rahat sheet or presentation it cannot read unread, so the file is not sure", () => {
    expect(rahatFileInput("Broken", "sheet", { type: "nothing" })).toBeNull();
    expect(rahatFileInput("Broken", "slides", 42)).toBeNull();
  });

  it("asks nothing about a file with no words: it is not sure", () => {
    expect(rahatFileInput("Untitled", "document", { type: "doc", content: [{ type: "paragraph" }] })).toBeNull();
  });

  it("reads an uploaded Word file as its words", async () => {
    const docx = new Uint8Array(
      await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun("6-A Hindi worksheets, Term 2")] }), new Paragraph("Worksheet 2: Vilom shabd.")] }] })),
    );
    const words = text(await uploadInput("6-A worksheets.docx", docx, WORD));
    expect(words).toContain("6-A Hindi worksheets, Term 2");
    expect(words).toContain("Worksheet 2: Vilom shabd.");
  });

  it("reads an uploaded text file and a CSV file as their words", async () => {
    expect(text(await uploadInput("notes.txt", strToU8("6-B PTM notes\nCall Aarav's mother."), "text/plain"))).toBe("6-B PTM notes\nCall Aarav's mother.");
    const csv = text(await uploadInput("marks.csv", strToU8("Name,Marks\nAarav Mehta,18\n"), "text/csv"));
    expect(csv).toContain("Aarav Mehta | 18");
  });

  it("sends an uploaded PDF and a photo as they are, for Claude to read", async () => {
    const pdf = Buffer.from("%PDF-1.4 a worksheet");
    expect(await uploadInput("worksheet.pdf", pdf, "application/pdf")).toEqual({ kind: "pdf", title: "worksheet.pdf", data: pdf });
    const photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#ffffff" } }).png().toBuffer();
    expect(await uploadInput("marks.png", photo, "image/png")).toEqual({ kind: "picture", title: "marks.png", data: photo });
  });

  it("leaves an older Office file, or a damaged one, unread, so the file is not sure", async () => {
    expect(await uploadInput("old.doc", strToU8("anything"), "application/msword")).toBeNull();
    expect(await uploadInput("broken.docx", strToU8("not a Word file"), WORD)).toBeNull();
  });
});

// A note for another part can sit anywhere in a file: at the bottom of a long
// sheet, at the end of a long cell, on a hidden tab, far to the right, or in
// a slide's speaker notes. The sort reads the whole file, never the
// Workspace's on-screen preview; a file too long for one read is too large,
// so it is not sure and goes as today, never sorted on its first part only.
describe("reading the whole of a leaver's working file, never only its first part (check 12)", () => {
  const ZOO = "Diya Rao: her parents asked that she not travel on the zoo trip.";
  const rahatSheet = (cells: Record<string, { v: string }>, rows = 1000, cols = 52) => ({
    type: "sheet",
    version: 1,
    tabs: [{ id: "t1", name: "Notes", rows, cols, cells }],
  });

  it("reads a long cell of a Rahat sheet to its end, with none of Rahat's own 'cut here' words", () => {
    const long = `${"Fee reminders and the PTM list. ".repeat(90)}${ZOO}`;
    const words = text(rahatFileInput("PTM notes", "sheet", rahatSheet({ C4: { v: long } })));
    expect(words).toContain(ZOO);
    expect(words).not.toContain("cut here");
  });

  it("reads a Rahat sheet too long for one read as too large, so it is not sure, never as its first rows", () => {
    const cells: Record<string, { v: string }> = {};
    for (let r = 1; r <= 300; r++) cells[`A${r}`] = { v: `${"Week plan line. ".repeat(100)}row ${r}` };
    cells.A300 = { v: ZOO };
    const words = text(rahatFileInput("Hindi 6-B tracker", "sheet", rahatSheet(cells))) ?? "";
    expect(words.includes(ZOO) || words.length > SORT_TEXT_MAX).toBe(true);
    expect(words.length > SORT_TEXT_MAX).toBe(true);
  });

  it("reads an uploaded Excel file to its last row and column, hidden tabs and long cells included", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    const marks = book.addWorksheet("Marks");
    for (let r = 1; r <= 700; r++) marks.getRow(r).getCell(1).value = `Student ${r}`;
    marks.getRow(650).getCell(2).value = ZOO;
    marks.getRow(3).getCell(42).value = "Column AP: Aarav's inhaler is in the drawer.";
    marks.getRow(4).getCell(2).value = `${"Remarks for the PTM. ".repeat(40)}Call Kabir's father.`;
    book.addWorksheet("Private", { state: "hidden" }).getCell("A1").value = "Hidden tab: Meera has a fee waiver.";
    const file = new Uint8Array(await book.xlsx.writeBuffer());
    const words = text(await uploadInput("Class 6-B register.xlsx", file, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
    expect(words).toContain(ZOO);
    expect(words).toContain("Column AP: Aarav's inhaler is in the drawer.");
    expect(words).toContain("Call Kabir's father.");
    expect(words).toContain("Hidden tab: Meera has a fee waiver.");
  });

  it("reads an uploaded CSV and text file in full, however long", async () => {
    const rows = Array.from({ length: 700 }, (_, i) => `Student ${i + 1},18`);
    rows[649] = `"${ZOO}",18`;
    expect(text(await uploadInput("marks.csv", strToU8(rows.join("\n")), "text/csv"))).toContain(ZOO);
    const long = `${"Lesson notes. ".repeat(16_000)}${ZOO}`;
    expect(text(await uploadInput("notes.txt", strToU8(long), "text/plain"))).toContain(ZOO);
  });

  it("reads an uploaded PowerPoint file's speaker notes, and every slide and line", async () => {
    const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
    const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const shape = (ph: string | null, lines: string[]) =>
      `<p:sp><p:nvSpPr><p:cNvPr id="2" name="s"/><p:cNvSpPr/><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : ""}</p:nvPr></p:nvSpPr><p:txBody>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>`;
    const slides = 210;
    const files: Record<string, Uint8Array> = {
      "ppt/presentation.xml": strToU8(`<p:presentation ${NS}><p:sldIdLst>${Array.from({ length: slides }, (_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join("")}</p:sldIdLst></p:presentation>`),
      "ppt/_rels/presentation.xml.rels": strToU8(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Array.from({ length: slides }, (_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/slide" Target="slides/slide${i + 1}.xml"/>`).join("")}</Relationships>`,
      ),
    };
    for (let n = 1; n <= slides; n++) {
      const lines = n === 2 ? Array.from({ length: 90 }, (_, i) => `Point ${i + 1}`) : [`Words of slide ${n}`];
      files[`ppt/slides/slide${n}.xml`] = strToU8(`<p:sld ${NS}><p:cSld><p:spTree>${shape("title", [`Slide title ${n}`])}${shape(null, lines)}</p:spTree></p:cSld></p:sld>`);
    }
    files["ppt/slides/_rels/slide3.xml.rels"] = strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdN" Type="${REL}/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>`,
    );
    files["ppt/notesSlides/notesSlide1.xml"] = strToU8(`<p:notes ${NS}><p:cSld><p:spTree>${shape("sldImg", [])}${shape("body", ["Call Aarav's mother about his inhaler."])}</p:spTree></p:cSld></p:notes>`);
    const words = text(await uploadInput("6-B PTM slides.pptx", zipSync(files), "application/vnd.openxmlformats-officedocument.presentationml.presentation"));
    expect(words).toContain("Speaker notes: Call Aarav's mother about his inhaler.");
    expect(words).toContain("Point 90");
    expect(words).toContain("Words of slide 210");
  });

  it("reads an uploaded PowerPoint file whose notes link points nowhere real without stopping, its notes left out", async () => {
    const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
    const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
    for (const target of ["/__proto__", "/constructor", "/toString", "../notesSlides/missing.xml"]) {
      const file = zipSync({
        "ppt/presentation.xml": strToU8(`<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`),
        "ppt/_rels/presentation.xml.rels": strToU8(`<Relationships xmlns="${RELS}"><Relationship Id="rId1" Type="${REL}/slide" Target="slides/slide1.xml"/></Relationships>`),
        "ppt/slides/slide1.xml": strToU8(`<p:sld ${NS}><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Zoo trip forms</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`),
        "ppt/slides/_rels/slide1.xml.rels": strToU8(`<Relationships xmlns="${RELS}"><Relationship Id="rIdN" Type="${REL}/notesSlide" Target="${target}"/></Relationships>`),
      });
      const words = text(await uploadInput("PTM.pptx", file, "application/vnd.openxmlformats-officedocument.presentationml.presentation"));
      expect(words).toContain("Zoo trip forms");
      expect(words).not.toContain("Speaker notes");
    }
  });

  it("asks nothing about an empty sheet, presentation or CSV file: it is not sure", async () => {
    expect(rahatFileInput("Untitled sheet", "sheet", rahatSheet({}, 100, 26))).toBeNull();
    expect(rahatFileInput("Untitled presentation", "slides", emptyDeck(() => "s1"))).toBeNull();
    expect(await uploadInput("empty.csv", strToU8("\n\n"), "text/csv")).toBeNull();
  });
});
