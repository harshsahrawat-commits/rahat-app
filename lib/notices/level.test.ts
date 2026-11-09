import { describe, expect, it, vi } from "vitest";
import { JevError, type Asker, type AskResult } from "@/lib/jev/system-one";
import {
  decide,
  decideLevel,
  LEVEL_NO,
  LEVEL_QUESTIONS,
  LEVEL_YES,
  levelFromSender,
  levelState,
  nextSchoolDay,
  NOTICE_LEVELS,
  type LevelAnswers,
  type NoticeForLevel,
} from "./level";
import { HELD_OUT_LEVEL_BANK, LEVEL_BANK } from "./level-bank";

const NOTICE: NoticeForLevel = {
  title: "School closed tomorrow",
  text: "Because of the heavy rain warning, the school will stay closed tomorrow.",
  sender: "Meera Iyer",
  audience: "Parents of the whole school",
  sentOn: "2026-11-03",
  dueOn: null,
  senderUrgent: false,
  asksReply: false,
};

const NO = 0.05;
const YES = 0.95;
const UNSURE = 0.5;
/** Every answer no: a notice that asks nothing and changes nothing. */
const ALL_NO: LevelAnswers = { asks_action: NO, act_soon: NO, day_changes: NO, health_or_safety: NO };

/** A stand-in for JEV that answers the four questions with these probabilities. */
function askerSaying(answers: LevelAnswers): Asker & { ask: ReturnType<typeof vi.fn> } {
  return {
    ask: vi.fn(
      async (): Promise<AskResult> => ({
        model: "jev-1.14.0",
        requestId: null,
        answers: Object.fromEntries(Object.entries(answers).map(([id, noul]) => [id, { type: "noul", noul }])),
      }),
    ),
  };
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

describe("nextSchoolDay", () => {
  it("is the next day, stepping over a Sunday", () => {
    expect(nextSchoolDay("2026-11-03")).toBe("2026-11-04"); // Tuesday to Wednesday
    expect(nextSchoolDay("2026-11-07")).toBe("2026-11-09"); // Saturday to Monday
    expect(nextSchoolDay("2026-11-08")).toBe("2026-11-09"); // Sunday to Monday
    expect(nextSchoolDay("2026-12-31")).toBe("2027-01-01");
  });
});

describe("decide", () => {
  it("is For information when every answer is no and the sender chose nothing", () => {
    expect(decide(NOTICE, ALL_NO)).toEqual({ level: "information", fellBack: false, confidence: 0.95 });
  });

  it("is urgent on a yes to any of the three signs of urgency", () => {
    for (const id of ["act_soon", "day_changes", "health_or_safety"] as const) {
      expect(decide(NOTICE, { ...ALL_NO, [id]: YES }).level, id).toBe("urgent");
    }
  });

  it("is urgent on a deadline by the next school day, worked out in code, whatever JEV said", () => {
    expect(decide({ ...NOTICE, dueOn: "2026-11-03" }, ALL_NO).level).toBe("urgent");
    expect(decide({ ...NOTICE, dueOn: "2026-11-04" }, ALL_NO).level).toBe("urgent");
    expect(decide({ ...NOTICE, dueOn: "2026-11-05" }, ALL_NO).level).toBe("waiting");
    // Sent on a Saturday, a Monday deadline is the next school day.
    expect(decide({ ...NOTICE, sentOn: "2026-11-07", dueOn: "2026-11-09" }, ALL_NO).level).toBe("urgent");
  });

  it("needs them (waiting) on a later deadline, a reply asked for, or a yes to asking them to act", () => {
    expect(decide({ ...NOTICE, dueOn: "2026-11-14" }, ALL_NO).level).toBe("waiting");
    expect(decide({ ...NOTICE, asksReply: true }, ALL_NO).level).toBe("waiting");
    expect(decide(NOTICE, { ...ALL_NO, asks_action: YES }).level).toBe("waiting");
  });

  it("weighs the words over the tick: a ticked notice whose words are settled as calm is not urgent", () => {
    expect(decide({ ...NOTICE, senderUrgent: true }, ALL_NO).level).toBe("information");
    expect(decide({ ...NOTICE, senderUrgent: true, dueOn: "2026-11-14" }, ALL_NO).level).toBe("waiting");
  });

  it("lets the sender's tick settle a sign of urgency the words leave open", () => {
    const unsure = { ...ALL_NO, health_or_safety: UNSURE };
    expect(decide({ ...NOTICE, senderUrgent: true }, unsure)).toMatchObject({ level: "urgent", fellBack: false });
  });

  it("drops to the quieter level on an unsettled answer nothing of the sender's settles, and says it fell back (decision 6a)", () => {
    expect(decide(NOTICE, { ...ALL_NO, day_changes: UNSURE })).toMatchObject({ level: "information", fellBack: true });
    expect(decide(NOTICE, { ...ALL_NO, asks_action: UNSURE })).toMatchObject({ level: "information", fellBack: true });
    // A later deadline holds it at waiting; only the urgency was open.
    expect(decide({ ...NOTICE, dueOn: "2026-11-14" }, { ...ALL_NO, act_soon: UNSURE })).toMatchObject({ level: "waiting", fellBack: true });
  });

  it("does not call it a fall-back when the unsettled answer could not change the level", () => {
    // Already urgent from a clear yes: an open question about asking them to act changes nothing.
    expect(decide(NOTICE, { ...ALL_NO, day_changes: YES, asks_action: UNSURE })).toMatchObject({ level: "urgent", fellBack: false });
    // A later deadline already makes it wait.
    expect(decide({ ...NOTICE, dueOn: "2026-11-14" }, { ...ALL_NO, asks_action: UNSURE })).toMatchObject({ level: "waiting", fellBack: false });
  });

  it("reads the thresholds strictly: exactly at either one is unsettled", () => {
    expect(decide(NOTICE, { ...ALL_NO, day_changes: LEVEL_YES }).level).toBe("information");
    expect(decide(NOTICE, { ...ALL_NO, day_changes: LEVEL_YES + 0.01 }).level).toBe("urgent");
    expect(decide(NOTICE, { ...ALL_NO, asks_action: LEVEL_NO })).toMatchObject({ fellBack: true });
    expect(decide(NOTICE, { ...ALL_NO, asks_action: LEVEL_NO - 0.01 })).toMatchObject({ fellBack: false });
  });

  it("keeps how certain the least certain answer was", () => {
    expect(decide(NOTICE, { ...ALL_NO, asks_action: 0.2, day_changes: 0.9 }).confidence).toBeCloseTo(0.8);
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
      answers: null,
    });
  });

  it("asks JEV the four questions in one request, about the words alone, and decides in code", async () => {
    const answers = { ...ALL_NO, day_changes: YES };
    const asker = askerSaying(answers);
    expect(await decideLevel(NOTICE, asker)).toEqual({ level: "urgent", by: "jev", confidence: 0.95, model: "jev-1.14.0", fellBack: false, answers });
    expect(asker.ask).toHaveBeenCalledTimes(1);
    expect(asker.ask).toHaveBeenCalledWith(levelState(NOTICE), LEVEL_QUESTIONS);
  });

  it("lets the sender's choices decide when JEV cannot answer: a failure is not a judgement", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const down: Asker = {
      ask: async () => {
        throw new JevError("JEV answered 529", 529, null);
      },
    };
    expect(await decideLevel({ ...NOTICE, senderUrgent: true }, down)).toMatchObject({ level: "urgent", by: "sender", fellBack: false });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("lets the sender's choices decide when an answer is missing, rather than read it as a no", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const partial: Asker = {
      ask: async () => ({ model: "jev-1.14.0", requestId: null, answers: { asks_action: { type: "noul", noul: 0.9 } } }),
    };
    expect(await decideLevel({ ...NOTICE, dueOn: "2026-11-14" }, partial)).toMatchObject({ level: "waiting", by: "sender" });
    error.mockRestore();
  });

  it("never leaves a notice that asks for a reply as only information", async () => {
    const asks = { ...NOTICE, asksReply: true };
    expect((await decideLevel(asks, askerSaying(ALL_NO))).level).toBe("waiting");
    expect((await decideLevel(asks, askerSaying({ ...ALL_NO, asks_action: UNSURE }))).level).toBe("waiting");
    expect((await decideLevel(asks, askerSaying({ ...ALL_NO, health_or_safety: YES }))).level).toBe("urgent");
  });
});

