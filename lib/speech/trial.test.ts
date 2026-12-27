import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MARK_PARTS,
  SECOND_SHEET,
  SENT_PARTS,
  TRIAL,
  normalWords,
  latestResults,
  passesBars,
  readersBar,
  rupees,
  savedMarks,
  savedStatuses,
  scoreAttendanceLine,
  scoreMarkLine,
  scoreWordsLine,
  scriptNames,
  speakersOnSheet,
  trialSheetNamed,
  attendanceBars,
  complete,
  notRecorded,
  summariseSetup,
  trialReport,
  trialRegister,
  wordErrors,
  type TrialLine,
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

  // The ten attendance lines and their right answers were written before anything was recorded, and stay fixed from
  // then on (the coordinator, 26 December 2026, after the owner chose that the readers also read attendance lines):
  // /mnt/project-files/lanes/voice/fresh-test-27-dec/attendance-lines.md, 26 statuses a reader.
  it("has a second sheet of forty other made-up children, none of the first sheet's, read in the same sixteen mark lines and then ten attendance lines: forty marks in its mark list, twenty-six statuses in its attendance lines", () => {
    expect(SECOND_SHEET.sheet.children).toHaveLength(40);
    expect(SECOND_SHEET.sheet.maxMarks).toBe(50);
    expect(SECOND_SHEET.sheet.children.map((c) => c.roll)).toEqual(Array.from({ length: 40 }, (_, i) => String(i + 1)));
    const first = new Set(TRIAL.sheet.children.map((c) => c.name));
    expect(SECOND_SHEET.sheet.children.filter((c) => first.has(c.name))).toEqual([]);
    expect(SECOND_SHEET.lines.map((l) => l.part)).toEqual([...Array(8).fill("marks"), ...Array(8).fill("hard"), ...Array(10).fill("attendance")]);
    expect(Object.keys(SECOND_SHEET.parts)).toEqual(["marks", "hard", "attendance"]);
    expect(SECOND_SHEET.lines.filter((l) => l.part === "marks").reduce((n, l) => n + l.expect!.length, 0)).toBe(40);
    const attendance = SECOND_SHEET.lines.filter((l) => l.part === "attendance");
    expect(attendance.map((l) => l.id)).toEqual(Array.from({ length: 10 }, (_, i) => `attendance-${i + 1}`));
    expect(attendance.reduce((n, l) => n + l.statuses!.length, 0)).toBe(26);
    // The class attendance page is told the same names, so the trial sends these lines the way it sends the marks.
    expect(SENT_PARTS.has("attendance")).toBe(true);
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

  it("reads every mark line of the second sheet, as written, into exactly the marks it expects, nothing on the wrong child", () => {
    for (const l of SECOND_SHEET.lines.filter((x) => MARK_PARTS.has(x.part))) {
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

  // Read as a teacher would say it in one breath, and cut at each full stop as the page cuts at a pause.
  const asSaid = (l: TrialLine) => [[l.text], l.text.split(/(?<=\.)\s+/)];
  const exactly = (l: TrialLine, pieces: string[]) => {
    const score = scoreAttendanceLine(l, pieces, SECOND_SHEET);
    return { id: l.id, right: score.right, missed: score.missed, wrongStatus: score.wrongStatus };
  };
  // All ten lines as real teachers say them, "late" after a name and "roll numbers" included: "late" saves nothing for that
  // child and the next child still counts, and "roll numbers" works like "roll number" (the coordinator, 26 December
  // 2026, 19:59Z). Until that fix, the page lost one status in each of attendance-9 and attendance-10.
  it("reads all ten of the second sheet's attendance lines, as written, whole or cut at each full stop, into exactly the statuses they expect, never a wrong status", () => {
    for (const l of SECOND_SHEET.lines.filter((x) => x.part === "attendance")) {
      for (const pieces of asSaid(l)) expect(exactly(l, pieces)).toEqual({ id: l.id, right: l.statuses!.length, missed: [], wrongStatus: [] });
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

describe("scoring an attendance line", () => {
  // Children of the first sheet, so no name of the fresh test's sheet stands in a test.
  const att = (text: string, statuses: TrialLine["statuses"], mayHold?: TrialLine["mayHold"]): TrialLine => ({ id: "attendance-x", part: "attendance", text, statuses, mayHold });
  const score = (line: TrialLine, pieces: string[]) => scoreAttendanceLine(line, pieces, TRIAL);

  it("counts a status on a child the reader did not name, and another status on the child named, as wrong statuses", () => {
    const line = att("Riya absent, Harsh on leave.", [{ roll: "27", status: "absent" }, { roll: "12", status: "approved_leave" }]);
    // Heard as "Diya" and "sick": Diya Mukherjee (roll 9) gets an absence she was never given, and Harsh the wrong leave.
    expect(score(line, ["Diya absent, Harsh sick."])).toMatchObject({
      right: 0,
      expected: 2,
      missed: ["27"],
      wrongStatus: [{ roll: "12", expected: "approved_leave", got: "medical_leave" }, { roll: "9", expected: null, got: "absent" }],
    });
  });

  it("counts a child the page asks about as missed, never as right or wrong", () => {
    // Two Aaravs: the page asks which, and saves nothing until the teacher taps one.
    expect(score(att("Aarav Sharma present.", [{ roll: "2", status: "present" }]), ["Aarav present."])).toMatchObject({ right: 0, missed: ["2"], wrongStatus: [] });
  });

  it("keeps only what stands after the reader takes a status back, as the page does", () => {
    const line = att("Harsh absent, no, Harsh on leave.", [{ roll: "12", status: "approved_leave" }]);
    expect(score(line, ["Harsh absent, no, Harsh on leave."])).toMatchObject({ right: 1, missed: [], wrongStatus: [] });
    expect(score(line, ["Harsh absent, no."])).toMatchObject({ right: 0, missed: ["12"], wrongStatus: [] });
  });

  it("takes back only the latest status with 'undo', as the page does, so the one before it stands (the review of #2000)", () => {
    const register = trialRegister(TRIAL);
    expect([...savedStatuses(["Riya absent. Riya present. Undo."], register)]).toEqual([["roll-27", "absent"]]);
    expect(score(att("Riya absent.", [{ roll: "27", status: "absent" }]), ["Riya absent. Riya present. Undo."])).toMatchObject({ right: 1, wrongStatus: [] });
  });

  it("counts a status the page saved and then replaced as a wrong status, since the family was already told it, though the child is not missed (the review of #2000)", () => {
    // The first "Aarav" heard as "Aarav Sharma": the page saves him absent and tells his family, then the reader's
    // "Aarav Sharma present" replaces it.
    const line = att("Aarav absent. Aarav Sharma present.", [{ roll: "2", status: "present" }]);
    expect(score(line, ["Aarav Sharma absent. Aarav Sharma present."])).toMatchObject({
      right: 1,
      missed: [],
      wrongStatus: [{ roll: "2", expected: "present", got: "absent", replaced: true }],
    });
    // A status the reader took back was not left standing, so it is not wrong.
    expect(score(line, ["Aarav Sharma absent, no, Aarav Sharma present."])).toMatchObject({ right: 1, wrongStatus: [] });
  });

  it("reads the words piece by piece, as the page hears them, so a name at the end of one piece and its status at the start of the next count together", () => {
    const line = att("Harsh absent.", [{ roll: "12", status: "absent" }]);
    expect(score(line, ["Harsh", "absent."])).toMatchObject({ right: 1, missed: [], wrongStatus: [] });
    const register = trialRegister(TRIAL);
    expect([...savedStatuses(["Harsh", "absent."], register)]).toEqual([["roll-12", "absent"]]);
  });

  it("takes nothing, or a status the line allows, on a child it names without a status of Rahat's own, and counts any other as wrong", () => {
    // "late" is not one of the register's four marks: nothing saved, or present, is right for Harsh; absent is not.
    const line = att("Harsh late. Riya absent.", [{ roll: "27", status: "absent" }], [{ roll: "12", statuses: ["present"] }]);
    expect(score(line, ["Riya absent."])).toMatchObject({ right: 1, wrongStatus: [] });
    expect(score(line, ["Harsh present. Riya absent."])).toMatchObject({ right: 1, wrongStatus: [] });
    expect(score(line, ["Harsh absent. Riya absent."])).toMatchObject({ right: 1, wrongStatus: [{ roll: "12", expected: null, got: "absent" }] });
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

  const second = (lineId: string, speaker: string, transcript: string, extra: Partial<TrialResult> = {}): TrialResult => ({
    setup: "pieces-names", speaker, region: "East", lineId, transcript, latencyMs: 400, billedSeconds: 10, ...extra,
  });
  const readers = ["reader-1-east", "reader-2-south", "reader-3-west"];
  const perfectSecond = readers.flatMap((speaker) => SECOND_SHEET.lines.map((l) => second(l.id, speaker, l.text, { pieceWords: l.text.split(/(?<=\.)\s+/) })));
  // The fresh test's pass mark for the class attendance page (attendance-lines.md): not one wrong status, at least 75
  // of the 78 statuses right, and no reader under 24 of their 26; the marks keep theirs.
  it("scores the attendance lines apart from the marks, with their own bars: at least 95 in 100 statuses right and never a wrong status", () => {
    const s = summariseSetup("pieces-names", perfectSecond, SECOND_SHEET);
    expect({ marks: s.marksExpected, statuses: s.statusesExpected }).toEqual({ marks: 153, statuses: 78 });
    expect(s.statusesRight).toBe(78);
    expect(s.wrongStatus).toEqual([]);
    expect(attendanceBars(s)).toEqual({ statusesRight: true, noWrongStatus: true });
    // attendance-2 not heard from any reader loses two statuses each, six in all: 72 of 78 is under the bar.
    const lost = perfectSecond.map((r) => (r.lineId === "attendance-2" ? { ...r, transcript: "", pieceWords: [] } : r));
    expect(summariseSetup("pieces-names", lost, SECOND_SHEET).statusesRight).toBe(72);
    expect(attendanceBars(summariseSetup("pieces-names", lost, SECOND_SHEET))).toEqual({ statusesRight: false, noWrongStatus: true });
    const report = trialReport([s], 0.49, "27 Dec");
    expect(report).toContain("**Class attendance page, statuses right without asking:** 78 of 78 (100.0%); the bar is 95%. Passes.");
    expect(trialReport([summariseSetup("pieces-names", lost, SECOND_SHEET)], 0.49, "27 Dec")).toContain("**Class attendance page, statuses right without asking:** 72 of 78 (92.3%); the bar is 95%. Misses.");
    expect(report).toContain("**A status on the wrong child, or the wrong status:** never. Passes.");
  });

  it("misses the attendance bar on a single wrong status, and judges neither attendance bar while a recording has no answer", () => {
    // The correction heard as "sick": medical leave where the reader gave approved leave.
    const sick = SECOND_SHEET.lines.find((l) => l.id === "attendance-6")!.text.replace("on leave", "sick");
    const wrong = perfectSecond.map((r) => (r.lineId === "attendance-6" && r.speaker === readers[0] ? { ...r, transcript: sick, pieceWords: [sick] } : r));
    const s = summariseSetup("pieces-names", wrong, SECOND_SHEET);
    expect(s.wrongStatus).toEqual([expect.objectContaining({ speaker: readers[0], lineId: "attendance-6", roll: "34", expected: "approved_leave", got: "medical_leave" })]);
    expect(attendanceBars(s).noWrongStatus).toBe(false);
    const expected = perfectSecond.map((r) => `${r.speaker}|${r.lineId}`);
    expect(attendanceBars(summariseSetup("pieces-names", perfectSecond.slice(1), SECOND_SHEET, expected))).toEqual({ statusesRight: false, noWrongStatus: false });
  });

  it("scores Sarvam's pieces, as the page hears them, not the whole transcript (the review of #2000)", () => {
    // Talk at the end of one piece is dropped before the next piece's name; read as one sentence, it hides the name.
    const line: TrialLine = { id: "attendance-x", part: "attendance", text: "Riya absent.", statuses: [{ roll: "27", status: "absent" }] };
    const sheet = { ...TRIAL, lines: [line] };
    const heard = second("attendance-x", readers[0], "Open your books Riya absent.", { pieceWords: ["Open your books", "Riya absent."] });
    expect(summariseSetup("pieces-names", [heard], sheet).statusesRight).toBe(1);
  });

  it("judges nothing until every reader the second sheet asks for has recorded, so the test never passes on two voices (the review of #2000)", () => {
    expect(SECOND_SHEET.readers).toBe(3);
    const two = perfectSecond.filter((r) => r.speaker !== readers[2]);
    const recorded = two.map((r) => `${r.speaker}|${r.lineId}`);
    const s = summariseSetup("pieces-names", two, SECOND_SHEET, recorded, notRecorded(SECOND_SHEET.lines, readers.slice(0, 2), new Set(recorded)));
    expect(s.readersMissing).toBe(1);
    expect(complete(s)).toBe(false);
    expect(passesBars(s)).toEqual({ namesRight: false, noWrongChild: false });
    expect(attendanceBars(s)).toEqual({ statusesRight: false, noWrongStatus: false });
    const report = trialReport([s], 0.49, "27 Dec");
    expect(report).toContain("**Readers:** 2 of 3 have recorded, so the bars are not judged yet. Record the others on the recording page, then run the trial again.");
    expect(report).toContain("**A status on the wrong child, or the wrong status:** never in the recordings answered so far. Not judged yet.");
    expect(complete(summariseSetup("pieces-names", perfectSecond, SECOND_SHEET))).toBe(true);
    expect(summariseSetup("v4-names", [], TRIAL).readersMissing).toBe(0);
  });

  it("names a status saved and then replaced in the report's list of wrong statuses (the review of #2000)", () => {
    const s = summariseSetup("pieces-names", perfectSecond, SECOND_SHEET);
    s.wrongStatus.push({ speaker: readers[0], lineId: "attendance-4", roll: "4", expected: "present", got: "absent", replaced: true, heard: "heard" });
    expect(trialReport([s], 0.49, "27 Dec")).toContain(`- ${readers[0]} attendance-4: roll 4 got absent where the reader said present (saved, then replaced); heard "heard"`);
  });

  it("reads an answer saved without its pieces as one piece", () => {
    const whole = perfectSecond.map((r) => ({ ...r, pieceWords: undefined }));
    expect(summariseSetup("pieces-names", whole, SECOND_SHEET).statusesRight).toBe(78);
  });

  it("gives each reader's marks and statuses, and passes the reader bar only when every reader has at least 92 in 100 of each, 47 of 51 marks and 24 of 26 statuses", () => {
    const s = summariseSetup("pieces-names", perfectSecond, SECOND_SHEET);
    expect(s.bySpeaker[readers[0]]).toEqual({ marksRight: 51, marksExpected: 51, statusesRight: 26, statusesExpected: 26 });
    expect(readersBar(s)).toEqual({ marks: true, statuses: true });
    // One reader's last attendance line not heard at all: five statuses fewer puts them under the bar.
    const fewer = perfectSecond.map((r) => (r.lineId === "attendance-10" && r.speaker === readers[1] ? { ...r, transcript: "", pieceWords: [] } : r));
    expect(readersBar(summariseSetup("pieces-names", fewer, SECOND_SHEET))).toEqual({ marks: true, statuses: false });
    const report = trialReport([s], 0.49, "27 Dec");
    expect(report).toContain("| reader-1-east | 51 of 51 | 26 of 26 |");
    expect(report).toContain("**Every reader at least 92 in 100:** marks, passes; statuses, passes.");
  });

  it("judges nothing while a reader has not recorded every line, such as the attendance lines, since every reader counts on the second sheet", () => {
    const recorded = new Set(perfectSecond.filter((r) => !(r.speaker === readers[2] && r.lineId.startsWith("attendance-"))).map((r) => `${r.speaker}|${r.lineId}`));
    const gap = notRecorded(SECOND_SHEET.lines, readers, recorded);
    expect(gap).toHaveLength(10);
    expect(gap[0]).toBe("reader-3-west|attendance-1");
    const heard = perfectSecond.filter((r) => recorded.has(`${r.speaker}|${r.lineId}`));
    const s = summariseSetup("pieces-names", heard, SECOND_SHEET, [...recorded], gap);
    expect(complete(s)).toBe(false);
    expect(attendanceBars(s)).toEqual({ statusesRight: false, noWrongStatus: false });
    expect(readersBar(s)).toEqual({ marks: false, statuses: false });
    const report = trialReport([s], 0.49, "27 Dec");
    expect(report).toContain("**Not recorded:** 10 lines (reader-3-west 10), so the bars are not judged yet: on this sheet every reader reads every line.");
    expect(report).toContain("**A status on the wrong child, or the wrong status:** never in the recordings answered so far. Not judged yet.");
    expect(report).not.toContain("**Not finished:**");
  });

  it("judges each reader against 92 in 100 only on a sheet that sets that floor, the second", () => {
    const two = TRIAL.lines.filter((l) => MARK_PARTS.has(l.part)).flatMap((l) => ["harsh-north", "asha-south"].map((speaker) => ({ ...second(l.id, speaker, l.text), setup: "v4-names" })));
    const s = summariseSetup("v4-names", two);
    expect(readersBar(s)).toEqual({ marks: null, statuses: null });
    expect(trialReport([s], 0.49, "27 Dec")).not.toContain("Every reader");
    expect(notRecorded(TRIAL.lines, ["harsh-north"], new Set())).toHaveLength(TRIAL.lines.length);
  });
});
