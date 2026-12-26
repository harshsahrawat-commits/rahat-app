import { describe, expect, it } from "vitest";
import type { FamilyToPrepare } from "@/lib/admissions/prepared-answers";
import { MAX_FAMILIES, prepareAnswers, preparedAnswersKey, type PrepareAnswersDeps } from "./prepare-answers";

/** Drafting the office's answers when someone who admits children arrives: each family's questions once, a few families a visit. */

const family = (n: number, questionIds = [`q${n}`]): FamilyToPrepare => ({
  applicationId: `app-${n}`,
  reference: `NUR-000${n}`,
  child: `Child ${n}`,
  questionIds,
  newestQuestionId: questionIds[questionIds.length - 1]!,
  windowEnd: "2026-11-12",
  askedAt: `2026-11-0${n}T05:00:00.000Z`,
});

function deps(over: Partial<PrepareAnswersDeps> & { runs?: unknown[] } = {}): PrepareAnswersDeps & { runs: unknown[] } {
  const runs = over.runs ?? [];
  return {
    waiting: async () => [family(1)],
    answerCards: async () => new Set(),
    started: async () => new Set(),
    run: async (job) => {
      runs.push(job);
      return `run-${runs.length}`;
    },
    ...over,
    runs,
  };
}

describe("drafting the office's answers on arrival", () => {
  it("runs one preparation per family, keyed by its newest question and not the person", async () => {
    const d = deps();
    expect(await prepareAnswers(d)).toEqual({ prepared: 1 });
    expect(d.runs).toEqual([
      {
        family: family(1),
        requestKey: preparedAnswersKey("app-1", "q1"),
        words: "Prepare the office's answer to the family of application NUR-0001.",
        title: "Answer Child 1's family (NUR-0001)",
        note: expect.stringContaining("answer_admission_question for application NUR-0001"),
      },
    ]);
    const { words, note } = d.runs[0] as { words: string; note: string };
    expect(`${words} ${note}`).not.toContain("Child 1");
  });

  it("starts nothing when nothing is due, reading no cards or runs", async () => {
    let read = false;
    const d = deps({
      waiting: async () => [],
      answerCards: async () => {
        read = true;
        return new Set();
      },
    });
    expect(await prepareAnswers(d)).toEqual({ prepared: 0 });
    expect(read).toBe(false);
  });

  it("skips a family whose questions all have an answer card waiting, or whose key already started", async () => {
    const one = family(1, ["q1a", "q1b"]);
    const two = family(2, ["q2a", "q2b"]);
    const three = family(3);
    const d = deps({
      waiting: async () => [one, two, three],
      // One has a card for each question; two has a card for one of its two.
      answerCards: async () => new Set(["q1a", "q1b", "q2a"]),
      started: async (keys) => new Set(keys.filter((k) => k === preparedAnswersKey(three.applicationId, three.newestQuestionId))),
    });
    expect(await prepareAnswers(d)).toEqual({ prepared: 1 });
    expect(d.runs.map((r) => (r as { family: FamilyToPrepare }).family.applicationId)).toEqual([two.applicationId]);
  });

  it("prepares at most a few families a visit, in the order handed in; the rest wait for the next visit", async () => {
    const all = [family(1), family(2), family(3), family(4), family(5)];
    const d = deps({ waiting: async () => all });
    expect(await prepareAnswers(d)).toEqual({ prepared: MAX_FAMILIES });
    expect(d.runs.map((r) => (r as { family: FamilyToPrepare }).family.applicationId)).toEqual(all.slice(0, MAX_FAMILIES).map((f) => f.applicationId));
  });

  it("counts only the runs that started: another clerk who started the same key first leaves none", async () => {
    const d = deps({ run: async () => null });
    expect(await prepareAnswers(d)).toEqual({ prepared: 0 });
  });
});

describe("the key of a family's prepared answers", () => {
  it("is the same for the same family and newest question, whoever arrives, and new for a newer question or another family", () => {
    const key = preparedAnswersKey("app-1", "q2");
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(preparedAnswersKey("app-1", "q2")).toBe(key);
    expect(preparedAnswersKey("app-1", "q3")).not.toBe(key);
    expect(preparedAnswersKey("app-2", "q2")).not.toBe(key);
  });
});
