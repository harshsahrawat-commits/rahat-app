import { describe, expect, it, vi } from "vitest";
import { JevError, type Asker, type Reply } from "@/lib/jev/system-one";
import {
  FAR_DAYS,
  daysInSentences,
  decide,
  findDayPhrases,
  mayHoldPromise,
  promiseQuestions,
  readForPromise,
  resolveDay,
  resolveWeekday,
  sentencesOf,
} from "./promise-reader";

// Wednesday 4 November 2026.
const WED = "2026-11-04";

/**
 * JEV's answers in a test: each sentence's "will do something" Noul, each
 * named day's "still to happen" Noul, and each sentence's "to-do" Noul (no,
 * unless given).
 */
function answers(sentences: number[], days: number[] = [], todos: number[] = []): Record<string, Reply> {
  const out: Record<string, Reply> = {};
  sentences.forEach((v, i) => {
    out[`sentence_${i}`] = { type: "noul", noul: v };
    out[`todo_${i}`] = { type: "noul", noul: todos[i] ?? 0.05 };
  });
  days.forEach((v, n) => (out[`day_${n}`] = { type: "noul", noul: v }));
  return out;
}

/** The days a note names, as the reader resolves them on a given day. */
const daysIn = (note: string, today = WED) => findDayPhrases(note).map((d) => [d.text, resolveDay(d.spec, today)]);

describe("findDayPhrases and resolveDay: the days a note names, read in code", () => {
  it("reads today, tonight, tomorrow and the day after", () => {
    expect(daysIn("Call back tonight")).toEqual([["tonight", WED]]);
    expect(daysIn("Will check the diary today")).toEqual([["today", WED]]);
    expect(daysIn("Zoya: I'll call mom tmrw")).toEqual([["tmrw", "2026-11-05"]]);
    expect(daysIn("I'll speak to him the day after tomorrow.")).toEqual([["day after tomorrow", "2026-11-06"]]);
  });

  it("reads weekdays and their short forms, with this, next and coming", () => {
    expect(daysIn("I'll call her mother on Friday.")).toEqual([["Friday", "2026-11-06"]]);
    expect(daysIn("Next Thurs: collect the money")).toEqual([["Next Thurs", "2026-11-12"]]);
    expect(daysIn("This Friday I'll hand over the books")).toEqual([["This Friday", "2026-11-06"]]);
    expect(daysIn("Check the logs next Monday")).toEqual([["next Monday", "2026-11-09"]]);
    expect(daysIn("Meet her on Tues")).toEqual([["Tues", "2026-11-10"]]);
    expect(daysIn("See the coach coming Monday")).toEqual([["coming Monday", "2026-11-09"]]);
    expect(daysIn("Hand in the forms Friday next week")).toEqual([["Friday next week", "2026-11-13"]]);
  });

  it("reads calendar dates in words, with or without a year", () => {
    expect(daysIn("Send the marks by 5 Nov")).toEqual([["5 Nov", "2026-11-05"]]);
    expect(daysIn("by 12th November.")).toEqual([["12th November", "2026-11-12"]]);
    expect(daysIn("on the 6th of November")).toEqual([["6th of November", "2026-11-06"]]);
    expect(daysIn("by Nov 6.")).toEqual([["Nov 6", "2026-11-06"]]);
    expect(daysIn("on November 20th, 2026")).toEqual([["November 20th, 2026", "2026-11-20"]]);
    expect(daysIn("send it on 5 Dec 2027")).toEqual([["5 Dec 2027", "2027-12-05"]]);
    expect(daysIn("PTM slips due 5 May")).toEqual([["5 May", "2027-05-05"]]);
  });

  it("reads dates in numbers day first, as in India", () => {
    expect(daysIn("Will give 7-B a test on 9/11.")).toEqual([["9/11", "2026-11-09"]]);
    expect(daysIn("Return the copies on 12/11")).toEqual([["12/11", "2026-11-12"]]);
    expect(daysIn("Remind them on 06/11/2026.")).toEqual([["06/11/2026", "2026-11-06"]]);
    expect(daysIn("Meeting on 6-11-26 and 7.11.2026")).toEqual([
      ["6-11-26", "2026-11-06"],
      ["7.11.2026", "2026-11-07"],
    ]);
  });

  it("puts a date with no year in this year, or next year when this year's is more than a month gone", () => {
    expect(daysIn("on 2 November")).toEqual([["2 November", "2026-11-02"]]);
    expect(daysIn("on 20 October")).toEqual([["20 October", "2026-10-20"]]);
    expect(daysIn("by 15 Jan", "2026-12-20")).toEqual([["15 Jan", "2027-01-15"]]);
  });

  it("gives no day for a date that is not a real one", () => {
    expect(daysIn("on 31/2")).toEqual([["31/2", null]]);
    expect(findDayPhrases("on 13/13 or 0/5")).toEqual([]);
  });

  it("does not mistake everyday words, times, ranges or Sections for days", () => {
    for (const note of [
      "Mother asks for calls after 6 pm.",
      "Riya sat in front, out of the sun.",
      "I may call her mother",
      "Weak eyesight; wed to the front row.",
      "Meet 7-8 parents of 4-A at 3.30 pm",
      "Marks for the junior novel project were decided by the monitor",
      "Class 8-B and 10-C",
    ]) {
      expect(findDayPhrases(note), note).toEqual([]);
      expect(mayHoldPromise(note), note).toBe(false);
    }
  });

  it("reads 'day after tomorrow' as one day, not also as tomorrow", () => {
    expect(findDayPhrases("the day after tmrw")).toHaveLength(1);
  });
});

