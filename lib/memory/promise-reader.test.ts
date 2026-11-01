import { describe, expect, it, vi } from "vitest";
import { JevError, type Asker, type Reply } from "@/lib/jev/system-one";
import {
  FAR_DAYS,
  decide,
  mayHoldPromise,
  promiseQuestions,
  readForPromise,
  resolveDate,
  resolveWeekday,
  sentencesOf,
  type Sentence,
} from "./promise-reader";

// Wednesday 4 November 2026.
const WED = "2026-11-04";

type Parts = Partial<Record<"mode" | "month" | "day" | "year" | "day_anchor" | "weekday" | "week_offset", string>>;

/**
 * JEV's answers in a test: each sentence's Noul, whether a day is given (no
 * when `mode` is "none"), and each date part chosen with probability `p`.
 */
function answers(sentences: number[], parts: Parts, p = 0.95, hasDay?: number): Record<string, Reply> {
  const out: Record<string, Reply> = {};
  sentences.forEach((v, i) => (out[`sentence_${i}`] = { type: "noul", noul: v }));
  out.has_day = { type: "noul", noul: hasDay ?? (parts.mode === "none" ? 0.04 : 0.96) };
  const all = { month: "none", day: "none", year: "none", day_anchor: "none", weekday: "none", week_offset: "none", ...parts };
  if (all.mode === "none" || all.mode === undefined) all.mode = "relative";
  for (const [id, choice] of Object.entries(all)) {
    out[id] = { type: "choice", choice, probabilities: { [choice]: p, other: 1 - p }, confidence: p };
  }
  return out;
}

const FRIDAY = { mode: "relative", day_anchor: "weekday", weekday: "friday", week_offset: "none" };

describe("mayHoldPromise", () => {
  it("is true when the note names a day, in words or in numbers", () => {
    for (const note of [
      "I'll call her mother on Friday.",
      "Send the marks by 5 Nov",
      "Will check the diary tomorrow",
      "Meet the counsellor 5/11",
      "PTM slips due 5 May",
      "Call back tonight",
      "Next thurs, the science fair forms",
    ]) {
      expect(mayHoldPromise(note), note).toBe(true);
    }
  });

  it("is false when it names no day, so JEV is not asked", () => {
    for (const note of [
      "Mother asks for calls after 6 pm.",
      "Riya sat in front, out of the sun.",
      "I may call her mother",
      "Weak eyesight; wed to the front row.",
    ]) {
      expect(mayHoldPromise(note), note).toBe(false);
    }
  });
});

describe("sentencesOf", () => {
  it("splits at full stops, question and exclamation marks, and line breaks, keeping where each sits in the note", () => {
    const note = "Mrs. Sharma called about Riya.  I will send the slips by Friday!\nCheck homework e.g. maths";
    const parts = sentencesOf(note);
    expect(parts.map((s) => s.text)).toEqual([
      "Mrs. Sharma called about Riya.",
      "I will send the slips by Friday!",
      "Check homework e.g. maths",
    ]);
    for (const s of parts) expect(note.slice(s.start, s.end)).toBe(s.text);
  });

  it("does not split a time, an initial or a short month", () => {
    expect(sentencesOf("I'll call A. K. Verma at 3.30 pm on 5 Nov. about the bus.").map((s) => s.text)).toEqual([
      "I'll call A. K. Verma at 3.30 pm on 5 Nov. about the bus.",
    ]);
  });
});

describe("resolveWeekday", () => {
  it("follows the cookbook: no week said is the next one on or after today, next is the following week", () => {
    expect(resolveWeekday(WED, "friday", "none")).toBe("2026-11-06");
    expect(resolveWeekday(WED, "wednesday", "none")).toBe(WED);
    expect(resolveWeekday(WED, "monday", "none")).toBe("2026-11-09");
    expect(resolveWeekday(WED, "friday", "next")).toBe("2026-11-13");
    expect(resolveWeekday(WED, "monday", "next")).toBe("2026-11-09");
    expect(resolveWeekday(WED, "friday", "current")).toBe("2026-11-06");
  });

  it("reads 'this Monday', once this week's has passed, as the coming one", () => {
    expect(resolveWeekday(WED, "monday", "current")).toBe("2026-11-09");
    // On a Sunday, "this Friday" is the coming Friday.
    expect(resolveWeekday("2026-11-01", "friday", "current")).toBe("2026-11-06");
  });
});

