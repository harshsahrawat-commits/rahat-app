// The school's report card layouts, read (layouts.ts), with Supabase mocked:
// each stage's version in use, its newest draft and every version, through
// the person's own client; a version of another kind or name is never
// opened; a failed read throws.

import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { dayInWords, readDocumentLayout, readLayout, readLayoutBodies, readReportCardLayouts, readSchoolDocuments, readSchoolFormats } from "./layouts";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const db = (responses: MockResponses) => createMockSupabase({ responses });
const row = (id: string, name: string, status: string, made: string) => ({
  id,
  name,
  status,
  source: "cbse_hpc",
  made_at: made,
  activated_at: status === "draft" ? null : made,
  retired_at: status === "retired" ? made : null,
});

describe("readReportCardLayouts", () => {
  it("gives each of the four stages its version in use, its draft and every version, newest first", async () => {
    const client = db({
      "document_layouts.select": {
        data: [
          row("d", "Middle stage", "draft", "2026-11-03T00:00:00Z"),
          row("a", "Middle stage", "active", "2026-11-02T00:00:00Z"),
          row("r", "Middle stage", "retired", "2026-11-01T00:00:00Z"),
        ],
      },
    });
    const stages = await readReportCardLayouts(client as never, SCHOOL);
    expect(stages.map((s) => s.stage)).toEqual(["foundational", "preparatory", "middle", "secondary"]);
    const middle = stages[2]!;
    expect([middle.active?.id, middle.draft?.id, middle.versions.map((v) => v.id)]).toEqual(["a", "d", ["d", "a", "r"]]);
    expect(stages[0]).toMatchObject({ name: "Foundational stage", classes: "Balvatika to Class 2", active: null, draft: null, versions: [] });
    expect(client.callsFor("document_layouts")).toContainEqual(expect.objectContaining({ method: "eq", args: ["kind", "report_card"] }));
    expect(client.callsFor("document_layouts")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("throws when the read fails, rather than showing no layouts", async () => {
    await expect(readReportCardLayouts(db({ "document_layouts.select": { error: { message: "down" } } }) as never, SCHOOL)).rejects.toThrow();
  });
});

describe("readLayout", () => {
  it("opens one of the stages' versions with its body, and nothing else", async () => {
    const body = { type: "doc", content: [] };
    const found = await readLayout(db({ "document_layouts.select": { data: { ...row("a", "Middle stage", "active", "2026-11-02T00:00:00Z"), body, example_file_id: null } } }) as never, SCHOOL, "a");
    expect(found).toMatchObject({ id: "a", stage: "middle", status: "active", body });
    expect(await readLayout(db({ "document_layouts.select": { data: { ...row("x", "Senior card", "active", "2026-11-02T00:00:00Z"), body } } }) as never, SCHOOL, "x")).toBeNull();
    expect(await readLayout(db({ "document_layouts.select": { data: null } }) as never, SCHOOL, "y")).toBeNull();
  });

  it("brings a draft from the school's own card with its example and the places still to settle", async () => {
    const body = { type: "doc", content: [] };
    const place = { id: "u1", label: "House", reason: "no_record", maybe: null, note: "Top right.", blockId: "card-3" };
    const found = await readLayout(
      db({
        "document_layouts.select": {
          data: { ...row("d", "Middle stage", "draft", "2026-11-02T00:00:00Z"), source: "example", body, example_file_id: "f1", unplaced: [place, "odd"] },
        },
      }) as never,
      SCHOOL,
      "d",
    );
    expect(found).toMatchObject({ id: "d", status: "draft", source: "example", exampleFileId: "f1", unplaced: [place] });
  });
});

describe("readLayoutBodies", () => {
  it("reads the bodies of the school's report card versions asked for, in one read, and none when none is asked for", async () => {
    const body = { type: "doc", content: [] };
    const client = db({ "document_layouts.select": { data: [{ id: "a", body }] } });
    const bodies = await readLayoutBodies(client as never, SCHOOL, ["a", "b"]);
    expect([bodies.get("a"), bodies.has("b")]).toEqual([body, false]);
    expect(client.callsFor("document_layouts")).toContainEqual(expect.objectContaining({ method: "in", args: ["id", ["a", "b"]] }));
    expect(client.callsFor("document_layouts")).toContainEqual(expect.objectContaining({ method: "eq", args: ["kind", "report_card"] }));
    const none = db({});
    expect((await readLayoutBodies(none as never, SCHOOL, [])).size).toBe(0);
    expect(none.callsFor("document_layouts")).toEqual([]);
  });

  it("throws when the read fails", async () => {
    await expect(readLayoutBodies(db({ "document_layouts.select": { error: { message: "down" } } }) as never, SCHOOL, ["a"])).rejects.toThrow();
  });
});

describe("dayInWords", () => {
  it("is the day in India's time", () => {
    expect(dayInWords("2026-11-01T20:00:00Z")).toBe("2 November 2026");
    expect(dayInWords("not a date")).toBe("");
  });
});

describe("the school's other documents", () => {
  const doc = (id: string, kind: string, name: string, status: string, made: string) => ({ ...row(id, name, status, made), kind, source: "example" });

  it("gathers each document's versions by kind and name, in the order of their names, opening at the newest", async () => {
    const client = db({
      "document_layouts.select": {
        data: [
          doc("c2", "certificate", "Character certificate", "draft", "2026-11-04T00:00:00Z"),
          doc("b1", "certificate", "Bonafide certificate", "active", "2026-11-03T00:00:00Z"),
          doc("c1", "certificate", "Character certificate", "active", "2026-11-02T00:00:00Z"),
          doc("l1", "letter", "Bonafide certificate", "draft", "2026-11-01T00:00:00Z"),
          doc("x1", "report_card", "Middle stage", "active", "2026-11-01T00:00:00Z"),
        ],
      },
    });
    const docs = await readSchoolDocuments(client as never, SCHOOL);
    expect(docs.map((d) => [d.kind, d.name, d.id, d.active?.id ?? null, d.draft?.id ?? null, d.versions.map((v) => v.id)])).toEqual([
      ["certificate", "Bonafide certificate", "b1", "b1", null, ["b1"]],
      ["letter", "Bonafide certificate", "l1", null, "l1", ["l1"]],
      ["certificate", "Character certificate", "c2", "c1", "c2", ["c2", "c1"]],
    ]);
    expect(client.callsFor("document_layouts")).toContainEqual(
      expect.objectContaining({ method: "in", args: ["kind", ["certificate", "letter", "circular", "form", "other"]] }),
    );
  });

  it("opens one version of a document with its body, and never a report card", async () => {
    const body = { type: "doc", content: [] };
    const found = await readDocumentLayout(
      db({ "document_layouts.select": { data: { ...doc("b1", "certificate", "Bonafide certificate", "draft", "2026-11-03T00:00:00Z"), body, example_file_id: "f1", unplaced: [] } } }) as never,
      SCHOOL,
      "b1",
    );
    expect(found).toMatchObject({ id: "b1", kind: "certificate", name: "Bonafide certificate", status: "draft", exampleFileId: "f1", body, unplaced: [] });
    expect(await readDocumentLayout(db({ "document_layouts.select": { data: { ...doc("x", "report_card", "Middle stage", "active", "2026-11-01T00:00:00Z"), body } } }) as never, SCHOOL, "x")).toBeNull();
    expect(await readDocumentLayout(db({ "document_layouts.select": { data: null } }) as never, SCHOOL, "y")).toBeNull();
  });

  it("throws when the read fails, rather than showing no documents", async () => {
    await expect(readSchoolDocuments(db({ "document_layouts.select": { error: { message: "down" } } }) as never, SCHOOL)).rejects.toThrow();
  });
});

describe("the school's documents New document offers", () => {
  const chip = (key: string) => ({ type: "paragraph", content: [{ type: "field", attrs: { key } }] });
  const page = (...keys: string[]) => ({ type: "doc", content: keys.map(chip) });

  it("lists the versions in use by name, each with what its page needs: a child, a term, or neither", async () => {
    const client = db({
      "document_layouts.select": {
        data: [
          { id: "t1", kind: "certificate", name: "Transfer certificate", body: page("child.name", "attendance.present") },
          { id: "c1", kind: "circular", name: "Annual Day circular", body: page("card.today", "card.principal") },
          { id: "b1", kind: "certificate", name: "Bonafide certificate", body: page("child.name", "card.number") },
          { id: "r1", kind: "report_card", name: "Middle stage", body: page("child.name") },
        ],
      },
    });
    expect(await readSchoolFormats(client as never, SCHOOL)).toEqual([
      { id: "c1", kind: "circular", name: "Annual Day circular", needs: { child: false, term: false } },
      { id: "b1", kind: "certificate", name: "Bonafide certificate", needs: { child: true, term: false } },
      { id: "t1", kind: "certificate", name: "Transfer certificate", needs: { child: true, term: true } },
    ]);
    const calls = client.callsFor("document_layouts");
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["status", "active"] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "in", args: ["kind", ["certificate", "letter", "circular", "form", "other"]] }));
  });

  it("marks a school's transfer certificate that asks up to which month school dues are paid, and only that one", async () => {
    const asks = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Month up to which the pupil has paid school dues: " }, { type: "field", attrs: { key: "child.name" } }] }] };
    const client = db({
      "document_layouts.select": {
        data: [
          { id: "t1", kind: "certificate", name: "Transfer certificate", body: asks },
          { id: "b1", kind: "certificate", name: "Bonafide certificate", body: page("child.name") },
        ],
      },
    });
    expect(await readSchoolFormats(client as never, SCHOOL)).toEqual([
      { id: "b1", kind: "certificate", name: "Bonafide certificate", needs: { child: true, term: false } },
      { id: "t1", kind: "certificate", name: "Transfer certificate", needs: { child: true, term: false }, asksDues: true },
    ]);
  });

  it("throws when the read fails, rather than offering none", async () => {
    await expect(readSchoolFormats(db({ "document_layouts.select": { error: { message: "down" } } }) as never, SCHOOL)).rejects.toThrow();
  });
});
