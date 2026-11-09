import { describe, expect, it } from "vitest";
import { blockFingerprint, documentBlocks } from "./blocks";
import { applyEdit, findTarget, plainWords } from "./edits";
import { blocksFromMarkdown } from "./markdown";

const para = (id: string | null, words: string) => ({ type: "paragraph", attrs: { ...(id ? { id } : {}), textAlign: null }, content: [{ type: "text", text: words }] });

const BODY = {
  type: "doc",
  content: [
    { type: "heading", attrs: { id: "h1", textAlign: null, level: 2 }, content: [{ type: "text", text: "Parent-teacher meeting" }] },
    para("p1", "Dear parents,"),
    { type: "paragraph", attrs: { id: "p2", textAlign: null }, content: [{ type: "text", text: "The meeting is on " }, { type: "text", text: "14 November", marks: [{ type: "bold" }] }, { type: "text", text: " at 10 am." }] },
    para("p3", "Dear all, please come."),
  ],
};
const blocks = BODY.content as Record<string, unknown>[];
const NEW = [para("n1", "The meeting is on 15 November at 11 am.")];

describe("finding the block an edit is aimed at", () => {
  it("by its reference, then by words it holds, whatever their marks, case or quotes", () => {
    expect(findTarget(blocks, "p2")).toEqual({ ok: true, index: 2 });
    expect(findTarget(blocks, "#3")).toEqual({ ok: false, why: "not_found" });
    expect(findTarget([para(null, "One"), para(null, "Two")], "#2")).toEqual({ ok: true, index: 1 });
    expect(findTarget(blocks, '"is on 14 november at"')).toEqual({ ok: true, index: 2 });
    expect(findTarget(blocks, "parent-teacher")).toEqual({ ok: true, index: 0 });
  });

  it("asks which when the words are in several blocks, and finds nothing from two letters", () => {
    expect(findTarget(blocks, "Dear")).toEqual({ ok: false, why: "several" });
    expect(findTarget(blocks, "the sports day")).toEqual({ ok: false, why: "not_found" });
    expect(findTarget(blocks, "at")).toEqual({ ok: false, why: "not_found" });
  });

  it("reads a block's words plainly", () => {
    expect(plainWords("## The **meeting** is <u>on</u> “14” November")).toBe('the meeting is on "14" november');
  });
});

describe("making an edit", () => {
  it("replaces a block only while it holds what Rahat read, and says what it made", () => {
    const done = applyEdit(BODY, { target: "p2", operation: "replace", blocks: NEW, fingerprint: blockFingerprint(blocks[2]!) });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(documentBlocks(done.body).map((b) => b.ref)).toEqual(["h1", "p1", "n1", "p3"]);
    expect(done.target).toBe("p2");
    expect(done.made).toEqual([{ ref: "n1", fingerprint: blockFingerprint(NEW[0]!) }]);
    expect(applyEdit(BODY, { target: "p2", operation: "replace", blocks: NEW, fingerprint: blockFingerprint(blocks[1]!) })).toEqual({ ok: false, why: "changed" });
    expect(applyEdit(BODY, { target: "p2", operation: "replace", blocks: NEW, fingerprint: null })).toEqual({ ok: false, why: "no_fingerprint" });
  });

  it("takes a block out when it is replaced by nothing", () => {
    const done = applyEdit(BODY, { target: "p3", operation: "replace", blocks: [], fingerprint: blockFingerprint(blocks[3]!) });
    expect(done.ok && documentBlocks(done.body).map((b) => b.ref)).toEqual(["h1", "p1", "p2"]);
  });

  it("puts new blocks after a block, or at the end, and never puts nothing", () => {
    const after = applyEdit(BODY, { target: "Dear parents", operation: "insert_after", blocks: blocksFromMarkdown("- Bring the diary\n- Sign the form", () => "l1"), fingerprint: null });
    expect(after.ok && documentBlocks(after.body).map((b) => b.kind)).toEqual(["heading 2", "paragraph", "bulleted list", "paragraph", "paragraph"]);
    const end = applyEdit(BODY, { target: null, operation: "append", blocks: NEW, fingerprint: null });
    expect(end.ok && documentBlocks(end.body).map((b) => b.ref)).toEqual(["h1", "p1", "p2", "p3", "n1"]);
    expect(end.ok && end.target).toBeNull();
    expect(applyEdit(BODY, { target: "p1", operation: "insert_after", blocks: [], fingerprint: null })).toEqual({ ok: false, why: "empty" });
    expect(applyEdit(BODY, { target: "p1", operation: "insert_after", blocks: NEW, fingerprint: "stale" })).toEqual({ ok: false, why: "changed" });
  });

  it("needs a block to aim at, except to add at the end", () => {
    expect(applyEdit(BODY, { target: null, operation: "replace", blocks: NEW, fingerprint: "x" })).toEqual({ ok: false, why: "no_target" });
    expect(applyEdit(BODY, { target: "Dear", operation: "insert_after", blocks: NEW, fingerprint: null })).toEqual({ ok: false, why: "several" });
  });
});
