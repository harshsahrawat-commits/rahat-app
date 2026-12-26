import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MARK_PARTS,
  SECOND_SHEET,
  TRIAL,
  normalWords,
  latestResults,
  passesBars,
  rupees,
  savedMarks,
  scoreMarkLine,
  scoreWordsLine,
  scriptNames,
  speakersOnSheet,
  trialSheetNamed,
  summariseSetup,
  trialReport,
  wordErrors,
  type TrialResult,
} from "./trial";

const line = (id: string) => TRIAL.lines.find((l) => l.id === id)!;

describe("the trial's scripts", () => {
  it("has each line once, in a known part, and the forty children of 8-B", () => {
    const ids = TRIAL.lines.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of TRIAL.lines) expect(Object.keys(TRIAL.parts)).toContain(l.part);
    expect(TRIAL.sheet.children).toHaveLength(40);
    expect(TRIAL.sheet.maxMarks).toBe(50);
  });

  it("reads every mark line, as written, into exactly the marks it expects", () => {
    // The scripts and the reader agree: a perfect transcript scores perfectly, with nothing on the wrong child.
    for (const l of TRIAL.lines.filter((x) => MARK_PARTS.has(x.part))) {
      const score = scoreMarkLine(l, l.text);
      expect({ id: l.id, right: score.right, missed: score.missed, wrongNumber: score.wrongNumber, wrongChild: score.wrongChild }).toEqual({
        id: l.id,
        right: l.expect!.length,
        missed: [],
        wrongNumber: [],
        wrongChild: [],
      });
    }
  });

  it("has a second sheet of forty other made-up children, none of the first sheet's, read in the same sixteen lines, forty marks in its mark list", () => {
    expect(SECOND_SHEET.sheet.children).toHaveLength(40);
    expect(SECOND_SHEET.sheet.maxMarks).toBe(50);
    expect(SECOND_SHEET.sheet.children.map((c) => c.roll)).toEqual(Array.from({ length: 40 }, (_, i) => String(i + 1)));
    const first = new Set(TRIAL.sheet.children.map((c) => c.name));
    expect(SECOND_SHEET.sheet.children.filter((c) => first.has(c.name))).toEqual([]);
    expect(SECOND_SHEET.lines.map((l) => l.part)).toEqual([...Array(8).fill("marks"), ...Array(8).fill("hard")]);
    expect(SECOND_SHEET.lines.filter((l) => l.part === "marks").reduce((n, l) => n + l.expect!.length, 0)).toBe(40);
    // The same hard cases as the first sheet: two first names alike, two surnames alike, a roll, over the maximum, an undo,
    // the surname first, a correction and roll order.
    expect(SECOND_SHEET.lines.filter((l) => l.part === "hard").map((l) => l.id)).toEqual(TRIAL.lines.filter((l) => l.part === "hard").map((l) => l.id));
  });

  // The fresh test asks whether the name rules hold for a school they were never tuned on, so no word of a second-sheet
  // name may stand anywhere in the speech code, its word lists, its tests or the first sheet (the builder's check of the
  // recording page, 22 December 2026: Karma, Tsering and Dash sat in the lists of everyday words that are names, and
  // Reddy, Gill and Joshi among the names the tests already use).
  it("has no name on the second sheet that shares a word with a name or word Rahat's speech code, its tests or the first sheet already use", () => {
    const here = join(process.cwd(), "lib/speech");
    const files = (readdirSync(here, { recursive: true }) as string[]).filter((f) => /\.(ts|json)$/.test(f) && !f.endsWith("scripts-2.json"));
    const known = files.map((f) => readFileSync(join(here, f), "utf8").toLowerCase()).join("\n");
    const words = SECOND_SHEET.sheet.children.flatMap((c) => c.name.toLowerCase().match(/[a-z]+/g) ?? []);
    expect(words.filter((w) => new RegExp(`(?<![a-z])${w}(?![a-z])`).test(known))).toEqual([]);
  });

  it("plays the first sheet unless SPEECH_TRIAL_SHEET names the second, and refuses any other", () => {
    for (const value of [undefined, "", "1"]) expect(trialSheetNamed(value)).toEqual({ number: "1", script: TRIAL, folder: "Rahat-voice-trial" });
    expect(trialSheetNamed("2")).toEqual({ number: "2", script: SECOND_SHEET, folder: "Rahat-voice-trial-2" });
    expect(() => trialSheetNamed("3")).toThrow('SPEECH_TRIAL_SHEET must be 1 or 2, not "3".');
  });

  it("plays only speakers recorded on the sheet the run plays, a folder with no sheet written being the first's, and refuses a run that would mix the two", () => {
    const folders = [{ id: "harsh-north", about: { region: "North" } }, { id: "anu-south", about: { region: "South", sheet: "1" } }];
    expect(speakersOnSheet(folders, "1")).toEqual([{ id: "harsh-north", region: "North" }, { id: "anu-south", region: "South" }]);
    expect(() => speakersOnSheet(folders, "2")).toThrow(/harsh-north was recorded on sheet 1.*anu-south was recorded on sheet 1.*not sheet 2/);
    expect(() => speakersOnSheet([...folders, { id: "ravi-east", about: { region: "East", sheet: "2" } }], "1")).toThrow(/ravi-east was recorded on sheet 2, not sheet 1/);
    expect(speakersOnSheet([{ id: "ravi-east", about: { sheet: "2" } }], "2")).toEqual([{ id: "ravi-east", region: "not said" }]);
  });

  it("reads every line of the second sheet, as written, into exactly the marks it expects, nothing on the wrong child", () => {
    for (const l of SECOND_SHEET.lines) {
      const score = scoreMarkLine(l, l.text, SECOND_SHEET);
      expect({ id: l.id, right: score.right, missed: score.missed, wrongNumber: score.wrongNumber, wrongChild: score.wrongChild }).toEqual({
        id: l.id,
        right: l.expect!.length,
        missed: [],
        wrongNumber: [],
        wrongChild: [],
      });
    }
  });

  it("reads the full mark list twice, once quiet and once with noise, forty marks each", () => {
    const count = (part: string) => TRIAL.lines.filter((l) => l.part === part).reduce((n, l) => n + l.expect!.length, 0);
    expect(count("marks")).toBe(40);
    expect(count("noisy")).toBe(40);
  });
});