describe("resolveWeekday", () => {
  it("reads no week as the next one on or after today, and next as the following week", () => {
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

  it("does not split a time, an initial or a short month inside a sentence", () => {
    expect(sentencesOf("I'll call A. K. Verma at 3.30 pm on 5 Nov. about the bus.").map((s) => s.text)).toEqual([
      "I'll call A. K. Verma at 3.30 pm on 5 Nov. about the bus.",
    ]);
  });

  it("splits after a short month or weekday when a new sentence starts, but never after a title", () => {
    expect(sentencesOf("Lab test is on 11 Nov. Set the paper by 9 Nov.").map((s) => s.text)).toEqual([
      "Lab test is on 11 Nov.",
      "Set the paper by 9 Nov.",
    ]);
    expect(sentencesOf("Absent on Mon. Call home on Fri. Mrs. Rao agreed.").map((s) => s.text)).toEqual([
      "Absent on Mon.",
      "Call home on Fri.",
      "Mrs. Rao agreed.",
    ]);
  });
});

describe("decide, the truth table", () => {
  const note = "Riya was absent on Monday. I will call her mother on Friday. She seemed tired.";
  const sentences = sentencesOf(note);
  const days = daysInSentences(sentences, findDayPhrases(note));

  it("knows which sentence each day sits in", () => {
    expect(days.map((d) => [d.text, d.sentence])).toEqual([
      ["Monday", 0],
      ["Friday", 1],
    ]);
  });

  it("a promise: the sentence word for word, and the day it is due", () => {
    expect(decide(note, sentences, days, answers([0.05, 0.95, 0.1], [0.05, 0.95]), WED)).toEqual({
      kind: "promise",
      body: "I will call her mother on Friday.",
      dueOn: "2026-11-06",
    });
  });

  it("reads only the days inside the promise, so Monday's absence does not count", () => {
    // Even were JEV unsure about Monday, it sits outside the promise sentence.
    expect(decide(note, sentences, days, answers([0.05, 0.95, 0.1], [0.5, 0.95]), WED)).toMatchObject({ kind: "promise", dueOn: "2026-11-06" });
  });

  it("two promise sentences: the words from the first to the last, as written", () => {
    const two = "I'll call her mother. I'll do it by Friday.";
    const s = sentencesOf(two);
    expect(decide(two, s, daysInSentences(s, findDayPhrases(two)), answers([0.9, 0.8], [0.9]), WED)).toEqual({
      kind: "promise",
      body: two,
      dueOn: "2026-11-06",
    });
  });

  it("a to-do in the writer's own note is their promise, though it does not say who will do it", () => {
    const todo = "Ishaan's mother asked for his marks. Send 4-A's marks to the office by Friday.";
    const s = sentencesOf(todo);
    const d = daysInSentences(s, findDayPhrases(todo));
    expect(decide(todo, s, d, answers([0.05, 0.2], [0.95], [0.02, 0.9]), WED)).toEqual({
      kind: "promise",
      body: "Send 4-A's marks to the office by Friday.",
      dueOn: "2026-11-06",
    });
    // Unsure whether it is a to-do, and not saying the writer will do it: nothing.
    expect(decide(todo, s, d, answers([0.05, 0.2], [0.95], [0.02, 0.5]), WED)).toEqual({ kind: "none", why: "unsettled" });
    // Neither: no promise.
    expect(decide(todo, s, d, answers([0.05, 0.2], [0.95], [0.02, 0.1]), WED)).toEqual({ kind: "none", why: "no_promise" });
  });

  it("no promise, or one JEV did not settle, adds nothing", () => {
    expect(decide(note, sentences, days, answers([0.05, 0.1, 0.02], [0.05, 0.95]), WED)).toEqual({ kind: "none", why: "no_promise" });
    expect(decide(note, sentences, days, answers([0.05, 0.6, 0.02], [0.05, 0.95]), WED)).toEqual({ kind: "none", why: "unsettled" });
    // Exactly at the threshold is not above it.
    expect(decide(note, sentences, days, answers([0.05, 0.7, 0.02], [0.05, 0.95]), WED)).toEqual({ kind: "none", why: "unsettled" });
  });

  it("a day gone by in the promise sentence is not the day it is due; the other day is", () => {
    const one = "Rang her father on Monday; will ring again on Thursday.";
    const s = sentencesOf(one);
    const d = daysInSentences(s, findDayPhrases(one));
    expect(decide(one, s, d, answers([0.9], [0.05, 0.95]), WED)).toEqual({ kind: "promise", body: one, dueOn: "2026-11-05" });
    // Only a day gone by: no day for the promise.
    const soon = "Spoke to her mother on Tuesday and will call again soon.";
    const s2 = sentencesOf(soon);
    expect(decide(soon, s2, daysInSentences(s2, findDayPhrases(soon)), answers([0.9], [0.1]), WED)).toEqual({ kind: "none", why: "no_date" });
  });

  it("adds nothing when JEV is unsure whether a day is still to come, or the promise names two days", () => {
    const one = "I will call her on Monday or Friday.";
    const s = sentencesOf(one);
    const d = daysInSentences(s, findDayPhrases(one));
    expect(decide(one, s, d, answers([0.9], [0.95, 0.5]), WED)).toEqual({ kind: "none", why: "date_unsettled" });
    expect(decide(one, s, d, answers([0.9], [0.95, 0.95]), WED)).toEqual({ kind: "none", why: "two_days" });
  });

  it("a promise naming no day, a day gone by, one more than a year away or one that is not real adds nothing", () => {
    const noDay = "I'll call her mother. Sports day was on Friday.";
    const s = sentencesOf(noDay);
    expect(decide(noDay, s, daysInSentences(s, findDayPhrases(noDay)), answers([0.95, 0.05], [0.1]), WED)).toEqual({
      kind: "none",
      why: "no_date",
    });
    const read = (text: string) => {
      const ss = sentencesOf(text);
      return decide(text, ss, daysInSentences(ss, findDayPhrases(text)), answers([0.95], [0.95]), WED);
    };
    expect(read("I'll call his father on 2 November.")).toEqual({ kind: "none", why: "date_past" });
    expect(read("I'll send the circular on 5 Dec 2027.")).toEqual({ kind: "none", why: "date_far" });
    expect(read("I'll send it on 31/2.")).toEqual({ kind: "none", why: "date_unreadable" });
    expect(FAR_DAYS).toBe(366);
  });
});

describe("promiseQuestions", () => {
  it("asks two Nouls per sentence and one per day named, each quoting its sentence, and no Choice", () => {
    const note = "Mother called on Monday. I'll call back tomorrow.";
    const s = sentencesOf(note);
    const q = promiseQuestions(s, daysInSentences(s, findDayPhrases(note)));
    expect(Object.keys(q)).toEqual(["sentence_0", "todo_0", "sentence_1", "todo_1", "day_0", "day_1"]);
    expect(Object.values(q).every((x) => x.type === "noul")).toBe(true);
    expect(q.sentence_1!.instructions).toContain('"I\'ll call back tomorrow."');
    expect(q.todo_1!.instructions).toContain("to-do list");
    expect(q.todo_1!.instructions).toContain('"I\'ll call back tomorrow."');
    expect(q.day_0!.instructions).toContain('"Mother called on Monday."');
    expect(q.day_0!.instructions).toContain('"Monday"');
    expect(q.day_1!.instructions).toContain('"tomorrow"');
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
    const jev = asker(async () => ({ answers: answers([0.97], [0.96]), model: "jev-1.14.0", requestId: "req-1" }));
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
    const jev = asker(async () => ({ answers: answers([0.9], [0.9]), model: "jev-1.14.0", requestId: null }));
    await readForPromise(jev, note, WED, writer);
    const [state, questions] = jev.ask.mock.calls[0]! as [Record<string, unknown>, Record<string, { instructions: string }>];
    expect(state).toEqual({ note, writer });
    expect(questions.sentence_0!.instructions).toContain("described in `writer`");
    expect(promiseQuestions(sentencesOf(note), []).sentence_0!.instructions).not.toContain("`writer`");
  });

  it("lets JEV's failure through, so it is never read as no promise", async () => {
    const jev = asker(async () => {
      throw new JevError("JEV answered 503", 503, null);
    });
    await expect(readForPromise(jev, "I will call on Friday.", WED)).rejects.toBeInstanceOf(JevError);
  });
});
