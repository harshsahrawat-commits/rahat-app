import { describe, expect, it, vi } from "vitest";
import type { ChangeContext } from "./carry-out";
import { changeRuntime } from "./carry-out";
import { changeSpec } from "./index";
import { TELL_PARENTS_PATTERN_MAX, TELL_PARENTS_PATTERN_TOOL, tellParentsPatternChange, tellParentsPatternSummary } from "./tell-parents-pattern";
import { tellParentsPatternRefusal, tellParentsPatternRuntime, type TellParentsPatternActions } from "./tell-parents-pattern-run";
import type { ServerSupabase } from "../tools/context";

/**
 * The Class teacher's "Tell the parents?" card for a pattern line (the memory
 * page plan, DB4 and check 8; Harsh's answer (b), 14 December 2026): what it
 * reads, and Approve sending exactly the approved words once. Who may send,
 * and when, is the database's rule (supabase/rls.integration.test.ts).
 */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const db = {} as ServerSupabase;
const ctx: ChangeContext = { slug: "dev-school", db, cardId: uid(99) };

const ENGLISH = "English fell in each of Aarav's last three tests: 52, 44, 38";
const CARD = { telling: uid(1), child: { id: uid(2), name: "Aarav Mehta" }, line: ENGLISH, words: ENGLISH };

function actions(over: Partial<TellParentsPatternActions> = {}) {
  return { send: vi.fn(async () => ({ ok: true as const, value: null })), ...over } as TellParentsPatternActions & { send: ReturnType<typeof vi.fn> };
}

describe("Mrs Sharma's Tell the parents card for Aarav's falling English", () => {
  it("reads what his family would read, then what Rahat found, and says before the tap that it can't be called back", () => {
    const p = tellParentsPatternChange.schema.parse(CARD);
    expect(tellParentsPatternChange.lines(p)).toEqual([`They would read: ${ENGLISH}`, `Rahat found: ${ENGLISH}`]);
    expect(tellParentsPatternChange.approve?.label(p)).toBe("Tell parents");
    expect(tellParentsPatternChange.approve?.cannotUndo).toBe("Once it is sent, it can't be called back.");
    expect(tellParentsPatternChange.fields).toEqual([
      { key: "words", label: "Message", kind: "long", hint: "Only the child's parents on Rahat see this, under For your information, with your name." },
    ]);
  });

  it("is registered, with its runtime, under the tool the database's card names", () => {
    expect(TELL_PARENTS_PATTERN_TOOL).toBe("tell_parents_pattern");
    expect(changeSpec(TELL_PARENTS_PATTERN_TOOL)).toBe(tellParentsPatternChange);
    expect(changeRuntime(TELL_PARENTS_PATTERN_TOOL)).not.toBeNull();
  });

  it("checks an edit as the record does: words of 1 to 2000 characters, trimmed", () => {
    const s = tellParentsPatternChange.schema;
    expect(s.safeParse({ ...CARD, words: "   " }).success).toBe(false);
    expect(s.safeParse({ ...CARD, words: "x".repeat(TELL_PARENTS_PATTERN_MAX + 1) }).success).toBe(false);
    expect(s.safeParse({ ...CARD, words: "x".repeat(TELL_PARENTS_PATTERN_MAX) }).success).toBe(true);
    expect(s.parse({ ...CARD, words: "  Aarav's English marks fell.  " }).words).toBe("Aarav's English marks fell.");
    expect(s.safeParse({ ...CARD, telling: "not-an-id" }).success).toBe(false);
  });

  it("keeps a short line of what was sent", () => {
    expect(tellParentsPatternSummary(CARD)).toBe("Told Aarav Mehta's parents what the numbers show");
    expect(tellParentsPatternSummary({ child: { id: uid(2), name: "x".repeat(400) } }).length).toBeLessThanOrEqual(300);
  });
});

describe("Approve on Mrs Sharma's Tell the parents card", () => {
  it("sends exactly the approved words, under her own sign-in, and keeps what was sent", async () => {
    const a = actions();
    const edited = { ...CARD, words: "Aarav's English marks fell in his last three tests: 52, 44, 38. Let's talk at the meeting." };
    const done = await tellParentsPatternRuntime(a).carryOut(edited, ctx);
    expect(a.send).toHaveBeenCalledTimes(1);
    expect(a.send).toHaveBeenCalledWith(db, uid(1), edited.words);
    expect(done).toEqual({
      ok: true,
      summary: "Told Aarav Mehta's parents what the numbers show",
      before: null,
      after: { telling: uid(1), words: edited.words },
      undoWith: { telling: uid(1) },
    });
  });

  it("sends Mrs Sharma's card for a child whose name is over 200 characters, as the database writes the name whole", async () => {
    // pattern_telling_record() puts students.full_name, which has no limit, into the card uncut.
    const long = { ...CARD, child: { id: uid(2), name: `Aarav ${"Mehta".repeat(49)}` } };
    expect(long.child.name.length).toBeGreaterThan(200);
    const a = actions();
    const done = await tellParentsPatternRuntime(a).carryOut(long, ctx);
    expect(a.send).toHaveBeenCalledWith(db, uid(1), ENGLISH);
    expect(done).toMatchObject({ ok: true, after: { telling: uid(1), words: ENGLISH } });
    expect((done as { summary: string }).summary.length).toBeLessThanOrEqual(300);
  });

  it("says the database's refusal in words, refuses a version that is not this card, and has no Undo", async () => {
    const refusedWith = async (refusal: Parameters<typeof tellParentsPatternRefusal>[0]) =>
      tellParentsPatternRuntime(actions({ send: vi.fn(async () => ({ ok: false as const, refusal })) })).carryOut(CARD, ctx);
    expect(await refusedWith("not_shared")).toEqual({
      ok: false,
      reason: "not_shared",
      words: "Rahat couldn't tell the parents: a test behind it is no longer shared with families.",
    });
    expect(await refusedWith("out_of_reach")).toMatchObject({ words: "Rahat couldn't tell the parents: you are no longer this child's Class teacher." });
    expect(await refusedWith("ended")).toMatchObject({ words: "Rahat couldn't tell the parents: the numbers changed since, so the line no longer holds." });
    expect(await refusedWith("try_again")).toMatchObject({ words: "Rahat couldn't tell the parents: something went wrong. Try again." });
    const a = actions();
    expect(await tellParentsPatternRuntime(a).carryOut({ ...CARD, words: "" }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(a.send).not.toHaveBeenCalled();
    expect(await tellParentsPatternRuntime(a).undo({ after: null, undoWith: null }, ctx)).toEqual({ ok: false, words: "What the parents were told can't be called back." });
  });
});
