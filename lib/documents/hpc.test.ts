// Rahat's four Holistic Progress Cards (hpc.ts) and the records they name
// (fields.ts): each card is a body the editor's schema keeps whole, names
// only records Rahat knows, and repeats a row only for one list.

import { describe, expect, it } from "vitest";
import { checkDocumentBody, documentText, sameDocument } from "./editor/schema";
import { FIELDS, fieldChip, fieldFor, fieldList, rowRepeats, unknownFields } from "./fields";
import { HPC_STAGE_INFO, HPC_STAGES, HPC_TABLE_WIDTH, hpcLayoutBody, isHpcStage, stageNamed } from "./hpc";

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[] };
const rows = (body: Node) => {
  const out: Node[] = [];
  const walk = (n: Node) => {
    if (n.type === "tableRow") out.push(n);
    n.content?.forEach(walk);
  };
  walk(body);
  return out;
};

describe("the records a layout names", () => {
  it("has one record for each key, every key in the editor's own form", () => {
    expect(new Set(FIELDS.map((f) => f.key)).size).toBe(FIELDS.length);
    for (const f of FIELDS) {
      expect(f.key).toMatch(/^[a-z][a-z0-9_.]{0,63}$/);
      expect(f.key.startsWith(`${f.group}.`)).toBe(true);
      expect(f.label.length).toBeLessThanOrEqual(100);
    }
    expect(fieldFor("child.name")?.label).toBe("Name");
    expect(fieldFor("child.shoe_size")).toBeNull();
    expect(() => fieldChip("child.shoe_size")).toThrow();
  });

  it("knows which records are lists", () => {
    expect(fieldList("subjects.marks")).toBe("subjects");
    expect(fieldList("areas.level")).toBe("areas");
    expect(fieldList("child.name")).toBeNull();
    expect(fieldList("nothing")).toBeNull();
  });

  it("repeats a row only when all its chips name one list", () => {
    const cell = (...keys: string[]) => ({ type: "tableCell", content: [{ type: "paragraph", content: keys.map((k) => fieldChip(k)) }] });
    expect(rowRepeats({ type: "tableRow", content: [cell("subjects.name"), cell("subjects.marks")] })).toBe("subjects");
    expect(rowRepeats({ type: "tableRow", content: [cell("subjects.name"), cell("assessments.date")] })).toBeNull();
    expect(rowRepeats({ type: "tableRow", content: [cell("subjects.name"), cell("child.name")] })).toBeNull();
    expect(rowRepeats({ type: "tableRow", content: [cell()] })).toBeNull();
    expect(rowRepeats(null)).toBeNull();
  });

  it("finds the keys a body names that Rahat does not know", () => {
    const body = { type: "doc", content: [{ type: "paragraph", content: [fieldChip("child.name"), { type: "field", attrs: { key: "child.shoe_size", label: "Shoe" } }] }] };
    expect(unknownFields(body)).toEqual(["child.shoe_size"]);
    expect(unknownFields(null)).toEqual([]);
  });
});

describe("the four Holistic Progress Cards", () => {
  it("are one per stage, each named for it", () => {
    expect(HPC_STAGES.map((s) => HPC_STAGE_INFO[s].name)).toEqual(["Foundational stage", "Preparatory stage", "Middle stage", "Secondary stage"]);
    expect(stageNamed("Middle stage")).toBe("middle");
    expect(stageNamed("Senior stage")).toBeNull();
    expect(isHpcStage("secondary")).toBe(true);
    expect(isHpcStage("tertiary")).toBe(false);
  });

  it.each(HPC_STAGES)("%s: kept whole by the editor's schema, naming only Rahat's records", (stage) => {
    const body = hpcLayoutBody(stage);
    const checked = checkDocumentBody(body);
    expect(checked.ok).toBe(true);
    expect(unknownFields(body)).toEqual([]);
    expect((body.content as Node[])[0]!.type).toBe("letterhead");
    const words = documentText(body);
    expect(words).toContain("Holistic Progress Card");
    expect(words).toContain(HPC_STAGE_INFO[stage].name);
    for (const part of ["Part A: About the child", "Part B: Learning", "Part C: Summary", "Attendance", "Class teacher's remarks", "Parent's feedback"]) {
      expect(words).toContain(part);
    }
    // Every row is a header, a row of single records, or a row of one list's chips.
    const lists = rows(body as Node).map(rowRepeats).filter(Boolean);
    expect(lists).toEqual(stage === "foundational" ? ["areas"] : ["subjects", "assessments", "areas"]);
  });

  it("still reads as Rahat's card once kept by the database (keys reordered) and opened in the editor (each block given an id), and not once a word changes", () => {
    const sorted = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.length - b.length || a.localeCompare(b)).map(([k, x]) => [k, sorted(x)])) : v;
    let n = 0;
    const withIds = (v: Node): Node => ({ ...v, attrs: { ...v.attrs, id: `b${n++}` }, content: v.content?.map(withIds) });
    for (const stage of HPC_STAGES) {
      const card = hpcLayoutBody(stage);
      expect(sameDocument(sorted(withIds(card as Node)), card)).toBe(true);
      const other = HPC_STAGES.find((s) => s !== stage)!;
      expect(sameDocument(hpcLayoutBody(other), card)).toBe(false);
    }
  });

  it("keeps every table inside the page's text, so its right edge is never cut off", () => {
    for (const stage of HPC_STAGES) {
      for (const r of rows(hpcLayoutBody(stage) as Node)) {
        const width = (r.content ?? []).reduce((sum, cell) => sum + ((cell.attrs?.colwidth as number[] | null)?.[0] ?? 0), 0);
        expect(width).toBe(HPC_TABLE_WIDTH);
      }
    }
    // 170 mm of text at 96 pixels an inch, less the page's one-pixel border on each side.
    expect(HPC_TABLE_WIDTH).toBeLessThan((170 / 25.4) * 96 - 2);
  });

  it("gives marks only after the Foundational stage, which records learning areas on NCERT's three levels", () => {
    const foundational = documentText(hpcLayoutBody("foundational"));
    expect(foundational).toContain("Stream, Mountain and Sky");
    expect(foundational).not.toContain("[Marks]");
    const middle = documentText(hpcLayoutBody("middle"));
    expect(middle).toContain("Assessment record");
    expect(middle).toContain("[Marks]");
    expect(middle).toContain("In the student's own words");
  });
});
