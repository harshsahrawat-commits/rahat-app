import { describe, expect, it, vi } from "vitest";
import type { ChangeContext } from "./carry-out";
import { changeRuntime } from "./carry-out";
import { changeSpec } from "./index";
import { TELL_PARENT_MAX, TELL_PARENT_TOOL, tellParentChange, tellParentSummary } from "./tell-parent";
import { tellParentRefusal, tellParentRuntime, type TellParentActions } from "./tell-parent-run";
import type { ServerSupabase } from "../tools/context";

/** The "Tell the parent?" card (memory's idea B, step 3): what it reads, and Approve sending exactly the approved words once. */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const db = {} as ServerSupabase;
const ctx: ChangeContext = { slug: "dev-school", db, cardId: uid(99) };

const CARD = {
  telling: uid(1),
  child: { id: uid(2), name: "Aarav Mehta" },
  note: "Aarav is struggling with fractions and needs more practice.",
  words: "Aarav is struggling with fractions and needs more practice.",
};

function actions(over: Partial<TellParentActions> = {}) {
  return { send: vi.fn(async () => ({ ok: true as const, value: null })), ...over } as TellParentActions & { send: ReturnType<typeof vi.fn> };
}

describe("the Tell the parent card", () => {
  it("reads what the family would read, then the note as written, and says before the tap that it can't be called back", () => {
    expect(tellParentChange.lines(tellParentChange.schema.parse(CARD))).toEqual([
      "They would read: Aarav is struggling with fractions and needs more practice.",
      "Your note: Aarav is struggling with fractions and needs more practice.",
    ]);
    expect(tellParentChange.approve?.label(tellParentChange.schema.parse(CARD))).toBe("Tell Aarav Mehta's parents now");
    expect(tellParentChange.approve?.cannotUndo).toBe("Once it is sent, it can't be called back.");
    expect(tellParentChange.fields).toEqual([
      { key: "words", label: "What the parents read", kind: "long", hint: "Only the child's parents on Rahat see this, under For your information, with your name." },
    ]);
  });

  it("is registered, with its runtime, under its tool", () => {
    expect(changeSpec(TELL_PARENT_TOOL)).toBe(tellParentChange);
    expect(changeRuntime(TELL_PARENT_TOOL)).not.toBeNull();
  });

  it("checks an edit as the record does: words of 1 to 2000 characters, trimmed", () => {
    expect(tellParentChange.schema.safeParse({ ...CARD, words: "   " }).success).toBe(false);
    expect(tellParentChange.schema.safeParse({ ...CARD, words: "x".repeat(TELL_PARENT_MAX + 1) }).success).toBe(false);
    expect(tellParentChange.schema.safeParse({ ...CARD, words: "x".repeat(TELL_PARENT_MAX) }).success).toBe(true);
    expect(tellParentChange.schema.parse({ ...CARD, words: "  Aarav will sit in front.  " }).words).toBe("Aarav will sit in front.");
    expect(tellParentChange.schema.safeParse({ ...CARD, telling: "not-an-id" }).success).toBe(false);
  });

  it("keeps a short line of what was sent", () => {
    expect(tellParentSummary(CARD)).toBe("Told Aarav Mehta's parents about your note");
    expect(tellParentSummary({ child: { id: uid(2), name: "x".repeat(400) } }).length).toBeLessThanOrEqual(300);
  });
});

describe("Approve on the Tell the parent card", () => {
  it("sends exactly the approved words, under the writer's own sign-in, and keeps what was sent", async () => {
    const a = actions();
    const edited = { ...CARD, words: "Aarav is finding fractions hard; we are giving him extra practice in class." };
    const done = await tellParentRuntime(a).carryOut(edited, ctx);
    expect(a.send).toHaveBeenCalledTimes(1);
    expect(a.send).toHaveBeenCalledWith(db, uid(1), "Aarav is finding fractions hard; we are giving him extra practice in class.");
    expect(done).toEqual({
      ok: true,
      summary: "Told Aarav Mehta's parents about your note",
      before: null,
      after: { telling: uid(1), words: "Aarav is finding fractions hard; we are giving him extra practice in class." },
      undoWith: { telling: uid(1) },
    });
  });

  it("says the database's refusal in words, refuses a version that is not this card, and has no Undo", async () => {
    const refused = await tellParentRuntime(actions({ send: vi.fn(async () => ({ ok: false as const, refusal: "decided" as const })) })).carryOut(CARD, ctx);
    expect(refused).toEqual({
      ok: false,
      reason: "decided",
      words: "Rahat couldn't tell the parents: this was already sent, declined or replaced by a newer version of the note.",
    });
    const a = actions();
    expect(await tellParentRuntime(a).carryOut({ ...CARD, words: "" }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(a.send).not.toHaveBeenCalled();
    expect(await tellParentRuntime(a).undo({ after: null, undoWith: null }, ctx)).toEqual({ ok: false, words: "What the parents were told can't be called back." });
  });

  it("words every refusal the record gives, and anything else as try again", () => {
    expect(tellParentRefusal("note_gone")).toBe("the note was removed or corrected since.");
    expect(tellParentRefusal("out_of_reach")).toBe("you no longer teach or look after this child.");
    expect(tellParentRefusal("not_yours")).toBe("only the note's writer can send it.");
    expect(tellParentRefusal("words")).toBe("the words are empty or too long.");
    expect(tellParentRefusal("try_again")).toBe("something went wrong. Try again.");
  });
});
