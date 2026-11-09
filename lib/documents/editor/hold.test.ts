import { describe, expect, it } from "vitest";
import { Node as PmNode } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { changedSpan, holdKey, holdPlugin, isHeld, RAHAT_CHANGE, takeTransaction } from "./hold";
import { documentSchema } from "./schema";

const schema = documentSchema();
const p = (id: string, text: string) => ({ type: "paragraph", attrs: { id }, content: [{ type: "text", text }] });
const doc = (...content: unknown[]) => PmNode.fromJSON(schema, { type: "doc", content });
const words = (state: EditorState) => {
  const out: string[] = [];
  state.doc.forEach((n) => out.push(n.textContent));
  return out;
};

describe("the run of blocks that differ", () => {
  const same = (x: string, y: string) => x === y;
  it("from the first that differs to the last, or none", () => {
    expect(changedSpan(["a", "b", "c"], ["a", "x", "c"], same)).toEqual({ start: 1, endA: 2, endB: 2 });
    expect(changedSpan(["a", "c"], ["a", "x", "y", "c"], same)).toEqual({ start: 1, endA: 1, endB: 3 });
    expect(changedSpan(["a", "b", "c"], ["a", "c"], same)).toEqual({ start: 1, endA: 2, endB: 1 });
    expect(changedSpan(["a", "b"], ["a", "b", "z"], same)).toEqual({ start: 2, endA: 2, endB: 3 });
    expect(changedSpan(["a", "b"], ["a", "b"], same)).toBeNull();
  });
});

describe("Rahat's version, taken in", () => {
  it("replaces only the blocks that differ, in one transaction marked as Rahat's", () => {
    const state = EditorState.create({ schema, doc: doc(p("a", "Dear parents,"), p("b", "At 10 am."), p("c", "Principal")) });
    const tr = takeTransaction(state, doc(p("a", "Dear parents,"), p("n", "At 11 am."), p("c", "Principal")))!;
    expect(tr.getMeta(RAHAT_CHANGE)).toBe(true);
    // Only the second block's place is touched.
    expect(tr.steps).toHaveLength(1);
    expect(words(state.apply(tr))).toEqual(["Dear parents,", "At 11 am.", "Principal"]);
    expect(takeTransaction(state, state.doc)).toBeNull();
  });
});

describe("holding the words still while Rahat writes", () => {
  it("refuses every change to the words but Rahat's own, and lets go", () => {
    let state = EditorState.create({ schema, doc: doc(p("a", "Dear parents,")), plugins: [holdPlugin()] });
    state = state.apply(state.tr.setMeta(holdKey, true));
    expect(isHeld(state)).toBe(true);
    const typed = state.applyTransaction(state.tr.insertText("X", 1));
    expect(typed.transactions).toHaveLength(0);
    expect(typed.state.doc.eq(state.doc)).toBe(true);
    const rahat = state.applyTransaction(takeTransaction(state, doc(p("a", "Dear families,")))!);
    expect(words(rahat.state)).toEqual(["Dear families,"]);
    const free = rahat.state.apply(rahat.state.tr.setMeta(holdKey, false));
    expect(isHeld(free)).toBe(false);
    expect(words(free.apply(free.tr.insertText("X", 1)))).toEqual(["XDear families,"]);
  });
});