describe("scoring a mark line", () => {
  it("counts a mark against a child the speaker did not give it to", () => {
    // "Diya forty, no, Riya forty" heard without the "no": Diya (roll 9) gets a mark she should not have.
    const score = scoreMarkLine(line("hard-7"), "Diya forty, Riya forty.");
    expect(score.right).toBe(1);
    expect(score.wrongChild).toEqual([{ roll: "9", got: "40" }]);
  });

  it("tells a missed mark from a wrong number", () => {
    const score = scoreMarkLine(line("marks-1"), "Aadhya forty-two. Aarav thirty-eight. Aarav Gupta forty-one and a half. Aditya twenty-five. Ananya forty-seven.");
    expect(score.right).toBe(3);
    // "Aarav" alone asks which Aarav, so Aarav Sharma (roll 2) is missed, not wrong.
    expect(score.missed).toEqual(["2"]);
    expect(score.wrongNumber).toEqual([{ roll: "4", expected: "29", got: "25" }]);
    expect(score.wrongChild).toEqual([]);
  });

  it("keeps only what stands after a mark is taken back", () => {
    expect(scoreMarkLine(line("hard-5"), "Harsh forty-three, undo, Harsh forty-four.")).toMatchObject({ right: 1, wrongChild: [], wrongNumber: [] });
    expect([...savedMarks([{ kind: "mark", heard: "", match: { kind: "one", studentId: "a" }, mark: "4", problem: null }, { kind: "undo", heard: "", studentId: "a" }])]).toEqual([]);
  });
});