describe("resolveDate", () => {
  it("turns today, tomorrow and the day after into days", () => {
    expect(resolveDate(answers([], { mode: "relative", day_anchor: "today" }), WED)).toEqual({ day: WED });
    expect(resolveDate(answers([], { mode: "relative", day_anchor: "tomorrow" }), WED)).toEqual({ day: "2026-11-05" });
    expect(resolveDate(answers([], { mode: "relative", day_anchor: "day_after" }), WED)).toEqual({ day: "2026-11-06" });
    expect(resolveDate(answers([], FRIDAY), WED)).toEqual({ day: "2026-11-06" });
  });

  it("puts a calendar date with no year in this year, or next year when this year's is well past", () => {
    expect(resolveDate(answers([], { mode: "absolute", month: "november", day: "5" }), WED)).toEqual({ day: "2026-11-05" });
    expect(resolveDate(answers([], { mode: "absolute", month: "january", day: "15" }), "2026-12-20")).toEqual({ day: "2027-01-15" });
    // A few weeks ago stays this year (and is then a day gone by).
    expect(resolveDate(answers([], { mode: "absolute", month: "october", day: "20" }), WED)).toEqual({ day: "2026-10-20" });
    expect(resolveDate(answers([], { mode: "absolute", month: "january", day: "5", year: "2027" }), WED)).toEqual({ day: "2027-01-05" });
  });

  it("adds nothing for a day that is not a real day, a year off the list, or no day at all", () => {
    expect(resolveDate(answers([], { mode: "absolute", month: "february", day: "30" }), WED)).toEqual({ why: "date_unreadable" });
    expect(resolveDate(answers([], { mode: "absolute", month: "november", day: "none" }), WED)).toEqual({ why: "date_unreadable" });
    expect(resolveDate(answers([], { mode: "absolute", month: "may", day: "5", year: "out_of_range" }), WED)).toEqual({
      why: "date_out_of_range",
    });
    expect(resolveDate(answers([], { mode: "relative", day_anchor: "weekday", weekday: "none" }), WED)).toEqual({ why: "date_unreadable" });
    expect(resolveDate(answers([], { mode: "none" }), WED)).toEqual({ why: "no_date" });
  });

  it("adds nothing when JEV says no day is given, or does not settle whether one is", () => {
    expect(resolveDate(answers([], FRIDAY, 0.95, 0.1), WED)).toEqual({ why: "no_date" });
    expect(resolveDate(answers([], FRIDAY, 0.95, 0.5), WED)).toEqual({ why: "date_unsettled" });
    expect(resolveDate(answers([], FRIDAY, 0.95, 0.7), WED)).toEqual({ why: "date_unsettled" });
  });

  it("adds nothing when JEV did not settle a part the day needs", () => {
    expect(resolveDate(answers([], FRIDAY, 0.6), WED)).toEqual({ why: "date_unsettled" });
    const weakDay = { ...answers([], { mode: "absolute", month: "november", day: "5" }) };
    weakDay.day = { type: "choice", choice: "5", probabilities: { "5": 0.5, "6": 0.5 }, confidence: 0 };
    expect(resolveDate(weakDay, WED)).toEqual({ why: "date_unsettled" });
  });
});

describe("decide, the truth table", () => {
  const note = "Riya was absent on Monday. I will call her mother on Friday. She seemed tired.";
  const sentences: Sentence[] = sentencesOf(note);

  it("a promise: the sentence word for word, and the day it is due", () => {
    expect(decide(note, sentences, answers([0.05, 0.95, 0.1], FRIDAY), WED)).toEqual({
      kind: "promise",
      body: "I will call her mother on Friday.",
      dueOn: "2026-11-06",
    });
  });

  it("two promise sentences: the words from the first to the last, as written", () => {
    const two = "I'll call her mother. I'll do it by Friday.";
    expect(decide(two, sentencesOf(two), answers([0.9, 0.8], FRIDAY), WED)).toEqual({ kind: "promise", body: two, dueOn: "2026-11-06" });
  });

  it("no promise, or one JEV did not settle, adds nothing", () => {
    expect(decide(note, sentences, answers([0.05, 0.1, 0.02], FRIDAY), WED)).toEqual({ kind: "none", why: "no_promise" });
    expect(decide(note, sentences, answers([0.05, 0.6, 0.02], FRIDAY), WED)).toEqual({ kind: "none", why: "unsettled" });
    // Exactly at the threshold is not above it.
    expect(decide(note, sentences, answers([0.05, 0.7, 0.02], FRIDAY), WED)).toEqual({ kind: "none", why: "unsettled" });
  });

  it("a promise with no day, a day gone by or one more than a year away adds nothing", () => {
    expect(decide(note, sentences, answers([0, 0.95, 0], { mode: "none" }), WED)).toEqual({ kind: "none", why: "no_date" });
    expect(decide(note, sentences, answers([0, 0.95, 0], { mode: "absolute", month: "october", day: "20" }), WED)).toEqual({
      kind: "none",
      why: "date_past",
    });
    expect(decide(note, sentences, answers([0, 0.95, 0], { mode: "absolute", month: "december", day: "1", year: "2027" }), WED)).toEqual({
      kind: "none",
      why: "date_far",
    });
    expect(FAR_DAYS).toBe(366);
  });
});

