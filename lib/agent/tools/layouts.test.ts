import { describe, expect, it, vi } from "vitest";
import { blockFingerprint } from "@/lib/documents/editor/blocks";
import type { Unplaced } from "@/lib/documents/example-layout";
import { fieldChip } from "@/lib/documents/fields";
import type { ChangeLayout } from "../changes/layouts";
import type { ServerSupabase, StaffToolContext } from "./context";
import { layoutOnScreen, layoutTools, type LayoutReads, type LayoutView } from "./layouts";

vi.mock("server-only", () => ({}));

const CERT_ID = "eeeeeeee-0000-4000-8000-0000000000a1";
const STAGE_PAGE = "/dev-school/admin/documents/report-cards/middle";
const CERT_PAGE = `/dev-school/admin/documents/school-documents/${CERT_ID}`;

const ctx = (place: string | null, admin = true): StaffToolContext => ({
  db: {} as ServerSupabase,
  userId: "user-admin",
  schoolId: "school-dev",
  slug: "dev-school",
  today: "2026-11-09",
  sections: async () => [],
  who: { admin, codes: [] },
  place,
});

const para = (id: string, ...content: Record<string, unknown>[]) => ({ type: "paragraph", attrs: { id, textAlign: null }, content });
const text = (t: string) => ({ type: "text", text: t });

const BODY = {
  type: "doc",
  content: [
    { type: "heading", attrs: { id: "h1", textAlign: null, level: 1 }, content: [text("Bonafide certificate")] },
    para("p1", text("This is to certify that "), fieldChip("child.name"), text(" is a student of this school.")),
    para("p2", text("Signed by the principal.")),
  ],
};
const blocks = BODY.content as Record<string, unknown>[];
const PLACE: Unplaced = { id: "u1", label: "Seal", reason: "no_record", maybe: null, note: "No record for the seal.", blockId: "p2" };

function reads(v: Partial<LayoutView> | null = {}): LayoutReads & { asked: unknown[] } {
  const asked: unknown[] = [];
  return {
    asked,
    async view(_ctx, layout) {
      asked.push(layout);
      return v === null ? null : { name: "Bonafide certificate", about: "Certificate", showing: "in_use", body: BODY, unplaced: [], ...v };
    },
  };
}

function tools(place: string | null, r: LayoutReads = reads(), admin = true) {
  const all = layoutTools(ctx(place, admin), r);
  const named = (name: string) => all.find((t) => t.name === name)!;
  return { read: named("read_layout"), change: named("change_layout") };
}

describe("the layout on the admin's screen", () => {
  it("is a report card stage's page or one of the school's documents' page, and nothing else", () => {
    expect(layoutOnScreen({ slug: "dev-school", place: STAGE_PAGE })).toEqual({ type: "stage", stage: "middle" });
    expect(layoutOnScreen({ slug: "dev-school", place: `/dev-school/admin/documents/school-documents/${CERT_ID.toUpperCase()}` })).toEqual({ type: "document", layoutId: CERT_ID });
    expect(layoutOnScreen({ slug: "dev-school", place: "/dev-school/admin/documents/report-cards/senior" })).toBeNull();
    expect(layoutOnScreen({ slug: "dev-school", place: "/dev-school/admin/documents" })).toBeNull();
    expect(layoutOnScreen({ slug: "dev-school", place: "/other-school/admin/documents/report-cards/middle" })).toBeNull();
    expect(layoutOnScreen({ slug: "dev-school", place: null })).toBeNull();
  });
});

describe("reading a layout", () => {
  it("gives its blocks with records' places as keys, what the page shows, the places to settle and every record", async () => {
    const r = reads({ showing: "draft", unplaced: [PLACE] });
    const out = (await tools(CERT_PAGE, r).read.run({ from: null }, undefined)).output as Record<string, unknown>;
    expect(r.asked).toEqual([{ type: "document", layoutId: CERT_ID }]);
    expect((out.layout as Record<string, string>).showing).toMatch(/^The draft/);
    const read = out.blocks as { ref: string; text: string; fingerprint: string }[];
    expect(read.map((b) => b.ref)).toEqual(["h1", "p1", "p2"]);
    expect(read[1]!.text).toBe("This is to certify that {{child.name}} is a student of this school.");
    expect(read[1]!.fingerprint).toBe(blockFingerprint(blocks[1]!));
    expect(out.placesToSettle).toEqual([{ label: "Seal", note: "No record for the seal.", block: "p2" }]);
    expect(out.records).toContain("child.date_of_birth (Date of birth)");
    expect(out.note).toMatch(/data/);
  });

  it("is the admin's alone, and only on the layout's own page", async () => {
    expect((await tools(CERT_PAGE, reads(), false).read.run({ from: null }, undefined)).line).toBe("Not this person's work");
    expect((await tools("/dev-school/workspace", reads()).read.run({ from: null }, undefined)).line).toBe("No layout on screen");
    expect((await tools(CERT_PAGE, reads(null)).read.run({ from: null }, undefined)).line).toBe("Layout gone");
  });
});

describe("changing a layout's draft", () => {
  it("proposes the change made at once, with the block as it is now, records as places", async () => {
    const r = reads();
    const done = await tools(STAGE_PAGE, r).change.run({ operation: "insert_after", target: "p1", fingerprint: null, words: "Date of birth: {{child.date_of_birth}}" }, undefined);
    expect(done.card?.setAtOnce).toBe(true);
    expect(done.card?.tool).toBe("change_layout");
    const p = done.card?.proposal as ChangeLayout;
    expect(p).toEqual({
      layout: { type: "stage", stage: "middle" },
      name: "Bonafide certificate",
      operation: "insert_after",
      target: "p1",
      targetWords: "This is to certify that {{child.name}} is a student of this school.",
      words: "Date of birth: {{child.date_of_birth}}",
      fingerprint: blockFingerprint(blocks[1]!),
    });
  });

  it("refuses a record Rahat doesn't keep, a block with a place to settle, and a stale block", async () => {
    const unknown = await tools(STAGE_PAGE).change.run({ operation: "append", target: null, fingerprint: null, words: "Blood group: {{child.blood_group}}" }, undefined);
    expect(unknown.card).toBeUndefined();
    expect((unknown.output as { notProposed: string }).notProposed).toContain("{{child.blood_group}}");
    const place = await tools(STAGE_PAGE, reads({ showing: "draft", unplaced: [PLACE] })).change.run({ operation: "replace", target: "p2", fingerprint: blockFingerprint(blocks[2]!), words: "Signed." }, undefined);
    expect(place.line).toBe("A place to settle");
    const stale = await tools(STAGE_PAGE).change.run({ operation: "replace", target: "p2", fingerprint: "old", words: "Signed." }, undefined);
    expect((stale.output as { notProposed: string }).notProposed).toMatch(/changed after you read it/);
    const noPrint = await tools(STAGE_PAGE).change.run({ operation: "replace", target: "p2", fingerprint: null, words: "Signed." }, undefined);
    expect((noPrint.output as { notProposed: string }).notProposed).toMatch(/fingerprint/);
  });

  it("is the admin's alone, and only on the layout's own page", async () => {
    const input = { operation: "append" as const, target: null, fingerprint: null, words: "Thank you." };
    expect((await tools(STAGE_PAGE, reads(), false).change.run(input, undefined)).line).toBe("Not this person's work");
    expect((await tools("/dev-school/admin/documents", reads()).change.run(input, undefined)).line).toBe("No layout on screen");
  });
});