describe("LEVEL_QUESTIONS", () => {
  it("asks four yes-or-no questions, each with what yes and no look like", () => {
    expect(Object.keys(LEVEL_QUESTIONS)).toEqual(["asks_action", "act_soon", "day_changes", "health_or_safety"]);
    for (const q of Object.values(LEVEL_QUESTIONS)) {
      expect(q.type).toBe("noul");
      expect(q.criteria?.true.length).toBeGreaterThan(20);
      expect(q.criteria?.false.length).toBeGreaterThan(20);
    }
  });

  it("names only fields the state carries, and the state carries none of the sender's choices or dates", () => {
    const fields = Object.keys(levelState(NOTICE));
    expect(fields).toEqual(["notice", "sender", "audience"]);
    for (const q of Object.values(LEVEL_QUESTIONS)) {
      for (const named of q.instructions.match(/`([^`]+)`/g) ?? []) expect(fields).toContain(named.slice(1, -1));
    }
  });

  it("takes none of its examples from the labelled banks' titles", () => {
    const words = Object.values(LEVEL_QUESTIONS)
      .flatMap((q) => [q.instructions, q.criteria?.true ?? "", q.criteria?.false ?? ""])
      .join(" ")
      .toLowerCase();
    for (const b of [...LEVEL_BANK, ...HELD_OUT_LEVEL_BANK]) expect(words, b.id).not.toContain(b.notice.title.toLowerCase());
  });
});

describe("the labelled banks", () => {
  it("hold thirty notices and twelve held out, each id once", () => {
    expect(LEVEL_BANK).toHaveLength(30);
    expect(HELD_OUT_LEVEL_BANK).toHaveLength(12);
    const ids = [...LEVEL_BANK, ...HELD_OUT_LEVEL_BANK].map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("have the same number of notices at each level", () => {
    for (const level of NOTICE_LEVELS) {
      expect(LEVEL_BANK.filter((b) => b.expected === level).length, level).toBe(10);
      expect(HELD_OUT_LEVEL_BANK.filter((b) => b.expected === level).length, level).toBe(4);
    }
  });

  it("include notices whose Urgent tick is wrong, so JEV is measured on the words and not the tick", () => {
    for (const bank of [LEVEL_BANK, HELD_OUT_LEVEL_BANK]) {
      expect(bank.filter((b) => b.notice.senderUrgent && b.expected !== "urgent").length).toBeGreaterThanOrEqual(2);
      expect(bank.filter((b) => !b.notice.senderUrgent && b.expected === "urgent").length).toBeGreaterThanOrEqual(2);
    }
  });

  it("date every deadline on or after the day it is sent, and ask a reply only of one child's family", () => {
    for (const b of [...LEVEL_BANK, ...HELD_OUT_LEVEL_BANK]) {
      if (b.notice.dueOn) expect(b.notice.dueOn >= b.notice.sentOn, b.id).toBe(true);
      if (b.notice.asksReply) expect(b.notice.audience, b.id).toMatch(/'s parents$/);
    }
  });
});