describe("promiseQuestions", () => {
  it("asks one Noul per sentence, naming it, and the seven date parts with every option", () => {
    const q = promiseQuestions(sentencesOf("I'll call. Mother is away."), WED);
    expect(Object.keys(q)).toEqual(["sentence_0", "sentence_1", "has_day", "mode", "month", "day", "year", "day_anchor", "weekday", "week_offset"]);
    expect(q.has_day).toMatchObject({ type: "noul" });
    expect(Object.keys((q.mode as { criteria: Record<string, unknown> }).criteria)).toEqual(["absolute", "relative"]);
    expect(q.sentence_1).toMatchObject({ type: "noul" });
    expect(q.sentence_1!.instructions).toContain('"Mother is away."');
    const opts = (id: string) => Object.keys((q[id] as { criteria: Record<string, unknown> }).criteria);
    expect(opts("month")).toHaveLength(13);
    expect(opts("day")).toHaveLength(32);
    expect(opts("year")).toEqual(["2026", "2027", "out_of_range", "none"]);
    expect(opts("weekday")).toEqual(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "none"]);
  });
});

describe("readForPromise", () => {
  const asker = (reply: () => Promise<{ answers: Record<string, Reply>; model: string; requestId: string | null }>) =>
    ({ ask: vi.fn(reply) }) as unknown as Asker & { ask: ReturnType<typeof vi.fn> };

  it("asks nothing about a note that names no day", async () => {
    const jev = asker(async () => ({ answers: {}, model: "jev-1.14.0", requestId: null }));
    expect(await readForPromise(jev, "Mother asks for calls after 6 pm.", WED)).toEqual({
      kind: "none",
      why: "no_date_word",
      model: null,
      requestId: null,
    });
    expect(jev.ask).not.toHaveBeenCalled();
  });

  it("asks once about the note and answers with the truth table, the model and the request", async () => {
    const note = "I will call her mother on Friday.";
    const jev = asker(async () => ({ answers: answers([0.97], FRIDAY), model: "jev-1.14.0", requestId: "req-1" }));
    expect(await readForPromise(jev, note, WED)).toEqual({
      kind: "promise",
      body: note,
      dueOn: "2026-11-06",
      model: "jev-1.14.0",
      requestId: "req-1",
    });
    expect(jev.ask).toHaveBeenCalledTimes(1);
    expect(jev.ask.mock.calls[0]![0]).toEqual({ note });
  });

  it("sends the writer's post and duties beside the note when given, and points each sentence's question at them", async () => {
    const note = "Send 4-A's marks to the office by Friday.";
    const writer = { post: "PRT", responsibilities: ["Class teacher of 4-A"] };
    const jev = asker(async () => ({ answers: answers([0.9], FRIDAY), model: "jev-1.14.0", requestId: null }));
    await readForPromise(jev, note, WED, writer);
    const [state, questions] = jev.ask.mock.calls[0]! as [Record<string, unknown>, Record<string, { instructions: string }>];
    expect(state).toEqual({ note, writer });
    expect(questions.sentence_0!.instructions).toContain("described in `writer`");
    expect(promiseQuestions(sentencesOf(note), WED).sentence_0!.instructions).not.toContain("`writer`");
  });

  it("lets JEV's failure through, so it is never read as no promise", async () => {
    const jev = asker(async () => {
      throw new JevError("JEV answered 503", 503, null);
    });
    await expect(readForPromise(jev, "I will call on Friday.", WED)).rejects.toBeInstanceOf(JevError);
  });
});
