import { describe, expect, it, vi } from "vitest";
import { JevError, type ChoiceAnswer, type Judge } from "@/lib/jev/system-one";
import { decideLevel, JEV_MIN_CONFIDENCE, LEVEL_QUESTION, levelFromSender, levelState, NOTICE_LEVELS, type NoticeForLevel, type NoticeLevel } from "./level";
import { LEVEL_BANK } from "./level-bank";

const NOTICE: NoticeForLevel = {
  title: "School closed tomorrow",
  text: "Because of the heavy rain warning, the school will stay closed tomorrow.",
  sender: "Meera Iyer, Principal",
  audience: "Parents of the whole school",
  sentOn: "2026-11-03",
  dueOn: null,
  senderUrgent: false,
  asksReply: false,
};

/** A stand-in for JEV that always gives this answer. */
function judgeSaying(choice: NoticeLevel, confidence: number): Judge & { choose: ReturnType<typeof vi.fn> } {
  return {
    choose: vi.fn(async () => ({ choice, probabilities: { urgent: 0, waiting: 0, information: 0, [choice]: 1 }, confidence, model: "jev-1.14.0" }) as ChoiceAnswer<string>),
  } as unknown as Judge & { choose: ReturnType<typeof vi.fn> };
}

describe("levelFromSender", () => {
  it("follows the sender's Urgent tick first, then a deadline or a reply asked for", () => {
    expect(levelFromSender({ senderUrgent: true, dueOn: null, asksReply: false })).toBe("urgent");
    expect(levelFromSender({ senderUrgent: true, dueOn: "2026-11-14", asksReply: true })).toBe("urgent");
    expect(levelFromSender({ senderUrgent: false, dueOn: "2026-11-14", asksReply: false })).toBe("waiting");
    expect(levelFromSender({ senderUrgent: false, dueOn: null, asksReply: true })).toBe("waiting");
    expect(levelFromSender({ senderUrgent: false, dueOn: null, asksReply: false })).toBe("information");
  });
});

describe("decideLevel", () => {
  it("uses the sender's choices while there is no JEV key", async () => {
    expect(await decideLevel({ ...NOTICE, senderUrgent: true }, null)).toEqual({
      level: "urgent",
      by: "sender",
      confidence: null,
      model: null,
      fellBack: false,
    });
  });

  it("asks JEV the one question, with the notice's fields, and takes a confident answer", async () => {
    const judge = judgeSaying("urgent", 0.9);
    expect(await decideLevel(NOTICE, judge)).toEqual({ level: "urgent", by: "jev", confidence: 0.9, model: "jev-1.14.0", fellBack: false });
    expect(judge.choose).toHaveBeenCalledWith(levelState(NOTICE), LEVEL_QUESTION);
  });

  it("weighs the words over the tick: a confident JEV can move a ticked notice to information", async () => {
    const decision = await decideLevel({ ...NOTICE, title: "Our school turns 50", senderUrgent: true }, judgeSaying("information", 0.85));
    expect(decision.level).toBe("information");
  });

  it("falls back to information below the confidence floor (decision 6a)", async () => {
    const decision = await decideLevel(NOTICE, judgeSaying("urgent", JEV_MIN_CONFIDENCE - 0.01));
    expect(decision).toMatchObject({ level: "information", by: "jev", fellBack: true });
    expect((await decideLevel(NOTICE, judgeSaying("urgent", JEV_MIN_CONFIDENCE))).level).toBe("urgent");
  });

  it("lets the sender's choices decide when JEV cannot answer: a failure is not a judgement", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const down: Judge = {
      choose: async () => {
        throw new JevError("JEV answered 529", 529, null);
      },
    };
    expect(await decideLevel({ ...NOTICE, senderUrgent: true }, down)).toMatchObject({ level: "urgent", by: "sender", fellBack: false });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("never leaves a notice that asks for a reply as only information", async () => {
    const asks = { ...NOTICE, asksReply: true };
    expect((await decideLevel(asks, judgeSaying("information", 0.95))).level).toBe("waiting");
    expect((await decideLevel(asks, judgeSaying("urgent", 0.1))).level).toBe("waiting");
    expect((await decideLevel(asks, judgeSaying("urgent", 0.95))).level).toBe("urgent");
  });
});

describe("LEVEL_QUESTION", () => {
  it("offers exactly the three levels, and names only fields the state carries", () => {
    expect(Object.keys(LEVEL_QUESTION.criteria)).toEqual([...NOTICE_LEVELS]);
    const fields = Object.keys(levelState(NOTICE));
    for (const named of LEVEL_QUESTION.instructions.match(/`([^`]+)`/g) ?? []) {
      expect(fields).toContain(named.slice(1, -1));
    }
  });
});

describe("LEVEL_BANK", () => {
  it("holds thirty notices in English and thirty in Hindi, each id once", () => {
    expect(LEVEL_BANK.filter((b) => b.lang === "en")).toHaveLength(30);
    expect(LEVEL_BANK.filter((b) => b.lang === "hi")).toHaveLength(30);
    expect(new Set(LEVEL_BANK.map((b) => b.id)).size).toBe(LEVEL_BANK.length);
  });

  it("has every level in both languages, and the Hindi ones are written in Hindi", () => {
    for (const lang of ["en", "hi"] as const) {
      for (const level of NOTICE_LEVELS) {
        expect(LEVEL_BANK.filter((b) => b.lang === lang && b.expected === level).length, `${lang} ${level}`).toBeGreaterThanOrEqual(8);
      }
    }
    for (const b of LEVEL_BANK.filter((x) => x.lang === "hi")) expect(b.notice.text, b.id).toMatch(/[ऀ-ॿ]/);
  });

  it("includes notices whose Urgent tick is wrong, so JEV is measured on the words and not the tick", () => {
    const tickedNotUrgent = LEVEL_BANK.filter((b) => b.notice.senderUrgent && b.expected !== "urgent");
    const urgentUnticked = LEVEL_BANK.filter((b) => !b.notice.senderUrgent && b.expected === "urgent");
    expect(tickedNotUrgent.length).toBeGreaterThanOrEqual(4);
    expect(urgentUnticked.length).toBeGreaterThanOrEqual(4);
  });

  it("dates every deadline on or after the day it is sent", () => {
    for (const b of LEVEL_BANK) if (b.notice.dueOn) expect(b.notice.dueOn >= b.notice.sentOn, b.id).toBe(true);
  });
});
