import { describe, expect, it, vi } from "vitest";
import { blockFingerprint, bodyFingerprint, documentBlocks, topBlocks } from "@/lib/documents/editor/blocks";
import type { Unplaced } from "@/lib/documents/example-layout";
import { fieldChip } from "@/lib/documents/fields";
import type { ServerSupabase } from "../tools/context";
import type { ChangeContext } from "./carry-out";
import { changeLayoutChange, layoutSummary, type ChangeLayout } from "./layouts";
import { changeLayoutRuntime, LAYOUT_REFUSED, type LayoutActions } from "./layouts-run";

vi.mock("server-only", () => ({}));

const DRAFT_ID = "eeeeeeee-0000-4000-8000-0000000000d1";
const ctx: ChangeContext = { slug: "dev-school", db: {} as ServerSupabase, cardId: "card-1" };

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

const CHANGE: ChangeLayout = {
  layout: { type: "stage", stage: "middle" },
  name: "Middle stage",
  operation: "insert_after",
  target: "p1",
  targetWords: "This is to certify that {{child.name}} is a student of this school.",
  words: "Date of birth: {{child.date_of_birth}}",
  fingerprint: blockFingerprint(blocks[1]!),
};

/** A draft kept in memory, as document_layouts keeps one. */
function actions(o: { body?: unknown; status?: string; unplaced?: Unplaced[]; draft?: Awaited<ReturnType<LayoutActions["draft"]>>; refuseSave?: boolean } = {}) {
  const state = { body: structuredClone(o.body ?? BODY) as unknown, status: o.status ?? "draft", saves: [] as unknown[], drafted: [] as unknown[] };
  const a: LayoutActions = {
    async draft(slug, layout) {
      state.drafted.push({ slug, layout });
      return o.draft ?? { ok: true, layoutId: DRAFT_ID };
    },
    async open(_db, layoutId) {
      return layoutId === DRAFT_ID ? { status: state.status, body: state.body, unplaced: o.unplaced ?? [] } : null;
    },
    async save(_slug, input) {
      state.saves.push(input);
      if (o.refuseSave) return { ok: false, error: "That version is in use or was used before, so it can't change." };
      state.body = input.body;
      return { ok: true, layoutId: input.layoutId };
    },
  };
  return { a, state };
}

describe("the card", () => {
  it("says what changes where, and that it is only the draft", () => {
    expect(changeLayoutChange.lines(CHANGE)).toEqual([
      "Middle stage",
      'After "This is to certify that [Name] is a student of this school."',
      "New words: Date of birth: [Date of birth]",
      "Saved in the draft, on your page at once; used only once you put it in use",
    ]);
    expect(changeLayoutChange.lines({ ...CHANGE, operation: "replace", words: "" })[1]).toMatch(/^Takes out/);
    expect(changeLayoutChange.lines({ ...CHANGE, operation: "append", target: null })[1]).toBe("At the end of the page");
    expect(changeLayoutChange.lines({ ...CHANGE, targetWords: "[The school's letterhead]" })[1]).toBe("After the school's letterhead");
    expect(changeLayoutChange.lines({ ...CHANGE, targetWords: null })[1]).toBe("After a part of the page");
    expect(layoutSummary(CHANGE)).toBe("Changed the draft of Middle stage");
  });
});