describe("scoring words", () => {
  it("compares numbers as digits however they were written", () => {
    expect(normalWords("Mohammed Faiz scored eighteen out of twenty-five, on the 8th.")).toEqual(["mohammed", "faiz", "scored", "18", "out", "of", "25", "on", "the", "8th"]);
    expect(normalWords("He hasn't, she doesn't.")).toEqual(["he", "has", "not", "she", "does", "not"]);
    // A Section, a test and an ordinal, however the service joins or spells them.
    expect(normalWords("Show me 6-C, from UT-1 on the eighth")).toEqual(normalWords("show me 6C from UT 1 on the 8th"));
    expect(normalWords("Open 8 B's register")).toEqual(["open", "8b", "register"]);
    // Spelt out, as a service may write them: still one word each.
    expect(normalWords("Show me six C.")).toEqual(["show", "me", "6c"]);
    expect(normalWords("eight B's UT one and UT two")).toEqual(normalWords("8-B UT-1 and UT-2"));
    expect(normalWords("eight B's UT one and UT two")).toEqual(["8b", "ut1", "and", "ut2"]);
  });

  it("counts words added, dropped or changed", () => {
    expect(wordErrors(["a", "b", "c"], ["a", "b", "c"])).toBe(0);
    expect(wordErrors(["a", "b", "c"], ["a", "x", "c", "d"])).toBe(2);
    expect(wordErrors(["a", "b"], [])).toBe(2);
  });

  it("checks each child's name is spelt as the register does, and every 'not' survives", () => {
    const remark = line("remark-2");
    expect(scriptNames(remark)).toEqual(["Sakshi"]);
    expect(scoreWordsLine(remark, "Sakshi has not handed in her mathematics homework 4 times this month.")).toMatchObject({ wordErrors: 0, namesMissed: [], negationKept: true });
    expect(scoreWordsLine(remark, "Sakshi has handed in her mathematics homework four times this month.")).toMatchObject({ wordErrors: 1, negationKept: false });
    expect(scoreWordsLine(line("remark-17"), "Rhea and Diya worked together on the Hindi play and both spoke clearly.").namesMissed).toEqual(["Riya"]);
    expect(scoreWordsLine(line("request-4"), "Show me Aarav Sharma's page.").namesMissed).toEqual([]);
    expect(scoreWordsLine(line("remark-1"), "anything").negationKept).toBeNull();
  });
});

describe("the summary and the bars", () => {
  const result = (lineId: string, transcript: string, extra: Partial<TrialResult> = {}): TrialResult => ({
    setup: "v4-names", speaker: "harsh-north", region: "North", lineId, transcript, latencyMs: 400, billedSeconds: 30, ...extra,
  });
  const perfect = TRIAL.lines.filter((l) => MARK_PARTS.has(l.part)).map((l) => result(l.id, l.text));

  it("passes when every mark lands right and none on the wrong child", () => {
    const s = summariseSetup("v4-names", perfect);
    expect(s.marksRight).toBe(s.marksExpected);
    expect(passesBars(s)).toEqual({ namesRight: true, noWrongChild: true });
    expect(s.byRegion.North.right).toBe(s.marksExpected);
  });

  it("misses the bar on a single mark against the wrong child, and counts failed recordings against it", () => {
    const one = perfect.map((r) => (r.lineId === "hard-7" ? { ...r, transcript: "Diya forty, Riya forty." } : r));
    expect(passesBars(summariseSetup("v4-names", one)).noWrongChild).toBe(false);
    const failed = [...perfect, result("marks-1", "", { error: "Sarvam closed the connection with code 1011." })];
    expect(passesBars(summariseSetup("v4-names", failed)).noWrongChild).toBe(false);
  });

  it("counts the newest answer for a recording, so a failure played again is not held against the setup", () => {
    const retried = [...perfect.slice(0, 1).map((r) => ({ ...r, transcript: "", error: "Sarvam failed on its side" })), ...perfect];
    expect(summariseSetup("v4-names", retried).errors).toEqual([]);
    expect(latestResults([result("marks-1", "a"), result("marks-1", "b")]).map((r) => r.transcript)).toEqual(["b"]);
  });

  it("judges neither bar while a recording has no answer", () => {
    const expected = perfect.map((r) => `${r.speaker}|${r.lineId}`);
    const partial = summariseSetup("v4-names", perfect.slice(1), TRIAL, expected);
    expect(partial.unplayed).toBe(1);
    expect(passesBars(partial)).toEqual({ namesRight: false, noWrongChild: false });
    const report = trialReport([partial], 0.49, "14 Nov");
    expect(report).toContain("**Not finished:** 1 recordings have no answer");
    expect(report).toContain("the bar is 95%. Not judged yet.");
    expect(report).toContain("never in the recordings answered so far. Not judged yet.");
    expect(passesBars(summariseSetup("v4-names", perfect, TRIAL, expected))).toEqual({ namesRight: true, noWrongChild: true });
  });

  it("writes a report that leads with the two bars and the cost", () => {
    const report = trialReport([summariseSetup("v4-names", perfect)], 0.49, "14 Nov");
    expect(report).toContain("**Names right without asking:** 91 of 91 (100.0%); the bar is 95%. Passes.");
    expect(report).toContain("**A mark on the wrong child:** never.");
    expect(report).toMatch(/Audio billed:\*\* [\d.]+ minutes, about ₹[\d.]+ with GST/);
  });

  it("prices audio with GST", () => {
    expect(rupees(60, 0.49)).toBeCloseTo(0.5782, 4);
  });
});
