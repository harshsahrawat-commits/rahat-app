// Each kind of working file read for Rahat's sort (file-sort-input.ts;
// docs/leaving-plan.md, Part 11, check 12): a Rahat document, sheet or
// presentation as its words, an uploaded Word, Excel, CSV, PowerPoint or text
// file as its words, a PDF and a picture sent as they are, and an older Office
// file or a damaged one left unread, so the file is not sure.

import { Document, Packer, Paragraph, TextRun } from "docx";
import { strToU8 } from "fflate";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { sheetFromRows } from "@/lib/sheets/rahat";
import { deckFromOutline, type SlideOutline } from "@/lib/slides/rahat";
import { findPassage } from "./file-sort";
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
