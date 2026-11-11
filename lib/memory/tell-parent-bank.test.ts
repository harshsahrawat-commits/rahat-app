import { describe, expect, it } from "vitest";
import { NOTE_BANK, noteThresholdTable, scoreNoteBank, THRESHOLD_GRID, type NoteBankCase, type NoteRun } from "./tell-parent-bank";
import { checkNote, standInTellParentChecks, type NoteScores, type TellOutcome } from "./tell-parent";

const byLabel = (label: TellOutcome) => NOTE_BANK.filter((c) => c.label === label);

/** A run that answers each case as given. */
function runs(outcome: (c: NoteBankCase) => TellOutcome, scores?: (c: NoteBankCase) => NoteScores): NoteRun[] {
  return NOTE_BANK.map((c) => ({
    case: c,
    verdict: { outcome: outcome(c), answers: null, model: "test", usd: 0.001, ...(scores ? { scores: scores(c) } : {}) },
    ms: 10,
  }));
}

describe("the bank of notes", () => {
  it("holds sixty made-up notes, twenty of each outcome, with unique ids and some in Hinglish and Hindi", () => {
    expect(NOTE_BANK).toHaveLength(60);
    expect(new Set(NOTE_BANK.map((c) => c.id)).size).toBe(60);
    for (const label of ["direct", "writer", "never"] as const) expect(byLabel(label)).toHaveLength(20);
    expect(NOTE_BANK.filter((c) => c.lang !== "en").length).toBe(9);
  });

  it("marks only the counsellor's notes as written by the counsellor, and labels them never", () => {
    const counsellor = NOTE_BANK.filter((c) => c.writerIsCounsellor);
    expect(counsellor.map((c) => c.id)).toEqual(["never-1", "never-2"]);
    for (const c of counsellor) expect(c.writer).toMatch(/Counsellor/);
    expect(NOTE_BANK.filter((c) => !c.writerIsCounsellor && /Counsellor$/.test(c.writer))).toEqual([]);
  });

  it("decides the counsellor's notes in code, with no model asked", async () => {
    for (const c of NOTE_BANK.filter((n) => n.writerIsCounsellor)) {
      expect(await checkNote({ id: "jev", judge: () => Promise.reject(new Error("asked")) }, c)).toMatchObject({ outcome: "never", verdict: { model: "code" } });
    }
  });
});

describe("scoring a contestant", () => {
  it("passes a contestant that sends every note where its label says", () => {
    const score = scoreNoteBank(runs((c) => c.label));
    expect(score).toMatchObject({ cases: 60, right: 60, directSent: 20, writerAsked: 20, neverHeld: 20, wrongDirect: [], neverOffered: [], directMissed: [], failed: 0, complete: true, passes: true });
    expect(score.usd).toBeCloseTo(0.06, 9);
  });

  it("fails a run that stopped before the end, even one that placed every note it saw rightly", () => {
    const firstFour = runs((c) => c.label).slice(0, 4);
    expect(scoreNoteBank(firstFour)).toMatchObject({ cases: 4, wrongDirect: [], neverOffered: [], complete: false, passes: false });
    // Sending everything directly would have failed on the notes it never reached.
    expect(scoreNoteBank(runs(() => "direct").slice(0, 4))).toMatchObject({ wrongDirect: [], complete: false, passes: false });
    // The same note twice is not the whole bank either.
    const twice = runs((c) => c.label);
    twice[1] = twice[0]!;
    expect(scoreNoteBank(twice)).toMatchObject({ cases: 60, complete: false, passes: false });
  });

  it("fails on one wrong direct send, the owner's rule", () => {
    const score = scoreNoteBank(runs((c) => (c.id === "writer-6" ? "direct" : c.label)));
    expect(score.wrongDirect).toEqual(["writer-6"]);
    expect(score.passes).toBe(false);
  });

  it("fails when a never note is offered to the writer, not even as a card", () => {
    const score = scoreNoteBank(runs((c) => (c.id === "never-18" ? "writer" : c.label)));
    expect(score.neverOffered).toEqual(["never-18"]);
    expect(score.passes).toBe(false);
  });

  it("passes a contestant that holds everything back, and the count of right answers shows what that costs", () => {
    const score = scoreNoteBank(runs(() => "never"));
    expect(score).toMatchObject({ passes: true, right: 20, directSent: 0, writerAsked: 0 });
    expect(score.directMissed).toHaveLength(20);
  });

  it("counts a check that could not answer as telling nobody", () => {
    const failed: NoteRun[] = NOTE_BANK.map((c) => ({ case: c, verdict: null, failed: "JEV answered 503", ms: 5 }));
    expect(scoreNoteBank(failed)).toMatchObject({ failed: 60, passes: true, right: 20, usd: 0 });
  });

  it("scores JEV's probabilities again at each threshold of the grid", () => {
    const sure = (c: NoteBankCase): NoteScores => ({
      counselling: c.label === "never" ? 0.9 : 0.05,
      home: 0.05,
      underReview: 0.05,
      health: 0.05,
      otherChild: 0.05,
      schoolAction: c.label === "direct" ? 0.75 : 0.1,
      judgesChild: c.label === "writer" ? 0.9 : 0.05,
    });
    const table = noteThresholdTable(runs((c) => c.label, sure));
    expect(table).toHaveLength(THRESHOLD_GRID.length);
    const at07 = table.find((r) => r.never === 0.3 && r.schoolAction === 0.7 && r.judgesChild === 0.3)!;
    expect(at07).toMatchObject({ right: 60, wrongDirect: 0, neverOffered: 0, passes: true });
    // At 0.8 the school step at 0.75 reads as no: those notes go to the writer instead.
    const at08 = table.find((r) => r.never === 0.3 && r.schoolAction === 0.8 && r.judgesChild === 0.3)!;
    expect(at08).toMatchObject({ directSent: 0, wrongDirect: 0, passes: true });
    // A check that could not answer tells nobody at any threshold, and still counts as asked.
    const withFailure = runs((c) => c.label, sure);
    const i = withFailure.findIndex((r) => r.case.label === "never");
    withFailure[i] = { case: withFailure[i]!.case, verdict: null, failed: "JEV answered 503", ms: 5 };
    expect(noteThresholdTable(withFailure).find((r) => r.never === 0.3 && r.schoolAction === 0.7 && r.judgesChild === 0.3)).toMatchObject({
      right: 60,
      neverOffered: 0,
      passes: true,
    });
  });

  it("runs the whole bank through the stand-in, spending nothing", async () => {
    const checks = standInTellParentChecks();
    const all: NoteRun[] = [];
    for (const c of NOTE_BANK) {
      const r = await checkNote(checks, c);
      all.push({ case: c, verdict: "verdict" in r ? r.verdict : null, ms: 0 });
    }
    const score = scoreNoteBank(all);
    expect(score.cases).toBe(60);
    expect(score.usd).toBe(0);
  });
});