describe("changing a layout's draft", () => {
  it("opens or makes the draft, makes the change with the record's place, and saves it keeping every place", async () => {
    const { a, state } = actions();
    const done = await changeLayoutRuntime(a).carryOut(CHANGE, ctx);
    expect(done.ok).toBe(true);
    expect(state.drafted).toEqual([{ slug: "dev-school", layout: { type: "stage", stage: "middle" } }]);
    expect(state.saves).toHaveLength(1);
    expect(Object.keys(state.saves[0] as object)).toEqual(["layoutId", "body"]);
    const now = documentBlocks(state.body, { recordKeys: true });
    expect(now.map((b) => b.text)).toEqual([
      "# Bonafide certificate",
      "This is to certify that {{child.name}} is a student of this school.",
      "Date of birth: {{child.date_of_birth}}",
      "Signed by the principal.",
    ]);
    if (!done.ok) return;
    expect(done.summary).toBe("Changed the draft of Middle stage");
    expect(done.undoWith).toEqual({ layoutId: DRAFT_ID, at: 2, removed: [], added: 1, left: bodyFingerprint(state.body) });
    expect((done.told as { made: { ref: string }[] }).made).toHaveLength(1);
  });

  it("leaves the draft as it is when the block changed, holds a place to settle, or names an unknown record", async () => {
    const stale = actions();
    expect(await changeLayoutRuntime(stale.a).carryOut({ ...CHANGE, fingerprint: "old" }, ctx)).toMatchObject({ ok: false, reason: "changed" });
    const place = actions({ unplaced: [{ id: "u1", label: "Seal", reason: "no_record", maybe: null, note: "", blockId: "p2" }] });
    expect(await changeLayoutRuntime(place.a).carryOut({ ...CHANGE, operation: "replace", target: "p2", fingerprint: blockFingerprint(blocks[2]!) }, ctx)).toEqual({ ok: false, reason: "place", words: LAYOUT_REFUSED.place });
    const unknown = actions();
    expect(await changeLayoutRuntime(unknown.a).carryOut({ ...CHANGE, words: "{{child.blood_group}}" }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
    for (const s of [stale, place, unknown]) expect(s.state.saves).toHaveLength(0);
  });

  it("says why when the draft can't be opened, made or saved", async () => {
    expect(await changeLayoutRuntime(actions({ draft: { ok: false, error: "Only the school's admin can do this." } }).a).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "refused", words: "Only the school's admin can do this." });
    expect(await changeLayoutRuntime(actions({ status: "active" }).a).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "gone", words: LAYOUT_REFUSED.gone });
    expect(await changeLayoutRuntime(actions({ refuseSave: true }).a).carryOut(CHANGE, ctx)).toMatchObject({ ok: false, reason: "refused" });
  });
});

describe("Undo", () => {
  it("puts back what was taken out while the draft is as Rahat left it", async () => {
    const { a, state } = actions();
    const replace: ChangeLayout = { ...CHANGE, operation: "replace", target: "p2", targetWords: "Signed by the principal.", words: "Signed by {{card.principal}}, Principal", fingerprint: blockFingerprint(blocks[2]!) };
    const done = await changeLayoutRuntime(a).carryOut(replace, ctx);
    if (!done.ok) throw new Error("not done");
    expect(documentBlocks(state.body, { recordKeys: true })[2]!.text).toBe("Signed by {{card.principal}}, Principal");
    expect(await changeLayoutRuntime(a).undo({ after: done.after, undoWith: done.undoWith }, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(topBlocks(state.body)).toEqual(blocks);
  });

  it("still undoes once the page has given ids to a draft made from blocks without any, and saved it", async () => {
    // Rahat's own card has no block ids: the draft made from it has none, and the page gives them as it shows it.
    const bare = { type: "doc", content: blocks.map((b) => ({ ...b, attrs: { ...(b.attrs as object), id: null } })) };
    const { a, state } = actions({ body: bare });
    const done = await changeLayoutRuntime(a).carryOut({ ...CHANGE, target: "#2" }, ctx);
    if (!done.ok) throw new Error("not done");
    let n = 0;
    const given = topBlocks(state.body).map((b) => ({ ...b, attrs: { ...(b.attrs as object), id: `given-${++n}` } }));
    state.body = { type: "doc", content: [...given, { type: "paragraph", attrs: { id: "trailing", textAlign: null } }] };
    expect(await changeLayoutRuntime(a).undo({ after: done.after, undoWith: done.undoWith }, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(documentBlocks(state.body).map((b) => b.text)).toEqual([...documentBlocks(BODY).map((b) => b.text), ""]);
  });

  it("leaves it as it is when the draft changed since, or was put in use", async () => {
    const edited = actions();
    const done = await changeLayoutRuntime(edited.a).carryOut(CHANGE, ctx);
    if (!done.ok) throw new Error("not done");
    edited.state.body = { type: "doc", content: [...topBlocks(edited.state.body), para("p9", text("Typed by the admin."))] };
    expect(await changeLayoutRuntime(edited.a).undo({ after: done.after, undoWith: done.undoWith }, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    edited.state.status = "active";
    expect(await changeLayoutRuntime(edited.a).undo({ after: done.after, undoWith: done.undoWith }, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    expect(edited.state.saves).toHaveLength(1);
    expect(await changeLayoutRuntime(edited.a).undo({ after: null, undoWith: null }, ctx)).toMatchObject({ ok: false });
  });
});
