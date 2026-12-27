import { describe, expect, it } from "vitest";
import { hearOnSheet, NEW_SHEET_VOICE } from "./speak-marks";
import { markSaved, matchChild, nameKey, NEW_DICTATION, numberAt, readSpokenMarks, type Dictation, type SheetChild, type SpokenEntry } from "./spoken-marks";

// A Section with the names that make spoken marks hard: two Aaravs, a surname
// shared by two children, names with several common spellings, and two short
// names one letter apart.
const SHEET: SheetChild[] = [
  { studentId: "aarav-s", name: "Aarav Sharma", rollNo: "3" },
  { studentId: "harsh", name: "Harsh Verma", rollNo: "8" },
  { studentId: "lakshmi", name: "Lakshmi Venkataraman", rollNo: "11" },
  { studentId: "mohammed", name: "Mohammed Faiz", rollNo: "12" },
  { studentId: "priya-s", name: "Priya Sharma", rollNo: "14" },
  { studentId: "aarav-g", name: "Aarav Gupta", rollNo: "17" },
  { studentId: "riya", name: "Riya Kaur", rollNo: "19" },
  { studentId: "sakshi", name: "Sakshi Iyer", rollNo: "21" },
  { studentId: "viraj", name: "Viraj Singh", rollNo: "24" },
  { studentId: "siddharth", name: "Siddharth Rao", rollNo: "07" },
];

/** Each mark entry as "child: mark", or what went wrong, for short expectations. */
function said(transcript: string, max = 50): string[] {
  return readSpokenMarks(transcript, SHEET, max).entries.map((e: SpokenEntry) => {
    if (e.kind !== "mark") return e.kind;
    const who = e.match.kind === "one" ? e.match.studentId : e.match.kind === "several" ? `which of ${e.match.studentIds.join("/")}` : "nobody";
    return `${who}: ${e.mark}${e.problem ? ` (${e.problem})` : ""}`;
  });
}

describe("marks spoken over a sheet", () => {
  it("reads a name and a mark at a time, with or without commas (the owner's example, 30 October 2026)", () => {
    const sheet: SheetChild[] = [
      { studentId: "aarav", name: "Aarav Sharma", rollNo: "1" },
      { studentId: "harsh", name: "Harsh Verma", rollNo: "2" },
      { studentId: "viraj", name: "Viraj Singh", rollNo: "3" },
      { studentId: "sakshi", name: "Sakshi Iyer", rollNo: "4" },
    ];
    const read = (t: string) => readSpokenMarks(t, sheet, 50).entries.map((e) => (e.kind === "mark" && e.match.kind === "one" ? `${e.match.studentId} ${e.mark}` : e.kind));
    expect(read("Aarav: 42, Harsh: 43, Viraj: 40, Sakshi: 50")).toEqual(["aarav 42", "harsh 43", "viraj 40", "sakshi 50"]);
    expect(read("aarav forty two harsh forty-three viraj forty sakshi fifty")).toEqual(["aarav 42", "harsh 43", "viraj 40", "sakshi 50"]);
  });

  it("reads the numbers a teacher says: words, digits, half and quarter marks, full marks, zero", () => {
    expect(said("Harsh forty two and a half")).toEqual(["harsh: 42.5"]);
    expect(said("Harsh 42 point 5")).toEqual(["harsh: 42.5"]);
    expect(said("Harsh twelve point two five")).toEqual(["harsh: 12.25"]);
    expect(said("Harsh 12 and a quarter")).toEqual(["harsh: 12.25"]);
    expect(said("Harsh seventeen")).toEqual(["harsh: 17"]);
    expect(said("Harsh one hundred", 100)).toEqual(["harsh: 100"]);
    expect(said("Harsh full marks", 25)).toEqual(["harsh: 25"]);
    expect(said("Harsh zero")).toEqual(["harsh: 0"]);
  });

  it("marks a child absent", () => {
    expect(said("Viraj absent, Sakshi was absent")).toEqual(["viraj: absent", "sakshi: absent"]);
  });

  it("ignores what is said around a mark: 'got', 'marks', 'out of 50', '42/50', 'and', 'next'", () => {
    expect(said("Harsh got 42 marks out of 50 and next Viraj 40")).toEqual(["harsh: 42", "viraj: 40"]);
    expect(said("Harsh 42/50, Viraj 40 upon 50")).toEqual(["harsh: 42", "viraj: 40"]);
  });

  it("never fills a mark for two children: a shared first name or surname asks which", () => {
    expect(said("Aarav 42")).toEqual(["which of aarav-s/aarav-g: 42"]);
    expect(said("Sharma 30")).toEqual(["which of aarav-s/priya-s: 30"]);
    expect(said("Aarav Sharma 42, Aarav Gupta 39")).toEqual(["aarav-s: 42", "aarav-g: 39"]);
  });

  it("takes the surname first, as many registers are read", () => {
    expect(said("Gupta Aarav 39")).toEqual(["aarav-g: 39"]);
  });

  it("finds a child by roll number, said in words or digits", () => {
    expect(said("roll 17, 39")).toEqual(["aarav-g: 39"]);
    expect(said("roll number seventeen thirty nine")).toEqual(["aarav-g: 39"]);
    expect(said("roll seven 45")).toEqual(["siddharth: 45"]);
    expect(said("roll 99 45")).toEqual(["nobody: 45"]);
  });

  it("accepts the common spellings of an Indian name, whichever the speech service writes", () => {
    expect(said("Arav Gupta 39")).toEqual(["aarav-g: 39"]);
    expect(said("Laxmi 44")).toEqual(["lakshmi: 44"]);
    expect(said("Sidharth 45")).toEqual(["siddharth: 45"]);
    expect(said("Saakshi 50")).toEqual(["sakshi: 50"]);
  });

  it("accepts a one-letter slip only on a longer name, and only when one child fits", () => {
    expect(said("Mohammad Faiz 33")).toEqual(["mohammed: 33"]);
    // Riya is on the sheet, Diya is not: four letters is too short to guess.
    expect(said("Diya 40")).toEqual(["nobody: 40"]);
  });

  it("reads a child's name as a name even when it sounds like a number", () => {
    const sheet: SheetChild[] = [...SHEET, { studentId: "neel", name: "Neel Joshi", rollNo: "30" }];
    const entries = readSpokenMarks("Nil 42, Harsh nil", sheet, 50).entries;
    expect(entries.map((e) => (e.kind === "mark" && e.match.kind === "one" ? `${e.match.studentId} ${e.mark}` : e.kind))).toEqual(["neel 42", "harsh 0"]);
  });

  it("fills nothing for a name that is not on the sheet", () => {
    expect(said("Rohan 30")).toEqual(["nobody: 30"]);
  });

  it("flags a mark that the sheet would refuse if typed, with the same reason", () => {
    expect(said("Sakshi 55")).toEqual(["sakshi: 55 (over_max)"]);
    expect(said("Sakshi forty point one two five")).toEqual(["sakshi: 40.125 (too_precise)"]);
  });

  it("hears 'undo', 'scratch that', and 'no' or 'sorry' straight after a mark", () => {
    expect(said("Harsh 42 undo Harsh 44")).toEqual(["harsh: 42", "undo", "harsh: 44"]);
    expect(said("Viraj 40 scratch that")).toEqual(["viraj: 40", "undo"]);
    expect(said("Viraj forty, no, Riya forty")).toEqual(["viraj: 40", "undo", "riya: 40"]);
    expect(said("Viraj 40, sorry, Viraj 41")).toEqual(["viraj: 40", "undo", "viraj: 41"]);
  });

  it("reports a number with no name as unclear, never as a mark", () => {
    expect(said("42")).toEqual(["unclear"]);
  });

  it("keeps a name still waiting for its mark, for the next stretch of speech", () => {
    const first = readSpokenMarks("Viraj 40, Harsh", SHEET, 50);
    expect(first.entries).toHaveLength(1);
    expect(first.leftover).toBe("harsh");
    const next = readSpokenMarks(`${first.leftover} 43`, SHEET, 50);
    expect(next.entries).toEqual([{ kind: "mark", heard: "harsh 43", match: { kind: "one", studentId: "harsh" }, mark: "43", problem: null }]);
    expect(readSpokenMarks("Viraj 40 and", SHEET, 50).leftover).toBe("");
  });
});

describe("a name's sound", () => {
  it("is the same for the spellings an Indian name is commonly written in", () => {
    expect(nameKey("Aarav")).toBe(nameKey("Arav"));
    expect(nameKey("Preeti")).toBe(nameKey("Priti"));
    expect(nameKey("Pooja")).toBe(nameKey("Puja"));
    expect(nameKey("Lakshmi")).toBe(nameKey("Laxmi"));
    expect(nameKey("Smitha")).toBe(nameKey("Smita"));
    expect(nameKey("Ashwin")).toBe(nameKey("Ashvin"));
    expect(nameKey("Ishaan")).toBe(nameKey("Ishan"));
    expect(nameKey("Riya")).not.toBe(nameKey("Diya"));
  });

  it("a child named only by a roll number with no name words is that roll's child", () => {
    expect(matchChild({ words: [], rollNo: 3 }, SHEET)).toEqual({ kind: "one", studentId: "aarav-s" });
    expect(matchChild({ words: [], rollNo: null }, SHEET)).toEqual({ kind: "none" });
  });
});

describe("the spoken trial's mark list, transcribed word for word", () => {
  const names = [
    "Aadhya Menon", "Aarav Sharma", "Aarav Gupta", "Aditya Deshpande", "Ananya Chatterjee", "Anjali Nair", "Bikash Gogoi", "Dhruv Shah",
    "Diya Mukherjee", "Gurpreet Kaur", "Harjot Singh", "Harsh Verma", "Hetvi Patel", "Ishaan Malhotra", "Ishita Bose", "Joel D'Souza",
    "Karthikeyan Subramanian", "Kavin Raj", "Khushi Agarwal", "Lakshmi Venkataraman", "Lalremruata Hmar", "Mohammed Faiz", "Neel Joshi",
    "Nikhil Kumar", "Prajwal Gowda", "Priya Sharma", "Riya Kaur", "Sai Kulkarni", "Sakshi Iyer", "Siddharth Rao", "Souvik Banerjee",
    "Sri Harsha Reddy", "Subhashree Mohanty", "Tanvi Pillai", "Tenzin Dolma", "Vaishnavi Krishnan", "Varun Thakur", "Viraj Singh",
    "Yash Bhatia", "Zoya Khan",
  ];
  const sheet: SheetChild[] = names.map((name, i) => ({ studentId: `roll-${i + 1}`, name, rollNo: String(i + 1) }));
  const script =
    "Aadhya forty-two. Aarav Sharma thirty-eight. Aarav Gupta forty-one and a half. Aditya twenty-nine. Ananya forty-seven. " +
    "Anjali fifty, full marks. Bikash absent. Dhruv thirty-three. Diya forty-four. Gurpreet thirty-nine. Harjot twenty-six. " +
    "Harsh forty-three. Hetvi thirty-five point five. Ishaan forty. Ishita forty-one. Joel thirty-seven. Karthikeyan forty-eight. " +
    "Kavin nineteen. Khushi forty-five. Lakshmi forty-six. Lalremruata thirty-one. Mohammed Faiz thirty-four. Neel twelve. " +
    "Nikhil zero. Prajwal twenty-eight. Priya Sharma forty-nine. Riya forty. Sai thirty. Sakshi fifty. Siddharth forty-two. " +
    "Souvik thirty-six. Sri Harsha twenty-seven. Subhashree forty-three. Tanvi thirty-eight. Tenzin forty-four. " +
    "Vaishnavi forty-seven. Varun thirteen. Viraj forty. Yash fifteen. Zoya forty-one.";
  const marks = [42, 38, 41.5, 29, 47, 50, "absent", 33, 44, 39, 26, 43, 35.5, 40, 41, 37, 48, 19, 45, 46, 31, 34, 12, 0, 28, 49, 40, 30, 50, 42, 36, 27, 43, 38, 44, 47, 13, 40, 15, 41];

  it("fills every one of the forty rows with its own mark, and nothing else", () => {
    const { entries, leftover } = readSpokenMarks(script, sheet, 50);
    const filled = entries.map((e) => (e.kind === "mark" && e.match.kind === "one" && e.problem === null ? `${e.match.studentId} ${e.mark}` : JSON.stringify(e)));
    expect(filled).toEqual(marks.map((m, i) => `roll-${i + 1} ${m}`));
    expect(leftover).toBe("");
  });
});

// A Section in the sheet's own order (by roll number), as the screen passes it.
const ROLL: SheetChild[] = [
  { studentId: "aadhya", name: "Aadhya Menon", rollNo: "1" },
  { studentId: "bikash", name: "Bikash Gogoi", rollNo: "2" },
  { studentId: "dhruv", name: "Dhruv Shah", rollNo: "3" },
  { studentId: "ishaan", name: "Ishaan Malhotra", rollNo: "4" },
  { studentId: "neel", name: "Neel Joshi", rollNo: "5" },
  { studentId: "riya", name: "Riya Kaur", rollNo: "6" },
];

/** Each entry for short expectations: "child mark" (with "*" when roll order chose the child), "undo child", or its kind. */
function inOrder(transcript: string, sheet: SheetChild[] = ROLL, dictation: Dictation = NEW_DICTATION, max = 25): string[] {
  return readSpokenMarks(transcript, sheet, max, dictation).entries.map((e) => {
    if (e.kind === "undo") return `undo ${e.studentId ?? "-"}`;
    if (e.kind !== "mark") return e.kind;
    const who = e.match.kind === "one" ? e.match.studentId : e.match.kind;
    return `${who} ${e.mark}${e.byRollOrder ? "*" : ""}${e.problem ? ` (${e.problem})` : ""}`;
  });
}

describe("roll order (the owner's answer 3c, 14 November 2026)", () => {
  it("after 'roll order', bare marks fill the children in the sheet's order", () => {
    expect(inOrder("Roll order. Eighteen, fifteen, absent, twenty-two and a half.")).toEqual([
      "roll order",
      "aadhya 18*",
      "bikash 15*",
      "dhruv absent*",
      "ishaan 22.5*",
    ]);
  });

  it("hears it however it is said, including 'role', as speech services often write it", () => {
    expect(inOrder("let's go in role order 18")).toEqual(["roll order", "aadhya 18*"]);
    expect(inOrder("roll number wise 18")).toEqual(["roll order", "aadhya 18*"]);
    expect(inOrder("by roll number order 18")).toEqual(["roll order", "aadhya 18*"]);
  });

  it("without 'roll order' a bare mark is still unclear, never a mark", () => {
    expect(inOrder("18 15")).toEqual(["unclear", "unclear"]);
  });

  it("starts at the first child without a mark, and never changes a mark already entered", () => {
    const sheet = ROLL.map((c) => (c.studentId === "aadhya" || c.studentId === "dhruv" ? { ...c, hasMark: true } : c));
    expect(inOrder("roll order 18 15 20", sheet)).toEqual(["roll order", "bikash 18*", "ishaan 15*", "neel 20*"]);
  });

  it("a name always works and moves the place to the child after it", () => {
    expect(inOrder("roll order 18 Ishaan twenty 12")).toEqual(["roll order", "aadhya 18*", "ishaan 20", "neel 12*"]);
    // Going back to correct an earlier child leaves the place where it was: the children between already have marks.
    expect(inOrder("roll order 18 15 10 Aadhya 19 11")).toEqual(["roll order", "aadhya 18*", "bikash 15*", "dhruv 10*", "aadhya 19", "ishaan 11*"]);
    // Naming an earlier child corrects it and leaves the place, even past children skipped by a name.
    expect(inOrder("roll order 18 15 Neel 12 Aadhya 19 20")).toEqual(["roll order", "aadhya 18*", "bikash 15*", "neel 12", "aadhya 19", "riya 20*"]);
  });

  it("a roll number moves the place too", () => {
    expect(inOrder("roll order roll 4 twenty 12")).toEqual(["roll order", "ishaan 20", "neel 12*"]);
  });

  it("a refused mark fills nothing and keeps the place", () => {
    expect(inOrder("roll order 18 27 15")).toEqual(["roll order", "aadhya 18*", "bikash 27* (over_max)", "bikash 15*"]);
  });

  it("'undo' takes back the last mark and puts the place back on that child", () => {
    expect(inOrder("roll order 18 15 undo 16 20")).toEqual(["roll order", "aadhya 18*", "bikash 15*", "undo bikash", "bikash 16", "dhruv 20*"]);
    expect(inOrder("roll order 18 15 undo Bikash 16 20")).toEqual(["roll order", "aadhya 18*", "bikash 15*", "undo bikash", "bikash 16", "dhruv 20*"]);
    // A bare mark straight after a correction is the corrected child's; the jump to Ishaan stands.
    expect(inOrder("roll order 18 Ishaan 20 scratch that 15 12")).toEqual(["roll order", "aadhya 18*", "ishaan 20", "undo ishaan", "ishaan 15", "neel 12*"]);
  });

  it("is unclear once every child has a mark", () => {
    expect(inOrder("roll order 1 2 3 4 5 6 7")).toEqual(["roll order", "aadhya 1*", "bikash 2*", "dhruv 3*", "ishaan 4*", "neel 5*", "riya 6*", "unclear"]);
  });

  it("carries on from one stretch of speech to the next", () => {
    const first = readSpokenMarks("roll order eighteen", ROLL, 25);
    expect(first.dictation.next).toBe("bikash");
    expect(inOrder("fifteen", ROLL, first.dictation)).toEqual(["bikash 15*"]);
  });

  it("reads 'nil' as a mark when nothing follows it, and guesses neither way when a mark does", () => {
    expect(inOrder("roll order Neel twelve 10")).toEqual(["roll order", "neel 12", "riya 10*"]);
    expect(inOrder("roll order eighteen nil")).toEqual(["roll order", "aadhya 18*", "bikash 0*"]);
    // "nil, fifteen" could be Neel's fifteen or Bikash's zero then Dhruv's fifteen: neither is saved. The 12 is
    // Bikash's in neither reading, so it is asked about too (#1624).
    expect(inOrder("roll order eighteen, nil, fifteen, 12")).toEqual(["roll order", "aadhya 18*", "unclear", "unclear"]);
    expect(inOrder("roll order eighteen, nil, fifteen, Riya 12, Dhruv 10, 11")).toEqual(["roll order", "aadhya 18*", "unclear", "riya 12", "dhruv 10", "unclear"]);
  });

  it("keeps marks apart where the speech service put a comma or a full stop", () => {
    expect(inOrder("roll order twenty, two, fifteen")).toEqual(["roll order", "aadhya 20*", "bikash 2*", "dhruv 15*"]);
    expect(inOrder("roll order twenty two. Fifteen.")).toEqual(["roll order", "aadhya 22*", "bikash 15*"]);
    expect(inOrder("roll order twelve point five, five, eight")).toEqual(["roll order", "aadhya 12.5*", "bikash 5*", "dhruv 8*"]);
  });

  it("reads one decimal word, or a quarter, so the next child's bare mark is not swallowed", () => {
    expect(inOrder("roll order twelve point five five eight")).toEqual(["roll order", "aadhya 12.5*", "bikash 5*", "dhruv 8*"]);
    expect(inOrder("roll order twelve point two five, 8")).toEqual(["roll order", "aadhya 12.25*", "bikash 8*"]);
    expect(inOrder("roll order twelve point seven five 8")).toEqual(["roll order", "aadhya 12.75*", "bikash 8*"]);
  });

  it("reads 'full marks' after a mark below the maximum as the next child's", () => {
    expect(inOrder("roll order eighteen, full marks, fifteen")).toEqual(["roll order", "aadhya 18*", "bikash 25*", "dhruv 15*"]);
    expect(inOrder("roll order twenty five, full marks, fifteen")).toEqual(["roll order", "aadhya 25*", "bikash 15*"]);
  });

  it("reads 'nil' with a joining word as Neel, and with other filler guesses neither way", () => {
    // "got" only ever joins a name to its mark: Neel gets twenty, and the place moves on after Neel, as a name does.
    expect(inOrder("roll order eighteen, nil got twenty, 12")).toEqual(["roll order", "aadhya 18*", "neel 20", "riya 12*"]);
    expect(inOrder("roll order eighteen, nil scored twenty")).toEqual(["roll order", "aadhya 18*", "neel 20"]);
    expect(inOrder("roll order eighteen, nil, umm, fifteen, 12")).toEqual(["roll order", "aadhya 18*", "unclear", "unclear"]);
    // "next" stands between two children's marks: zero for Bikash, then fifteen for Dhruv.
    expect(inOrder("roll order eighteen, nil, next fifteen")).toEqual(["roll order", "aadhya 18*", "bikash 0*", "dhruv 15*"]);
    // After a surname, filler before the mark does not turn Neel into a zero.
    expect(inOrder("roll order Joshi nil got twelve 10")).toEqual(["roll order", "neel 12", "riya 10*"]);
  });

  it("never puts a bare mark at the place after a name it could not settle, until a child is named (#1624)", () => {
    const sheet: SheetChild[] = [...ROLL, { studentId: "aarav-k", name: "Aarav Kumar", rollNo: "7" }, { studentId: "aarav-s", name: "Aarav Singh", rollNo: "8" }];
    // No child is Swavik: the 40 after it is not Aadhya's.
    expect(inOrder("roll order. Swavik thirty six. Forty. Dhruv 41. Forty two", sheet, NEW_DICTATION, 50)).toEqual(["roll order", "none 36", "unclear", "dhruv 41", "ishaan 42*"]);
    // Two Aaravs: the 40 after "Aarav eighteen" is nobody's yet.
    expect(inOrder("roll order. Ten. Aarav eighteen. Forty", sheet, NEW_DICTATION, 50)).toEqual(["roll order", "aadhya 10*", "several 18", "unclear"]);
    // A roll number nobody on the sheet has, the same.
    expect(inOrder("roll order. Roll 62 twenty. Forty", sheet, NEW_DICTATION, 50)).toEqual(["roll order", "none 20", "unclear"]);
  });

  it("never puts a corrected mark at the place when the mark taken back named no single child", () => {
    const sheet: SheetChild[] = [...ROLL, { studentId: "aarav-k", name: "Aarav Kumar", rollNo: "7" }, { studentId: "aarav-s", name: "Aarav Singh", rollNo: "8" }];
    // Two Aaravs: the correction is asked about, and Aadhya at the place gets nothing.
    expect(inOrder("roll order Aarav forty, no, forty two", sheet)).toEqual(["roll order", "unclear"]);
    // A name not on the sheet, the same; and the mark after it is asked about too, for the place is not known (#1624).
    expect(inOrder("roll order Arnav forty, no, forty two, 12", sheet)).toEqual(["roll order", "unclear", "unclear"]);
    // The question showing from the stretch before, taken back at the start of the next.
    const asked = readSpokenMarks("roll order Aarav forty", sheet, 50);
    expect(inOrder("no, forty two", sheet, asked.dictation, 50)).toEqual(["undo -", "unclear"]);
    // Words that could not be placed, taken back: the bare mark after them is asked about too.
    const unclear = readSpokenMarks("roll order eighteen, nil, fifteen", ROLL, 25);
    expect(inOrder("scratch that 12", ROLL, unclear.dictation)).toEqual(["undo -", "unclear"]);
  });

  it("takes back words it could not place on 'no' or 'sorry', and asks about the mark after them", () => {
    const sheet: SheetChild[] = [...ROLL, { studentId: "aarav-k", name: "Aarav Kumar", rollNo: "7" }, { studentId: "aarav-s", name: "Aarav Singh", rollNo: "8" }];
    // Two corrections in a row of a mark for one of two Aaravs: Aadhya at the place gets nothing.
    expect(inOrder("roll order Aarav forty, no, forty two, no, forty three", sheet, NEW_DICTATION, 50)).toEqual(["roll order", "unclear"]);
    const first = readSpokenMarks("roll order Aarav forty, no, forty two", sheet, 50);
    expect(inOrder("no, forty three", sheet, first.dictation, 50)).toEqual(["undo -", "unclear"]);
    // "nil, fifteen" could not be placed; "no, sixteen" corrects it, so Bikash at the place gets nothing.
    expect(inOrder("roll order eighteen, nil, fifteen, no, sixteen")).toEqual(["roll order", "aadhya 18*", "unclear"]);
    expect(inOrder("roll order eighteen, nil, fifteen, sorry, sixteen, 12")).toEqual(["roll order", "aadhya 18*", "unclear", "unclear"]);
  });

  it("reads digits after 'point' as one decimal part, so the next child's mark is not swallowed", () => {
    expect(inOrder("roll order 42 point 5 18 20", ROLL, NEW_DICTATION, 50)).toEqual(["roll order", "aadhya 42.5*", "bikash 18*", "dhruv 20*"]);
    expect(inOrder("roll order 12 point 25 8")).toEqual(["roll order", "aadhya 12.25*", "bikash 8*"]);
    expect(said("Harsh 42 point 5")).toEqual(["harsh: 42.5"]);
  });

  it("moves the place when the screen saves a mark from the teacher's answer to a question", () => {
    const started = readSpokenMarks("roll order", ROLL, 25).dictation;
    const answered = markSaved(started, ROLL, "dhruv");
    expect(answered.next).toBe("ishaan");
    expect(inOrder("14", ROLL, answered)).toEqual(["ishaan 14*"]);
    expect(inOrder("undo", ROLL, answered)).toEqual(["undo dhruv"]);
  });
});

describe("taking a mark back", () => {
  it("drops a mark heard in the same breath that was never saved, instead of taking back an earlier one", () => {
    // Diya is not on this sheet, so "Diya forty" saved nothing; "no" must not undo Viraj.
    expect(said("Viraj 30, Diya forty, no, Riya forty")).toEqual(["viraj: 30", "riya: 40"]);
    expect(said("Viraj 30, Aarav 42 scratch that")).toEqual(["viraj: 30"]);
  });

  it("clears a question still showing from the stretch before, rather than a saved mark", () => {
    const asked = readSpokenMarks("Viraj 30, Aarav 42", SHEET, 50);
    expect(asked.dictation.open).toBe(true);
    const next = readSpokenMarks("scratch that", SHEET, 50, asked.dictation);
    expect(next.entries).toEqual([{ kind: "undo", heard: "scratch that", studentId: null }]);
    expect(readSpokenMarks("undo", SHEET, 50, next.dictation).entries).toEqual([{ kind: "undo", heard: "undo", studentId: "viraj" }]);
  });

  it("takes back a mark from the stretch before when the next one opens with 'no'", () => {
    const first = readSpokenMarks("Viraj forty", SHEET, 50);
    expect(readSpokenMarks("no, Riya forty", SHEET, 50, first.dictation).entries.map((e) => e.kind)).toEqual(["undo", "mark"]);
    // A "no" with no mark before it is neither a correction nor part of a name.
    expect(said("no, Riya forty")).toEqual(["riya: 40"]);
  });

  it("says there is nothing to take back when nothing was saved", () => {
    expect(readSpokenMarks("undo", SHEET, 50).entries).toEqual([{ kind: "undo", heard: "undo", studentId: null }]);
  });
});

describe("names the self-check found hard", () => {
  it("reads 'nil' as Neel after a surname or a roll number when a mark follows", () => {
    const sheet: SheetChild[] = [...SHEET, { studentId: "neel", name: "Neel Joshi", rollNo: "30" }];
    const read = (t: string) => readSpokenMarks(t, sheet, 50).entries.map((e) => (e.kind === "mark" && e.match.kind === "one" ? `${e.match.studentId} ${e.mark}` : e.kind));
    expect(read("Joshi Nil twelve")).toEqual(["neel 12"]);
    expect(read("roll 30 nil twelve")).toEqual(["neel 12"]);
    expect(read("Harsh nil")).toEqual(["harsh 0"]);
  });

  it("asks which child when two children's names are two spellings of one name", () => {
    const sheet: SheetChild[] = [
      { studentId: "faiz", name: "Mohammed Faiz", rollNo: "1" },
      { studentId: "ali", name: "Mohammad Ali", rollNo: "2" },
      { studentId: "rohit", name: "Rohit Jain", rollNo: "3" },
      { studentId: "mohit", name: "Mohit Jain", rollNo: "4" },
      { studentId: "harsh", name: "Harsh Verma", rollNo: "5" },
      { studentId: "harsha", name: "Sri Harsha Reddy", rollNo: "6" },
    ];
    const read = (t: string) => readSpokenMarks(t, sheet, 50).entries.map((e) => (e.kind === "mark" ? (e.match.kind === "one" ? e.match.studentId : e.match.kind) : e.kind));
    expect(read("Mohammed 40")).toEqual(["several"]);
    expect(read("Mohammad 40")).toEqual(["several"]);
    expect(read("Mohammed Faiz 40")).toEqual(["faiz"]);
    // Different names one letter apart: the one said wins.
    expect(read("Rohit 40, Mohit 30")).toEqual(["rohit", "mohit"]);
    expect(read("Harsh 40, Harsha 30")).toEqual(["harsh", "harsha"]);
  });

  it("matches a name written with an apostrophe or a hyphen", () => {
    const sheet: SheetChild[] = [
      { studentId: "joel", name: "Joel D'Souza", rollNo: "1" },
      { studentId: "mary", name: "Mary-Ann Thomas", rollNo: "2" },
    ];
    const read = (t: string) => readSpokenMarks(t, sheet, 50).entries.map((e) => (e.kind === "mark" && e.match.kind === "one" ? `${e.match.studentId} ${e.mark}` : e.kind));
    expect(read("Joel D'Souza 37, D’Souza 38, Dsouza 39")).toEqual(["joel 37", "joel 38", "joel 39"]);
    expect(read("Mary-Ann 41, Mary Ann 42")).toEqual(["mary 41", "mary 42"]);
  });

  it("drops words it could not place on 'undo', instead of an earlier mark", () => {
    const first = readSpokenMarks("Harsh 42", SHEET, 50);
    const next = readSpokenMarks("17 undo", SHEET, 50, first.dictation);
    expect(next.entries).toEqual([]);
    expect(next.dictation.saved.map((s) => s.studentId)).toEqual(["harsh"]);
    // An unclear stretch, then "undo" in the next: the unclear words are cleared, not Harsh's mark.
    const unclear = readSpokenMarks("17", SHEET, 50, first.dictation);
    expect(readSpokenMarks("undo", SHEET, 50, unclear.dictation).entries).toEqual([{ kind: "undo", heard: "undo", studentId: null }]);
  });

  it("gives a bare mark straight after a correction to the child corrected", () => {
    expect(said("Harsh 42, no, 44")).toEqual(["harsh: 42", "undo", "harsh: 44"]);
    expect(said("Harsh 42 scratch that 44 Viraj 40")).toEqual(["harsh: 42", "undo", "harsh: 44", "viraj: 40"]);
    expect(said("Sakshi 55, no, 50")).toEqual(["sakshi: 50"]);
    // Across two stretches of speech too.
    const first = readSpokenMarks("Sakshi 55", SHEET, 50);
    expect(readSpokenMarks("no, fifty", SHEET, 50, first.dictation).entries.map((e) => (e.kind === "mark" && e.match.kind === "one" ? `${e.match.studentId} ${e.mark}` : e.kind))).toEqual(["undo", "sakshi 50"]);
    // Not once something else was said.
    expect(said("Harsh 42 undo Viraj 40 44")).toEqual(["harsh: 42", "undo", "viraj: 40", "unclear"]);
  });
});

// The voice trial of 22 December 2026 (#1550): nine of the 91 spoken marks
// found no child because the speech service spelt the name a little
// differently from the class list, and one ran a roll number into its mark.
describe("a name the speech service spelt a little differently (#1550)", () => {
  const TRIAL_SHEET: SheetChild[] = [
    "Aadhya Menon", "Aarav Sharma", "Aarav Gupta", "Aditya Deshpande", "Ananya Chatterjee", "Anjali Nair", "Bikash Gogoi", "Dhruv Shah",
    "Diya Mukherjee", "Gurpreet Kaur", "Harjot Singh", "Harsh Verma", "Hetvi Patel", "Ishaan Malhotra", "Ishita Bose", "Joel D'Souza",
    "Karthikeyan Subramanian", "Kavin Raj", "Khushi Agarwal", "Lakshmi Venkataraman", "Lalremruata Hmar", "Mohammed Faiz", "Neel Joshi",
    "Nikhil Kumar", "Prajwal Gowda", "Priya Sharma", "Riya Kaur", "Sai Kulkarni", "Sakshi Iyer", "Siddharth Rao", "Souvik Banerjee",
    "Sri Harsha Reddy", "Subhashree Mohanty", "Tanvi Pillai", "Tenzin Dolma", "Vaishnavi Krishnan", "Varun Thakur", "Viraj Singh",
    "Yash Bhatia", "Zoya Khan",
  ].map((name, i) => ({ studentId: `roll-${i + 1}`, name, rollNo: String(i + 1) }));
  const on = (sheet: SheetChild[]) => (t: string) =>
    readSpokenMarks(t, sheet, 50).entries.map((e) => (e.kind === "mark" ? `${e.match.kind === "one" ? e.match.studentId : e.match.kind} ${e.mark}` : e.kind));

  it("puts the mark on the one child the name fits, as the trial heard Aadya, Shri Harsha, Lalremurata, Savik and Pranjwal Prajwal", () => {
    const read = on(TRIAL_SHEET);
    expect(read("Aadya 42.")).toEqual(["roll-1 42"]);
    expect(read("Shri Harsha 27.")).toEqual(["roll-32 27"]);
    expect(read("Lalremurata 31.")).toEqual(["roll-21 31"]);
    expect(read("Savik 36.")).toEqual(["roll-31 36"]);
    expect(read("Pranjwal Prajwal 28.")).toEqual(["roll-25 28"]);
  });

  it("never mixes up Aadhya and Aditya, however either is spelt, when both are in the Section", () => {
    const read = on(TRIAL_SHEET);
    for (const aadhya of ["Aadhya", "Aadya", "Adhya", "Adya", "Aadhyaa", "Aadhiya", "Aadhya Menon"]) {
      expect(read(`${aadhya} 42`), aadhya).toEqual(["roll-1 42"]);
    }
    for (const aditya of ["Aditya", "Adithya", "Aaditya", "Adittya", "Aditiya", "Aditya Deshpande"]) {
      expect(read(`${aditya} 29`), aditya).toEqual(["roll-4 29"]);
    }
    // A spelling halfway between the two fits both, so Rahat asks which.
    expect(read("Adiya 30")).toEqual(["several 30"]);
  });

  it("asks which child when a small slip could fit two children", () => {
    const read = on([
      { studentId: "souvik", name: "Souvik Banerjee", rollNo: "1" },
      { studentId: "sauvik", name: "Sauvik Das", rollNo: "2" },
    ]);
    expect(read("Savik 36")).toEqual(["several 36"]);
    // Souvik and Sauvik are one name sounding the same, whose spelling the speech service chose: said in full, each
    // still asks (the coordinator, 22 December 2026: two spellings of one sound in a Section are always asked).
    expect(read("Souvik 36, Sauvik 30")).toEqual(["several 36", "several 30"]);
    expect(read("Souvik Banerjee 36, Sauvik Das 30")).toEqual(["souvik 36", "sauvik 30"]);
  });

  it("never gives a different name's mark to the one child whose name is close to it", () => {
    // Only one of each pair is in the Section; the other name is said.
    for (const [said, onSheet] of [
      ["Aditya", "Aadhya Menon"],
      ["Aadhya", "Aditya Deshpande"],
      ["Divya", "Diya Mukherjee"],
      ["Diya", "Divya Rao"],
      ["Daya", "Diya Mukherjee"],
      ["Arun", "Arjun Mehta"],
      ["Tanya", "Tanvi Pillai"],
      ["Kavya", "Kavin Raj"],
      ["Riya", "Diya Mukherjee"],
      // Two whole letters apart (review of #1586): a name of seven to nine letters allows one.
      ["Mahendra", "Narendra Joshi"],
      ["Vaishali", "Vaishnavi Krishnan"],
      // Ten letters or more, two and a half and three slips apart: such a name allows two.
      ["Balakrishna", "Radhakrishna Iyer"],
      ["Bhagyalakshmi", "Dhanalakshmi Rao"],
    ]) {
      expect(on([{ studentId: "x", name: onSheet!, rollNo: "1" }])(`${said} 40`), `${said} with only ${onSheet}`).toEqual(["none 40"]);
    }
  });

  it("puts every trial child's mark on that child when the name is said as written", () => {
    const read = on(TRIAL_SHEET);
    for (const c of TRIAL_SHEET) {
      expect(read(`${c.name} 20`), c.name).toEqual([`${c.studentId} 20`]);
    }
  });

  // The review of #1586: reading "Roll 1748" as roll 17, forty-eight is a guess, so the screen asks
  // "Roll 17, 48?" with that one child to tap, and saves nothing until the teacher taps.
  it("asks before saving 'Roll 1748' as roll 17, forty-eight, when only one split fits the sheet", () => {
    const reading = readSpokenMarks("Roll 1748.", TRIAL_SHEET, 50);
    expect(reading.entries).toEqual([
      expect.objectContaining({ kind: "mark", mark: "48", match: { kind: "several", studentIds: ["roll-17"] } }),
    ]);
  });

  it("asks only about the split roll number: 'Roll 1748, Riya 40' asks about roll 17 and gives Riya her 40", () => {
    expect(on(TRIAL_SHEET)("Roll 1748, Riya 40")).toEqual(["several 48", "roll-27 40"]);
  });

  it("never splits a two-figure roll number, or one followed by got or has, into a roll and a mark", () => {
    // Forty children, out of 50: "42" could be roll 4 and a 2, but it is a roll number by itself.
    const read = on(TRIAL_SHEET);
    expect(read("Roll 42 got 30")).toEqual(["none 30"]);
    expect(read("Roll 42.")).toEqual([]);
    // Roll 23 is not in this teaching group: the 40 is its mark, not roll 2 and a 3.
    const withoutRoll23 = TRIAL_SHEET.filter((c) => c.rollNo !== "23");
    expect(on(withoutRoll23)("Roll 23 has 40")).toEqual(["none 40"]);
    expect(on(withoutRoll23)("Roll 231 has 40")).toEqual(["none 40"]);
  });

  // Round 2 of the review of #1586: another child's name, said by mistake, is asked about even when only one child is
  // a slip from it, and so is a name said twice when the second word names nobody here.
  it("asks about Harpreet when only Gurpreet is on the sheet, and about 'Rohit, Mohit' when only Rohit is", () => {
    expect(on([{ studentId: "gurpreet", name: "Gurpreet Kaur", rollNo: "1" }])("Harpreet 40")).toEqual(["several 40"]);
    expect(on([{ studentId: "rohit", name: "Rohit Sharma", rollNo: "1" }])("Rohit, Mohit 40")).toEqual(["none 40"]);
  });

  it("drops a name said twice only when the first word fits no other child", () => {
    const read = on([
      { studentId: "rohit", name: "Rohit Sharma", rollNo: "1" },
      { studentId: "mohit", name: "Mohit Verma", rollNo: "2" },
      { studentId: "dev", name: "Dev Patel", rollNo: "3" },
      { studentId: "devansh", name: "Devansh Rao", rollNo: "4" },
    ]);
    expect(read("Rohit, Mohit 40")).toEqual(["none 40"]);
    expect(read("Dev, Devansh 40")).toEqual(["none 40"]);
    expect(on([{ studentId: "devansh", name: "Devansh Rao", rollNo: "4" }])("Dev, Devansh 40")).toEqual(["devansh 40"]);
    expect(on(TRIAL_SHEET)("Pranjwal Prajwal 28.")).toEqual(["roll-25 28"]);
  });

  it("asks rather than splits a roll number that could be read two ways", () => {
    // Roll 1, 25 and roll 12, 5 both fit a sheet with forty children and a maximum of 50.
    const reading = readSpokenMarks("Roll 125.", TRIAL_SHEET, 50);
    expect(reading.entries).toEqual([]);
    expect(reading.leftover).toBe("roll 125");
  });

  it("keeps a roll number whole when a child has that roll number", () => {
    const sheet: SheetChild[] = [...TRIAL_SHEET, { studentId: "roll-1748", name: "Zara Ali", rollNo: "1748" }];
    expect(on(sheet)("Roll 1748, 40")).toEqual(["roll-1748 40"]);
    expect(readSpokenMarks("Roll 1748.", sheet, 50).entries).toEqual([]);
  });
});

describe("a spoken mark is read whole or not at all (#1863; the coordinator, 26 December 2026)", () => {
  /** What happens to the named child's box: the mark written, or "empty" with the words Rahat asks about. */
  const box = (words: string, max = 50) =>
    readSpokenMarks(`Harsh ${words}`, SHEET, max).entries.map((e) => (e.kind !== "mark" ? e.kind : e.problem === "not_whole" ? `empty: "${e.mark}"` : `${e.mark}${e.problem ? ` (${e.problem})` : ""}`));

  it.each([
    ["twenty and three quarters", "20.75"],
    ["20 and 3 quarters", "20.75"],
    ["twenty and three quarter marks", "20.75"],
    ["twenty and three fourths", "20.75"],
    ["twenty and a three quarters", "20.75"],
    ["twenty three and three quarters", "23.75"],
    ["three and three quarters", "3.75"],
    ["three quarters", "0.75"],
    ["got three quarters of a mark", "0.75"],
    ["one quarter", "0.25"],
    ["one half", "0.5"],
    ["twenty and one quarter", "20.25"],
    ["twenty and quarter", "20.25"],
    ["twenty and one half", "20.5"],
    ["20¾", "20.75"],
    ["20 ½", "20.5"],
    ["20¼", "20.25"],
    // The speech service may put a comma where she only breathed.
    ["twenty, and three quarters", "20.75"],
    ["twenty, and a half", "20.5"],
    ["twenty marks and a half", "20.5"],
    ["twenty marks and three quarters", "20.75"],
  ])("writes the whole of %j", (words, mark) => {
    expect(box(words)).toEqual([mark]);
    expect(said(`Harsh ${words}, Viraj 40`)).toEqual([`harsh: ${mark}`, "viraj: 40"]);
  });

  it.each([
    // 23 and a quarter, or 20 and three quarters: she is asked, and neither is written.
    ["twenty three quarters", "twenty three quarters"],
    ["twenty one quarter", "twenty one quarter"],
    ["twenty half", "twenty half"],
    ["twenty a half", "twenty a half"],
    ["twenty two half", "twenty two half"],
    ["twenty, three quarters", "twenty three quarters"],
    ["twenty marks half", "twenty marks half"],
    ["two and two thirds", "two and two thirds"],
    ["twenty and a third", "twenty and a third"],
    ["twenty and three fifths", "twenty and three fifths"],
    ["twenty point", "twenty point"],
    ["twenty point oh five", "twenty point oh five"],
    ["42 point 2 5", "42 point 2 5"],
    ["20 3/4", "20 3 out of 4"],
    ["3/4", "3 out of 4"],
    ["one twenty five", "one twenty five"],
    ["two fifty", "two fifty"],
    ["one hundred and five", "one hundred and five"],
    ["one hundred twenty five and a half", "one hundred twenty five and a half"],
    ["one thousand", "one thousand"],
    ["twenty and three", "twenty and three"],
    ["forty 2", "forty 2"],
    ["four two", "four two"],
    ["one zero five", "one zero five"],
    ["one oh five", "one oh five"],
    ["1 oh 5", "1 oh 5"],
    ["20 2/3", "20 2 out of 3"],
    ["23 1/3", "23 1 out of 3"],
    ["twenty, and two thirds", "twenty and two thirds"],
    ["twenty, and a third", "twenty and a third"],
    ["twenty third", "twenty third"],
    ["twenty and three halves", "twenty and three halves"],
    ["zero half", "zero half"],
    ["twenty, and three halves", "twenty and three halves"],
    ["two thirds", "two thirds"],
    ["4 120", "4 120"],
  ])("leaves the box empty for %j", (words, asked) => {
    expect(box(words, 150)).toEqual([`empty: "${asked}"`]);
    // The words left out never spoil the next child's name or mark.
    expect(said(`Harsh ${words}, Viraj 40`, 150)).toEqual([`harsh: ${asked} (not_whole)`, "viraj: 40"]);
  });

  it("keeps a mark when an 'oh' after it is no figure", () => {
    expect(said("Harsh twenty oh, Viraj 40")).toContain("harsh: 20");
    expect(said("Harsh twenty oh Viraj 40")).toContain("harsh: 20");
  });

  it("keeps a mark with a half or quarters whatever comes straight after it", () => {
    for (const words of ["marks", "of a mark", "upon fifty", "by 50", "out of fifty", "next", "then", "and"]) expect([words, said(`Harsh twenty and three quarters ${words} Viraj 40`)]).toEqual([words, ["harsh: 20.75", "viraj: 40"]]);
    expect(said("Harsh twenty and three quarters roll 24 40")).toEqual(["harsh: 20.75", "viraj: 40"]);
    // A name Rahat cannot place, and a child whose name is an everyday word.
    expect(said("Harsh twenty and three quarters Swavik 40")).toEqual(["harsh: 20.75", "nobody: 40"]);
    const sheet: SheetChild[] = [...SHEET, { studentId: "happy", name: "Happy Gill", rollNo: "30" }];
    expect(inOrder("Harsh twenty and three quarters Happy 40", sheet, NEW_DICTATION, 50)).toEqual(["harsh 20.75", "happy 40"]);
    expect(inOrder("roll order 20 and three quarters two, 18")).toEqual(["roll order", "aadhya 20.75*", "bikash 2*", "dhruv 18*"]);
    expect(inOrder("roll order 20 and three quarters absent")).toEqual(["roll order", "aadhya 20.75*", "bikash absent*"]);
    expect(box("four and a half 5")).toEqual(["4.5", "unclear"]);
  });

  it("takes 'five out of five' as five marks, for it is no part of a mark", () => {
    expect(box("five out of five")).toEqual(["5"]);
    expect(box("5/5")).toEqual(["5"]);
  });

  it("takes 'three out of four' and '3/4' as three marks on a test out of 4", () => {
    expect(box("three out of four", 4)).toEqual(["3"]);
    expect(box("3/4", 4)).toEqual(["3"]);
  });

  it("never gives a part of one child's mark to the next child in roll order", () => {
    expect(inOrder("roll order twenty and three quarters, 18")).toEqual(["roll order", "aadhya 20.75*", "bikash 18*"]);
    // Not read whole: the box stays empty, and the marks after it wait for a name.
    expect(inOrder("roll order twenty three quarters, 18")).toEqual(["roll order", "aadhya twenty three quarters* (not_whole)", "unclear"]);
    expect(inOrder("roll order twenty two thirds 18, Dhruv 12, 11")).toEqual(["roll order", "aadhya twenty two thirds* (not_whole)", "unclear", "dhruv 12", "ishaan 11*"]);
    expect(inOrder("roll order 20 half 18")).toEqual(["roll order", "aadhya 20 half* (not_whole)", "unclear"]);
    expect(inOrder("roll order 20, three quarters, 18")).toEqual(["roll order", "aadhya 20 three quarters* (not_whole)", "unclear"]);
    expect(inOrder("roll order 18, 20, half, 11")).toEqual(["roll order", "aadhya 18*", "bikash 20 half* (not_whole)", "unclear"]);
    expect(inOrder("roll order 20 2/3, 18")).toEqual(["roll order", "aadhya 20 2 out of 3* (not_whole)", "unclear"]);
    // Only the child whose mark is not whole is asked about.
    expect(inOrder("roll order eighteen twenty half")).toEqual(["roll order", "aadhya 18*", "bikash twenty half* (not_whole)"]);
    expect(inOrder("roll order 18 twenty three quarters")).toEqual(["roll order", "aadhya 18*", "bikash twenty three quarters* (not_whole)"]);
    // The total after a sign is nobody's mark.
    expect(inOrder("roll order 20½/25, 18")).toEqual(["roll order", "aadhya 20.5*", "bikash 18*"]);
    // With no number before it, it is a mark of its own.
    expect(inOrder("roll order three quarters, absent, one half")).toEqual(["roll order", "aadhya 0.75*", "bikash absent*", "dhruv 0.5*"]);
  });

  it("asks in roll order when two marks can be one mark above a hundred", () => {
    expect(inOrder("roll order one hundred and five", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya one hundred and five* (not_whole)"]);
    expect(inOrder("roll order one twenty five", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya one twenty five* (not_whole)"]);
    expect(inOrder("roll order one oh five", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya one oh five* (not_whole)"]);
    expect(inOrder("roll order one zero five", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya one zero* (not_whole)", "unclear"]);
    // These are no way to say one mark.
    expect(inOrder("roll order 0.5 18", ROLL, NEW_DICTATION, 100)).toEqual(["roll order", "aadhya 0.5*", "bikash 18*"]);
    expect(inOrder("roll order 4.5 18", ROLL, NEW_DICTATION, 500)).toEqual(["roll order", "aadhya 4.5*", "bikash 18*"]);
    expect(inOrder("roll order 1 5", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya 1*", "bikash 5*"]);
    expect(inOrder("roll order 0 40", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya 0*", "bikash 40*"]);
    expect(inOrder("roll order 100 120", ROLL, NEW_DICTATION, 500)).toEqual(["roll order", "aadhya 100*", "bikash 120*"]);
    expect(inOrder("roll order four and a half eighteen", ROLL, NEW_DICTATION, 500)).toEqual(["roll order", "aadhya 4.5*", "bikash 18*"]);
    expect(inOrder("roll order three and three quarters 18", ROLL, NEW_DICTATION, 500)).toEqual(["roll order", "aadhya 3.75*", "bikash 18*"]);
    expect(inOrder("roll order 106 6", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya 106*", "bikash 6*"]);
    // On a test out of 100 they can only be two children's.
    expect(inOrder("roll order one hundred five", ROLL, NEW_DICTATION, 100)).toEqual(["roll order", "aadhya 100*", "bikash 5*"]);
    expect(inOrder("roll order one twenty five", ROLL, NEW_DICTATION, 100)).toEqual(["roll order", "aadhya 1*", "bikash 25*"]);
    // A comma or a full stop keeps them apart.
    expect(inOrder("roll order one hundred, five", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya 100*", "bikash 5*"]);
  });

  it("asks in roll order about 'point zero five', and gives a figure after another decimal to the next child", () => {
    expect(inOrder("roll order 32 point zero five, 18", ROLL, NEW_DICTATION, 50)).toEqual(["roll order", "aadhya 32 point zero five* (not_whole)", "unclear"]);
    expect(inOrder("roll order 42.5 5", ROLL, NEW_DICTATION, 50)).toEqual(["roll order", "aadhya 42.5*", "bikash 5*"]);
    expect(inOrder("roll order 42 point zero 18", ROLL, NEW_DICTATION, 50)).toEqual(["roll order", "aadhya 42.0*", "bikash 18*"]);
  });

  it("takes back a mark when a pause cut its half or its quarters off", () => {
    const next = (first: string, then: string, sheet = SHEET) => {
      const heard = readSpokenMarks(first, sheet, 50);
      return inOrder(then, sheet, heard.dictation, 50);
    };
    expect(next("Harsh twenty", "and three quarters")).toEqual(["undo harsh", "harsh and three quarters (not_whole)"]);
    expect(next("Harsh twenty and", "three quarters of a mark. Viraj 40")).toEqual(["undo harsh", "harsh three quarters (not_whole)", "viraj 40"]);
    expect(next("Harsh twenty", "and a half, no, twenty and a half")).toEqual(["undo harsh", "harsh 20.5"]);
    expect(next("Aarav twenty", "and a half")).toEqual(["undo -", "unclear"]);
    // A pause again before the mark she says instead: it is still that child's.
    const cut = readSpokenMarks("and a half", SHEET, 50, readSpokenMarks("Harsh twenty", SHEET, 50).dictation);
    expect(inOrder("no, twenty point five", SHEET, cut.dictation, 50)).toEqual(["undo -", "harsh 20.5"]);
    // In roll order the place goes back to that child, and a bare mark waits for a name.
    expect(next("roll order 18 20", "and a half, 11, Dhruv 12", ROLL)).toEqual(["undo bikash", "bikash and a half (not_whole)", "unclear", "dhruv 12"]);
    // Talk in the room takes nothing back.
    expect(next("Harsh twenty", "half the class is absent")).not.toContain("undo harsh");
    expect(next("Harsh twenty", "half of you sit down")).toEqual([]);
    expect(next("Harsh twenty", "a quarter of the class has gone")).toEqual([]);
    expect(next("Harsh twenty", "Third, Viraj 40")).not.toContain("undo harsh");
    // A number of nobody's came after Harsh's mark, so the half is not his.
    expect(next("Harsh twenty, thirty", "and a half")).toEqual([]);
    // Nor does a half after something that was not a mark, or not a whole number.
    expect(next("Harsh twenty undo", "and a half")).toEqual([]);
    expect(next("roll order absent", "three quarters", ROLL)).toEqual(["bikash 0.75*"]);
    expect(next("roll order full marks", "three quarters", ROLL)).toEqual(["bikash 0.75*"]);
    expect(next("roll order 20.5", "three quarters", ROLL)).toEqual(["bikash 0.75*"]);
    expect(next("Harsh twenty, roll order", "three quarters", ROLL)).toEqual(["aadhya 0.75*"]);
    // The next name or mark, or the total, may follow the half with no pause.
    expect(next("roll order 20", "and three quarters 18", ROLL)).toEqual(["undo aadhya", "aadhya and three quarters (not_whole)", "unclear"]);
    expect(next("Harsh twenty", "and three quarters Viraj 40")).toEqual(["undo harsh", "harsh and three quarters (not_whole)", "viraj 40"]);
    expect(next("Harsh twenty", "and a half out of fifty, Viraj 40")).toEqual(["undo harsh", "harsh and a half (not_whole)", "viraj 40"]);
    expect(next("Harsh twenty", "and two thirds. Viraj 40")).toEqual(["undo harsh", "harsh and two thirds (not_whole)", "viraj 40"]);
  });

  it("keeps a half or quarters with their mark over an \"um\", an \"okay\" or a breath after the \"and\"", () => {
    for (const between of [", um, and", " um and", " and um", " and,", " okay and", " marks, uh, and"]) {
      expect([between, said(`Harsh twenty${between} three quarters, Viraj 40`)]).toEqual([between, ["harsh: 20.75", "viraj: 40"]]);
      expect([between, inOrder(`roll order twenty${between} a half, 18`)]).toEqual([between, ["roll order", "aadhya 20.5*", "bikash 18*"]]);
    }
    // With no "and" it can be two marks, so she is asked.
    expect(inOrder("roll order twenty um three quarters")).toEqual(["roll order", "aadhya twenty um three quarters* (not_whole)"]);
    // Cut off by a pause, with the "um" before it or by itself.
    const roll = (...pieces: string[]) => pieces.reduce<{ dictation: Dictation; out: string[] }>((s, piece) => ({ out: inOrder(piece, ROLL, s.dictation, 50), dictation: readSpokenMarks(piece, ROLL, 50, s.dictation).dictation }), { dictation: NEW_DICTATION, out: [] }).out;
    expect(roll("roll order twenty", "um, and a half")).toEqual(["undo aadhya", "aadhya and a half (not_whole)"]);
    expect(roll("roll order twenty", "um", "and a half")).toEqual(["undo aadhya", "aadhya and a half (not_whole)"]);
    expect(roll("roll order twenty and", "um, three quarters")).toEqual(["undo aadhya", "aadhya three quarters (not_whole)"]);
    // "Next" ends the mark, "got" starts another one, and talk stays talk.
    expect(inOrder("roll order twenty, got three quarters, 18")).toEqual(["roll order", "aadhya 20*", "bikash 0.75*", "dhruv 18*"]);
    expect(roll("roll order twenty", "next", "three quarters")).toEqual(["bikash 0.75*"]);
    expect(inOrder("roll order twenty, next, three quarters")).toEqual(["roll order", "aadhya 20*", "bikash 0.75*"]);
    for (const talk of ["Okay, half of you sit down", "So half the class is late", "Now, half pants not allowed"]) expect([talk, said(`Harsh twenty. ${talk}`)[0]]).toEqual([talk, "harsh: 20"]);
  });

  it("does not take \"the\", \"so\" or \"now\" for an \"um\": the talk after them leaves the mark before it", () => {
    expect(said("Harsh twenty, and the fourth one is Viraj, forty")).toEqual(["harsh: 20", "nobody: 1", "viraj: 40"]);
    expect(said("Harsh twenty. And now half sleeves are not allowed")).toEqual(["harsh: 20"]);
    // After a pause the 20 is not taken back: there is no "undo".
    const { dictation } = readSpokenMarks("Harsh twenty", SHEET, 50);
    expect(readSpokenMarks("So three quarter sleeves are allowed", SHEET, 50, dictation).entries.map((e) => e.kind)).toEqual(["unclear"]);
  });

  it("takes back only the mark whose half a pause cut off, never another child's", () => {
    const heard = readSpokenMarks("Viraj 40, Harsh twenty", SHEET, 50).dictation;
    // Harsh's mark was not saved after all (the connection failed), so there is nothing to take back.
    const failed = { ...heard, saved: heard.saved.filter((s) => s.studentId !== "harsh") };
    expect(inOrder("and a half", SHEET, failed, 50)).toEqual(["harsh and a half (not_whole)"]);
    // A tap answered an older question after Harsh's mark.
    const tapped = markSaved(heard, SHEET, "aarav-s");
    expect(inOrder("and a half", SHEET, tapped, 50)).toEqual(["undo harsh", "harsh and a half (not_whole)"]);
    expect(readSpokenMarks("and a half", SHEET, 50, tapped).dictation.saved.map((s) => s.studentId)).toEqual(["viraj", "aarav-s"]);
  });

  it("does not add talk after a full stop to the mark before it", () => {
    expect(said("Harsh twenty. And half of you sit down.")).toContain("harsh: 20");
    expect(said("Harsh twenty. Half the class is late.")).toContain("harsh: 20");
    expect(said("Harsh twenty. Third row, sit down.")).toContain("harsh: 20");
    expect(said("Harsh twenty. Half holiday today.")).toContain("harsh: 20");
  });

  it("never joins a half written as a sign to the mark before a comma or a full stop", () => {
    // Bikash's half: Aadhya is asked about, as for "18, half, 11", and the 11 waits for a name.
    expect(inOrder("roll order 18, ½, 11")).toEqual(["roll order", "aadhya 18 one half* (not_whole)", "unclear"]);
    expect(inOrder("roll order 18; ¾/25, 11")).toEqual(["roll order", "aadhya 18 three quarters* (not_whole)", "unclear"]);
    expect(said("Harsh 18. ½ Viraj 4")).toEqual(["harsh: 18 one half (not_whole)", "viraj: 4"]);
    // Straight after the figure, or after an "and", it is that mark's.
    expect(said("Harsh 18 ½, Viraj 4¼")).toEqual(["harsh: 18.5", "viraj: 4.25"]);
    expect(said("Harsh 18 and ½, Viraj 4")).toEqual(["harsh: 18.5", "viraj: 4"]);
    expect(said("Harsh ½, Viraj 4")).toEqual(["harsh: 0.5", "viraj: 4"]);
    expect(inOrder("½", SHEET, readSpokenMarks("Harsh 20", SHEET, 50).dictation, 50)).toEqual(["undo harsh", "harsh one half (not_whole)"]);
  });

  describe("with a Kartar, whom the speech service writes as \"Quarter\"", () => {
    const KARTAR: SheetChild[] = [...SHEET, { studentId: "kartar", name: "Kartar Singh", rollNo: "30" }];
    const read = (words: string, dictation = NEW_DICTATION) => inOrder(words, KARTAR, dictation, 50);
    const then = (first: string, next: string) => read(next, readSpokenMarks(first, KARTAR, 50).dictation);

    it("never takes his name for a quarter of the mark before it", () => {
      expect(read("Harsh twenty and Quarter Singh forty")).toEqual(["harsh 20", "none 40"]);
      expect(read("Harsh twenty and Quarter Singh")).toEqual(["harsh 20"]);
      expect(read("Harsh twenty. Quarter forty")).toEqual(["harsh 20", "none 40"]);
      expect(read("Harsh twenty and Quarter, forty")).toEqual(["harsh 20", "none 40"]);
      expect(read("Harsh marks twenty and Quarter marks forty")).toEqual(["harsh 20", "none 40"]);
      expect(then("Harsh twenty", "Quarter Singh forty")).toEqual(["none 40"]);
      expect(then("Harsh twenty", "and Quarter got forty")).toEqual(["none 40"]);
      expect(read("roll order 20, Quarter Singh forty")).toEqual(["roll order", "aarav-s 20*", "none 40"]);
      expect(read("roll order 20 and Quarter got forty")).toEqual(["roll order", "aarav-s 20*", "none 40"]);
    });

    it("knows his name however the school spells it", () => {
      for (const name of ["Kartar", "Karthar", "Kartaar", "Karter", "Carter", "Cartar"]) {
        const sheet = [...SHEET, { studentId: "his", name: `${name} Singh`, rollNo: "30" }];
        expect([name, inOrder("Harsh twenty and Quarter Singh forty", sheet, NEW_DICTATION, 50)]).toEqual([name, ["harsh 20", "none 40"]]);
      }
    });

    it("still reads a quarter where nothing says it is his name", () => {
      expect(read("Harsh twenty and quarter, Viraj 40")).toEqual(["harsh 20.25", "viraj 40"]);
      expect(read("Harsh twenty and quarter Viraj 40")).toEqual(["harsh 20.25", "viraj 40"]);
      expect(read("Harsh twenty and quarter Aarav 40")).toEqual(["harsh 20.25", "several 40"]);
      expect(read("Harsh twenty and a quarter Kartar 40")).toEqual(["harsh 20.25", "kartar 40"]);
      expect(read("Harsh twenty and one quarter Singh 40")).toEqual(["harsh 20.25", "several 40"]);
      expect(read("Kartar twenty and three quarters")).toEqual(["kartar 20.75"]);
      // Nor is a half ever his name.
      expect(read("Harsh twenty marks and half")).toEqual(["harsh 20.5"]);
      expect(read("roll order 20 marks and half 18")).toEqual(["roll order", "aarav-s 20.5*", "harsh 18*"]);
      expect(read("roll order 20 and quarter, 18")).toEqual(["roll order", "aarav-s 20.25*", "harsh 18*"]);
      // With no Kartar on the sheet it is always a quarter.
      expect(said("Harsh twenty and quarter Viraj 40")).toEqual(["harsh: 20.25", "viraj: 40"]);
      expect(inOrder("roll order 20 and quarter 18")).toEqual(["roll order", "aadhya 20.25*", "bikash 18*"]);
    });

    it("asks where it can be either", () => {
      for (const words of ["quarter 18", "Quarter marks 18", "Quarter, marks 18"]) expect([words, read(`roll order 20 and ${words}`)]).toEqual([words, ["roll order", "aarav-s 20 and quarter* (not_whole)", "unclear"]]);
      // The words end there, so his mark may still come: with or without a full stop, or a sound after it.
      for (const end of ["", ".", ", um", " okay."]) expect([end, read(`Harsh twenty and Quarter${end}`)]).toEqual([end, ["harsh twenty and quarter (not_whole)"]]);
      expect(then("Harsh twenty", "quarter")).toEqual(["undo harsh", "harsh quarter (not_whole)"]);
      // His surname after a comma or misheard, or his roll number, can go with either.
      expect(read("Harsh twenty and Quarter, Singh forty")).toEqual(["harsh twenty and quarter (not_whole)", "several 40"]);
      expect(read("Harsh twenty and Quarter Sing forty")).toEqual(["harsh twenty and quarter (not_whole)", "several 40"]);
      expect(read("Harsh twenty and Quarter roll 30 forty")).toEqual(["harsh twenty and quarter (not_whole)", "kartar 40"]);
    });

    it("keeps a half or quarters of the mark before his name", () => {
      expect(read("Harsh twenty, and a half Quarter forty")).toEqual(["harsh 20.5", "none 40"]);
      expect(read("Harsh twenty, three quarters Quarter Singh forty")).toEqual(["harsh twenty three quarters (not_whole)", "none 40"]);
      expect(then("Harsh twenty", "and a half Quarter forty")).toEqual(["undo harsh", "harsh and a half (not_whole)", "none 40"]);
      expect(then("Harsh twenty", "and a half Quarter")).toEqual(["undo harsh", "harsh and a half (not_whole)"]);
      expect(then("Harsh twenty", "quarter Quarter forty")).toEqual(["undo harsh", "harsh quarter (not_whole)", "none 40"]);
    });

    it("asks when a child whose name sounds like a number comes after it", () => {
      const sheet = [...KARTAR, { studentId: "neel", name: "Neel Joshi", rollNo: "31" }];
      expect(inOrder("Harsh twenty and quarter nil forty", sheet, NEW_DICTATION, 50)).toEqual(["harsh twenty and quarter (not_whole)", "neel 40"]);
    });

    it("reads the quarter when his own name comes after it", () => {
      expect(read("Harsh twenty and quarter Kartar forty")).toEqual(["harsh 20.25", "kartar 40"]);
      expect(read("Harsh twenty and quarter, Kartar Singh forty")).toEqual(["harsh 20.25", "kartar 40"]);
      expect(then("Harsh twenty", "and quarter Kartar forty")).toEqual(["undo harsh", "harsh and quarter (not_whole)", "kartar 40"]);
    });

    it("reads the quarter when \"marks\", the total or \"next\" comes after it", () => {
      for (const words of ["marks", "marks.", "out of fifty", "upon 50", "by 50", "next", "then", "and"]) expect([words, read(`Harsh twenty and quarter ${words}`)]).toEqual([words, ["harsh 20.25"]]);
      expect(read("roll order 20 and quarter marks, 18")).toEqual(["roll order", "aarav-s 20.25*", "harsh 18*"]);
    });

    it("takes no other name for his: a Kothari or a Katara never makes a quarter a name", () => {
      for (const surname of ["Kothari", "Katara", "Katira", "Kattar", "Kather", "Kittur", "Kotur", "Kutter", "Cotter", "Khatri"]) {
        const sheet = [...SHEET, { studentId: "meera", name: `Meera ${surname}`, rollNo: "30" }];
        const heard = (words: string) => inOrder(words, sheet, NEW_DICTATION, 50);
        expect([surname, heard("Harsh twenty and quarter Meera forty")]).toEqual([surname, ["harsh 20.25", "meera 40"]]);
        expect([surname, heard("Harsh twenty and quarter")]).toEqual([surname, ["harsh 20.25"]]);
      }
    });

    it("asks when the first name of a child whose surname is heard so comes after it", () => {
      const sheet = [...SHEET, { studentId: "meera", name: "Meera Carter", rollNo: "30" }];
      // "Quarter Meera" can be her, on a list that writes surnames first, or Harsh's quarter and then her name.
      expect(inOrder("Harsh twenty and quarter Meera forty", sheet, NEW_DICTATION, 50)).toEqual(["harsh twenty and quarter (not_whole)", "meera 40"]);
    });
  });

  it("takes talk about \"half\" of anything else as talk, in the same breath or after a pause", () => {
    for (const talk of ["half pants not allowed", "half sleeves today", "half past nine", "quarter plates please", "half pants"]) {
      expect([talk, said(`Harsh twenty, ${talk}`)[0]]).toEqual([talk, "harsh: 20"]);
      expect([talk, inOrder(talk, SHEET, readSpokenMarks("Harsh twenty", SHEET, 50).dictation, 50)]).toEqual([talk, talk === "half past nine" ? ["none 9"] : []]);
    }
    // A child on the sheet, also by another spelling, or a name with a mark after it, is no talk.
    for (const name of ["Viraj", "Sidarth"]) expect(said(`Harsh twenty, half ${name}`)).toEqual(["harsh: twenty half (not_whole)"]);
    expect(said("Harsh twenty, three quarters um Viraj 40")).toEqual(["harsh: twenty three quarters (not_whole)", "viraj: 40"]);
    expect(said("Harsh twenty, and three quarters um Viraj 40")).toEqual(["harsh: 20.75", "viraj: 40"]);
    for (const next of ["Swavik 40", "Swavik Das got 40", "Swavik, 40"]) expect(said(`Harsh twenty, half ${next}`)).toEqual(["harsh: twenty half (not_whole)", "nobody: 40"]);
    expect(said("Harsh twenty, half pants. Swavik 40")).toEqual(["harsh: 20", "nobody: 40"]);
    // After an "and" or a count a word on no list can be a name, whose mark may come after a pause, so Rahat asks (#1930).
    expect(said("Harsh twenty and quarter Swavik")).toEqual(["harsh: twenty and quarter (not_whole)"]);
    expect(said("Harsh twenty, three quarters Swavik")).toEqual(["harsh: twenty three quarters (not_whole)"]);
    // An "and" after the half ends the mark.
    expect(said("Harsh twenty and quarter and Swavik")).toEqual(["harsh: 20.25"]);
    for (const part of ["and a half", "and half", "a half", "a quarter", "three quarters"]) {
      expect([part, inOrder(`${part} Swavik`, SHEET, readSpokenMarks("Harsh twenty", SHEET, 50).dictation, 50)]).toEqual([part, ["undo harsh", `harsh ${part} (not_whole)`]]);
    }
  });

  it("asks in roll order when two marks can be the highest mark of a test above a hundred", () => {
    expect(inOrder("roll order one hundred fifty", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya one hundred fifty* (not_whole)"]);
    expect(inOrder("roll order one fifty", ROLL, NEW_DICTATION, 150)).toEqual(["roll order", "aadhya one fifty* (not_whole)"]);
  });

  it("gives the mark said again to the same child", () => {
    expect(said("Harsh twenty three quarters, no, twenty point seven five, Viraj 40")).toEqual(["harsh: 20.75", "viraj: 40"]);
    expect(inOrder("roll order twenty three quarters, sorry, twenty and three quarters, 18")).toEqual(["roll order", "aadhya 20.75", "bikash 18*"]);
  });

  it("still reads a child whose name sounds like a number after a mark", () => {
    const sheet: SheetChild[] = [...SHEET, { studentId: "neel", name: "Neel Joshi", rollNo: "30" }];
    const read = readSpokenMarks("Harsh forty nil thirty", sheet, 50).entries;
    expect(read.map((e) => (e.kind === "mark" && e.match.kind === "one" ? `${e.match.studentId} ${e.mark}` : e.kind))).toEqual(["harsh 40", "neel 30"]);
  });
});

describe("the rarer ways a part of a mark is said are read whole or asked about (#1930)", () => {
  /** What each piece of speech gives, one after the other with a pause between them. */
  const heard = (pieces: string[], sheet: SheetChild[] = SHEET, max = 50) => {
    let dictation = NEW_DICTATION;
    return pieces.map((piece) => {
      const out = inOrder(piece, sheet, dictation, max);
      dictation = readSpokenMarks(piece, sheet, max, dictation).dictation;
      return out;
    });
  };

  it("asks for the mark when \"point five\" comes after a comma or a pause", () => {
    expect(said("Harsh twenty, point five. Viraj 40")).toEqual(["harsh: twenty point five (not_whole)", "viraj: 40"]);
    expect(said("Harsh 20, um, point 5. Viraj 40")).toEqual(["harsh: 20 um point 5 (not_whole)", "viraj: 40"]);
    expect(said("Harsh twenty marks and point two five, Viraj 40")).toEqual(["harsh: twenty marks and point two five (not_whole)", "viraj: 40"]);
    expect(inOrder("roll order twenty, point five, 18")).toEqual(["roll order", "aadhya twenty point five* (not_whole)", "unclear"]);
    expect(heard(["Harsh twenty", "point five, Viraj 40"])).toEqual([["harsh 20"], ["undo harsh", "harsh point five (not_whole)", "viraj 40"]]);
    expect(heard(["roll order 18 20", "point five, 11"], ROLL)).toEqual([["roll order", "aadhya 18*", "bikash 20*"], ["undo bikash", "bikash point five (not_whole)", "unclear"]]);
    expect(heard(["Aarav twenty", "point five"])[1]).toEqual(["undo -", "unclear"]);
    // Talk, and a mark that has its decimals already.
    expect(said("Harsh twenty. Point to the board")).toEqual(["harsh: 20"]);
    expect(said("Harsh twenty point five, Viraj 40")).toEqual(["harsh: 20.5", "viraj: 40"]);
  });

  it("takes both marks back in roll order when \"twenty and three\", a pause, \"quarters\" was one mark", () => {
    expect(heard(["roll order twenty and three", "quarters, 18, Dhruv 12"], ROLL)).toEqual([
      ["roll order", "aadhya 20*", "bikash 3*"],
      ["undo bikash", "undo aadhya", "aadhya quarters (not_whole)", "unclear", "dhruv 12"],
    ]);
    // The mark she says instead is that child's.
    expect(heard(["roll order twenty and three", "quarters, no, twenty and three quarters, 18"], ROLL)[1]).toEqual(["undo bikash", "undo aadhya", "aadhya 20.75", "bikash 18*"]);
    // With no "and" the two can be one mark or two, so neither is written, as when no pause is heard.
    expect(heard(["roll order 20, 3", "quarters"], ROLL)[1]).toEqual(["undo bikash", "undo aadhya", "aadhya quarters (not_whole)"]);
    expect(inOrder("roll order 20, three quarters", ROLL)).toEqual(["roll order", "aadhya 20 three quarters* (not_whole)"]);
    // With a half of its own, or a number that is no count, only the mark just spoken is not whole.
    expect(heard(["roll order twenty and three", "and a half"], ROLL)[1]).toEqual(["undo bikash", "bikash and a half (not_whole)"]);
    expect(heard(["roll order twenty and thirty", "quarters"], ROLL, 50)[1]).toEqual(["undo bikash", "bikash quarters (not_whole)"]);
    expect(heard(["roll order 7, 8", "quarters"], ROLL, 10)[1]).toEqual(["undo bikash", "bikash quarters (not_whole)"]);
    expect(heard(["roll order 7, 8", "half"], ROLL, 10)[1]).toEqual(["undo bikash", "bikash half (not_whole)"]);
    expect(heard(["roll order 7, 1", "half"], ROLL, 10)[1]).toEqual(["undo bikash", "undo aadhya", "aadhya half (not_whole)"]);
    expect(heard(["roll order 7, 4", "quarters"], ROLL, 10)[1]).toEqual(["undo bikash", "bikash quarters (not_whole)"]);
    expect(heard(["roll order 7, 1", "and a half"], ROLL, 10)[1]).toEqual(["undo bikash", "bikash and a half (not_whole)"]);
    expect(heard(["roll order 7, 1", "and half"], ROLL, 10)[1]).toEqual(["undo bikash", "bikash and half (not_whole)"]);
    expect(heard(["Harsh 7. Viraj 3", "quarters"])[1]).toEqual(["undo viraj", "viraj quarters (not_whole)"]);
    for (const pieces of [["roll order 7, 2", "third, sit down"], ["roll order 1", "third, sit down"]]) expect(heard(pieces, ROLL, 10)[1]).toEqual([]);
    for (const last of ["1", "2", "8"]) expect(heard([`roll order 7, ${last}`, "third row, sit down"], ROLL, 10)[1]).toEqual([]);
    const kartar = [...ROLL, { studentId: "kartar", name: "Kartar Singh", rollNo: "30" }];
    expect(heard(["roll order 7, 1", "Quarter Singh 4"], kartar, 10)[1]!.filter((e) => e.startsWith("undo"))).toEqual([]);
    // A pause on both sides of the count, and the parts that are never read.
    expect(heard(["roll order twenty", "and three", "quarters"], ROLL).slice(1)).toEqual([["bikash 3*"], ["undo bikash", "undo aadhya", "aadhya quarters (not_whole)"]]);
    // So for the last child, where "and three" was asked about.
    expect(heard(["roll order 11, twenty and three", "quarters"], ROLL.slice(0, 2))).toEqual([
      ["roll order", "aadhya 11*", "bikash 20*", "unclear"],
      ["undo -", "undo bikash", "bikash quarters (not_whole)"],
    ]);
    for (const [count, part] of [["two", "thirds"], ["one", "third"], ["one", "fourth"], ["three", "fifths"]]) {
      expect(heard([`roll order twenty and ${count}`, part!], ROLL)[1]).toEqual(["undo bikash", "undo aadhya", `aadhya ${part} (not_whole)`]);
    }
  });

  it("keeps only the one mark before, however many single figures are read out", () => {
    const { lastWhole } = readSpokenMarks("roll order 7, 8, 9, 6, 5", ROLL, 10).dictation;
    expect([lastWhole?.mark, lastWhole?.before?.mark, lastWhole?.before?.before]).toEqual(["5", "6", undefined]);
  });

  it("takes a named child's mark back when a pause cut \"quarters\" off from \"twenty two and three\"", () => {
    for (const pieces of [["Harsh twenty two and three", "quarters"], ["Harsh 22 three", "um", "quarters"], ["Harsh 22", "and three", "quarters"], ["Harsh 22", "three", "quarters"]]) {
      const read = heard([...pieces, "Viraj 40"]);
      expect([pieces, read.slice(0, -2).flat(), read.slice(-2)]).toEqual([pieces, ["harsh 22", "unclear"], [["undo -", "undo harsh", "harsh quarters (not_whole)"], ["viraj 40"]]]);
    }
    expect(heard(["Harsh twenty two", "thirds"])).toEqual([["harsh 22"], ["undo harsh", "harsh thirds (not_whole)"]]);
    expect(heard(["Harsh twenty two", "and a", "half"])).toEqual([["harsh 22"], [], ["undo harsh", "harsh half (not_whole)"]]);
    // The next child's name, or an ordinal, is no part of it.
    expect(said("Harsh 22 and Viraj 3")).toEqual(["harsh: 22", "viraj: 3"]);
    expect(heard(["Harsh 22", "third row, sit down"])).toEqual([["harsh 22"], []]);
  });

  it("knows every sign the speech service writes for a part of a number", () => {
    for (const [sign, text] of Object.entries({ "⅓": "one third", "⅔": "two thirds", "⅕": "one fifth", "⅖": "two fifths", "⅗": "three fifths", "⅘": "four fifths", "⅙": "one sixth", "⅚": "five sixths", "⅐": "one seventh", "⅛": "one eighth", "⅜": "three eighths", "⅝": "five eighths", "⅞": "seven eighths", "⅑": "one ninth", "⅒": "one tenth" })) {
      expect([sign, inOrder(`roll order 20${sign}, 18`)]).toEqual([sign, ["roll order", `aadhya 20 and ${text}* (not_whole)`, "unclear"]]);
      expect([sign, said(`Harsh 20 ${sign}. Viraj 40`)]).toEqual([sign, [`harsh: 20 and ${text} (not_whole)`, "viraj: 40"]]);
    }
  });

  it("asks about \"2 3/4\" on a test out of 4, where it can be 2.75 or two marks", () => {
    expect(inOrder("roll order 2 3/4, 1", ROLL, NEW_DICTATION, 4)).toEqual(["roll order", "aadhya 2 3 out of 4* (not_whole)", "unclear"]);
    expect(inOrder("roll order 2 and 3/4, 1", ROLL, NEW_DICTATION, 4)).toEqual(["roll order", "aadhya 2 and 3 out of 4* (not_whole)", "unclear"]);
    expect(said("Harsh 2 3/4, Viraj 1", 4)).toEqual(["harsh: 2 3 out of 4 (not_whole)", "viraj: 1"]);
    // A comma between them makes two marks, and so do her own words for it.
    expect(inOrder("roll order 2, 3/4, 1", ROLL, NEW_DICTATION, 4)).toEqual(["roll order", "aadhya 2*", "bikash 3*", "dhruv 1*"]);
    expect(inOrder("roll order two, three out of four, one", ROLL, NEW_DICTATION, 4)).toEqual(["roll order", "aadhya 2*", "bikash 3*", "dhruv 1*"]);
    expect(inOrder("roll order two three out of four, one", ROLL, NEW_DICTATION, 4)).toEqual(["roll order", "aadhya 2*", "bikash 3*", "dhruv 1*"]);
    expect(said("Harsh 3/4, Viraj 2/4", 4)).toEqual(["harsh: 3", "viraj: 2"]);
  });

  it("leaves a mark alone when talk about half of something else follows it in one breath", () => {
    for (const talk of ["and half the class is absent today", "and a half of you sit down", "and half of the class is late", "and a quarter of the class has gone"]) {
      expect([talk, said(`Harsh twenty ${talk}`)[0]]).toEqual([talk, "harsh: 20"]);
      expect([talk, inOrder(`roll order twenty ${talk}`).slice(0, 2)]).toEqual([talk, ["roll order", "aadhya 20*"]]);
    }
    expect(said("Harsh twenty and a half of a mark, Viraj 40")).toEqual(["harsh: 20.5", "viraj: 40"]);
    for (const talk of ["And the half day is on Monday", "The quarter plates are here"]) expect([talk, said(`Harsh twenty. ${talk}`)[0]]).toEqual([talk, "harsh: 20"]);
    // The test's total is no talk, and with no "and" it can be twenty-three quarters.
    expect(said("Harsh twenty and a half of fifty, Viraj 40")[0]).toEqual("harsh: 20.5");
    expect(said("Harsh twenty three quarters of the class are absent")[0]).toEqual("harsh: twenty three quarters (not_whole)");
    // "Fourth" by itself counts children, as "third" does.
    for (const next of ["and fourth one is Viraj, forty", "fourth one is Viraj, forty", "now fourth, Viraj forty"]) {
      expect([next, said(`Harsh twenty, ${next}`)[0]]).toEqual([next, "harsh: 20"]);
      expect([next, heard(["Harsh twenty", next])[1]!.filter((e) => e.startsWith("undo"))]).toEqual([next, []]);
    }
    expect(said("Harsh twenty and one fourth, Viraj forty")).toEqual(["harsh: 20.25", "viraj: 40"]);
    expect(said("Harsh twenty and a fourth, Viraj forty")).toEqual(["harsh: 20.25", "viraj: 40"]);
  });

  it("asks when a word that can be talk or a name follows \"and a half\" and no mark comes after it", () => {
    for (const between of [" ", ". ", ", "]) {
      expect([between, said(`Harsh twenty${between}and half sleeves are not allowed`)]).toEqual([between, ["harsh: twenty and half (not_whole)"]]);
      expect([between, said(`Harsh twenty${between}and a quarter sleeve`)]).toEqual([between, ["harsh: twenty and a quarter (not_whole)"]]);
    }
    expect(inOrder("roll order twenty and a quarter sleeve. 18")).toEqual(["roll order", "aadhya twenty and a quarter* (not_whole)", "none 18"]);
    // A mark straight after it, or a child on the sheet, makes it a name.
    expect(said("Harsh twenty and a half Swavik 40")).toEqual(["harsh: 20.5", "nobody: 40"]);
    expect(said("Harsh twenty and a half Swavik Das got 40")).toEqual(["harsh: 20.5", "nobody: 40"]);
    for (const name of ["Viraj", "Sidarth"]) expect([name, said(`Harsh twenty and a half ${name}`)]).toEqual([name, ["harsh: 20.5"]]);
    // Also a child whose name is an everyday word, or whose mark comes next.
    const more = [...SHEET, { studentId: "hope", name: "Hope Thomas", rollNo: "30" }, { studentId: "good", name: "Good Shepherd", rollNo: "31" }, { studentId: "kartar", name: "Kartar Singh", rollNo: "32" }];
    for (const name of ["Hope", "so Hope", "Good", "so Quarter"]) {
      expect([name, inOrder(`Harsh twenty, half ${name}`, more, NEW_DICTATION, 50)[0]]).toEqual([name, "harsh twenty half (not_whole)"]);
      expect([name, inOrder(`Harsh twenty and a half ${name}`, more, NEW_DICTATION, 50)[0]]).toEqual([name, "harsh 20.5"]);
    }
    expect(said("Harsh twenty, half forty")[0]).toEqual("harsh: twenty half (not_whole)");
  });

  it("asks when she speaks to the class straight after \"twenty and a half\", and never drops the half", () => {
    for (const mark of ["twenty and a half", "20½", "twenty and three quarters", "twenty and half"]) {
      for (const talk of ["students please be quiet", "class settle down", "children sit down", "of course", "of 40"]) {
        expect([mark, talk, said(`Harsh ${mark} ${talk}`)[0]]).toEqual([mark, talk, expect.stringContaining("(not_whole)")]);
      }
    }
    for (const half of ["twenty and a half", "twenty and one half"]) expect(said(`Harsh ${half} the class is too noisy`)[0]).toEqual(`harsh: ${half} (not_whole)`);
    expect(inOrder("roll order 20½ children sit down", ROLL)).toEqual(["roll order", "aadhya 20 and one half* (not_whole)"]);
  });

  it("knows \"half of 40 students\" for talk, and \"a half of fifty\" for the test's total", () => {
    for (const talk of ["and half of 40 students are absent", "and half of the forty children are absent", "and half the 40 students are absent", "half of 40 students are absent"]) {
      expect([talk, said(`Harsh twenty, ${talk}`)[0]]).toEqual([talk, "harsh: 20"]);
      expect([talk, heard(["Harsh 20", talk])[1]!.filter((e) => e.startsWith("undo"))]).toEqual([talk, []]);
    }
    expect(said("Harsh twenty and a half of fifty")[0]).toEqual("harsh: 20.5");
    expect(said("Harsh twenty and a half of fifty students be quiet")[0]).toEqual("harsh: twenty and a half (not_whole)");
  });

  it("reads \"twenty and a half, well done\" as 20.5", () => {
    for (const praise of ["well done", "good job", "excellent work", "very well done", "great effort"]) {
      expect([praise, said(`Harsh twenty and a half ${praise}`)[0]]).toEqual([praise, "harsh: 20.5"]);
    }
    expect(said("Harsh twenty. And half work is done")[0]).toEqual("harsh: twenty and half (not_whole)");
  });

  it("leaves both marks alone when she counts children after a mark of 1", () => {
    for (const next of ["third, Dhruv 8", "fourth, Harsh 8", "tenth, sit down", "third, 8"]) {
      expect([next, heard(["roll order 7, 1", next], ROLL, 10)[1]!.filter((e) => e.startsWith("undo"))]).toEqual([next, []]);
    }
    for (const next of ["tenth, sit down", "third is Dhruv", "third is 8"]) {
      expect([next, heard(["roll order 7 and 1", next], ROLL, 10)[1]!.filter((e) => e.startsWith("undo"))]).toEqual([next, []]);
    }
    for (const next of ["third", "third, 8", "third marks", "third, Dhruv 8"]) {
      expect([next, heard(["roll order 7 and 1", next], ROLL, 10)[1]!.slice(0, 3)]).toEqual([next, ["undo bikash", "undo aadhya", "aadhya third (not_whole)"]]);
    }
    const kartar = [...SHEET, { studentId: "kartar", name: "Kartar Singh", rollNo: "30" }];
    expect(heard(["Harsh 7 and Viraj 1", "third"], SHEET, 10)[1]).toEqual([]);
    expect(heard(["Harsh 22 and 1", "Quarter Singh 8"], kartar)[1]!.filter((e) => e.startsWith("undo"))).toEqual([]);
  });

  it("asks when \"so\" or \"now\" stands before \"point five\", \"quarters\" or their count", () => {
    expect(said("Harsh twenty, so, point five")).toEqual(["harsh: twenty so point five (not_whole)"]);
    expect(inOrder("roll order twenty, now, point five, 18", ROLL)).toEqual(["roll order", "aadhya twenty now point five* (not_whole)", "unclear"]);
    expect(heard(["Harsh twenty", "so point five"])[1]).toEqual(["undo harsh", "harsh point five (not_whole)"]);
    expect(heard(["roll order 20 so 3", "quarters"], ROLL)[1]).toEqual(["undo bikash", "undo aadhya", "aadhya quarters (not_whole)"]);
    expect(heard(["roll order 20 and three", "so quarters"], ROLL)[1]).toEqual(["undo bikash", "undo aadhya", "aadhya quarters (not_whole)"]);
    expect(heard(["roll order 20 and three", "so quarters pens down"], ROLL)[1]!.slice(0, 2)).toEqual(["undo bikash", "undo aadhya"]);
    expect(said("Harsh twenty, so, and a half pens down")[0]).toEqual("harsh: twenty so and a half (not_whole)");
    for (const talk of ["So point to the board", "So a half day tomorrow", "Now, um, a half day tomorrow"]) expect([talk, said(`Harsh twenty. ${talk}`)[0]]).toEqual([talk, "harsh: 20"]);
  });

  /** The same as `heard`, as the page reads it: words left hanging are put in front of the next piece. */
  const onPage = (pieces: string[], sheet: SheetChild[] = SHEET, max = 50) => {
    let voice = NEW_SHEET_VOICE;
    return pieces.map((piece) => {
      const out = hearOnSheet(voice, piece, sheet, max);
      voice = out.voice;
      return out.entries.map((e) => (e.kind === "undo" ? `undo ${e.studentId}` : e.kind === "mark" ? `${e.match.kind === "one" ? e.match.studentId : e.match.kind} ${e.mark}${e.problem ? ` (${e.problem})` : ""}` : e.kind));
    });
  };

  it("takes the mark back when a pause stands on both sides of \"point\"", () => {
    expect(onPage(["Harsh twenty", "point", "five", "Viraj 40"])).toEqual([["harsh 20"], [], ["undo harsh", "harsh point five (not_whole)"], ["viraj 40"]]);
  });

  it("takes the mark back when she stops at \"and\" or \"and a\", and talks straight after the half", () => {
    for (const [first, second] of [
      ["Harsh twenty and", "half pens down"],
      ["Harsh twenty and a", "half pens down"],
      ["Harsh twenty and a", "half the class is late"],
      ["Harsh twenty and, um, a", "quarter plates"],
      ["Harsh twenty and", "a half pens down"],
      ["Harsh twenty and", "and a half"],
      ["Harsh twenty and a", "um, and a half"],
      ["Harsh twenty and a", "a half"],
    ]) {
      expect([first, second, onPage([first!, second!])[1]!.slice(0, 1)]).toEqual([first, second, ["undo harsh"]]);
    }
    expect(onPage(["Harsh twenty", "and", "a", "half pens down"]).map((e) => e[0])).toEqual(["harsh 20", undefined, undefined, "undo harsh"]);
    expect(onPage(["Harsh twenty two and three", "quarters pens down"])[1]!.slice(0, 2)).toEqual(["undo null", "undo harsh"]);
    // An "and" that leads to the next child, or to a correction, does only that.
    expect(onPage(["Harsh twenty and", "Viraj 40"])).toEqual([["harsh 20"], ["viraj 40"]]);
    expect(onPage(["roll order twenty and", "18"], ROLL)).toEqual([["roll order", "aadhya 20"], ["bikash 18"]]);
    expect(onPage(["Harsh twenty and", "no, 21"])).toEqual([["harsh 20"], ["undo harsh", "harsh 21"]]);
    expect(onPage(["Harsh twenty and", "pens down", "Viraj 40"])).toEqual([["harsh 20"], [], ["viraj 40"]]);
  });

  it("takes the mark back when an \"um\" or a comma stands between the \"and a\" she stopped at and the half", () => {
    for (const first of ["and a", "and um a", "and a um", "and"]) {
      for (const sound of ["um, ", "uh ", "ok ", ", ", ", um, "]) {
        for (const part of ["half", "quarter", "three quarters", "fourth"]) {
          expect([first, sound, part, onPage([`Harsh 5 ${first}`, `${sound}${part}. Viraj 40`])]).toEqual([first, sound, part, [["harsh 5"], ["undo harsh", `harsh ${part} (not_whole)`, "viraj 40"]]]);
          expect([first, sound, part, onPage([`roll order 5 ${first}`, `${sound}${part}`], ROLL)]).toEqual([first, sound, part, [["roll order", "aadhya 5"], ["undo aadhya", `aadhya ${part} (not_whole)`]]]);
        }
      }
    }
    // With talk, another child or a correction after the "um", the mark stays or is corrected, as without it. A "so" is no "um".
    for (const next of ["um, half the class is noisy", ", fourth row sit down", "um, a very good answer", "so half sleeves today", "um"]) {
      expect([next, onPage(["Harsh 5 and", next]).flat()]).toEqual([next, ["harsh 5"]]);
    }
    expect(onPage(["Harsh 5 and a", "um, Viraj 40"])).toEqual([["harsh 5"], ["viraj 40"]]);
    expect(onPage(["roll order 5 and", "um, 18"], ROLL)).toEqual([["roll order", "aadhya 5"], ["bikash 18"]]);
    expect(onPage(["Harsh 5 and", "um, no, 6"])).toEqual([["harsh 5"], ["undo harsh", "harsh 6"]]);
  });

  it("never adds the half of \"and half the ten questions are wrong\" to the mark before it", () => {
    for (const talk of ["And half the ten questions are wrong", "And half the next ten questions are wrong", "And half so the ten questions are wrong", "And a half the next ten questions", "And a half a ten rupee note", "And a half the hundred of you", "And a quarter of the ten questions", "And half a ten rupee note", "And half his ten answers are blank"]) {
      for (const mark of ["twenty", "twenty two"]) {
        expect([talk, mark, said(`Harsh ${mark}. ${talk}`)[0]]).toEqual([talk, mark, expect.stringContaining("(not_whole)")]);
        expect([talk, mark, inOrder(`roll order ${mark}. ${talk}`, ROLL)[1]]).toEqual([talk, mark, expect.stringContaining("(not_whole)")]);
      }
    }
    // "The next Viraj" leads to the next child, "the next is" to the next mark, and so does a pause.
    expect(said("Harsh twenty and a half the next Viraj 40")).toEqual(["harsh: 20.5", "viraj: 40"]);
    for (const next of [" the next is 18", ", the next 18"]) expect([next, inOrder(`roll order twenty and a half${next}`, ROLL)]).toEqual([next, ["roll order", "aadhya 20.5*", "bikash 18*"]]);
    // "A hundred" is a mark after "a half", and children after a bare one.
    expect(inOrder("roll order twenty and a half a hundred", ROLL, NEW_DICTATION, 100)).toEqual(["roll order", "aadhya 20.5*", "bikash 100*"]);
    expect(inOrder("roll order twenty and half a hundred of you", ROLL, NEW_DICTATION, 100)[1]).toEqual("aadhya twenty and half* (not_whole)");
  });

  it("leaves a right mark alone when an \"a\" or an \"and\" stood after it and she then talks to the class", () => {
    const talk = ["third row, sit down", "half the class is absent", "quarter to nine", "half pants not allowed", "fourth bench be quiet"];
    for (const mark of ["twenty out of a hundred", "twenty and next", "twenty and then", "twenty out of a hundred and next"]) {
      for (const next of talk) {
        // "The class is absent" and "to nine" name no child, and the page says so, as before.
        expect([mark, next, onPage([`Harsh ${mark}`, next, "Viraj 40"], SHEET, 100).flat().filter((e) => !e.startsWith("none"))]).toEqual([mark, next, ["harsh 20", "viraj 40"]]);
      }
    }
    expect(onPage(["roll order", "twenty out of a hundred", "third row, sit down", "Bikash 40"], ROLL, 100)).toEqual([["roll order"], ["aadhya 20"], [], ["bikash 40"]]);
    // The "and" she stops at after the total still counts, and so does one with an "um" behind it.
    for (const mark of ["twenty out of a hundred and", "twenty out of a hundred and a", "twenty marks and, um"]) {
      expect([mark, onPage([`Harsh ${mark}`, "half pens down"], SHEET, 100)[1]!.slice(0, 1)]).toEqual([mark, ["undo harsh"]]);
    }
  });

  it("asks about \"and fourth\" with nothing after it: it can be a quarter of a mark or the fourth child", () => {
    for (const after of ["", ". Viraj 40"]) for (const pause of [", ", ". ", " "]) {
      expect([pause, after, said(`Harsh 7${pause}and fourth${after}`)[0]]).toEqual([pause, after, "harsh: 7 and fourth (not_whole)"]);
    }
    for (const pieces of [["Harsh 7", "and fourth"], ["Harsh 7 and", "fourth"]]) expect([pieces, onPage(pieces)[1]!.slice(0, 1)]).toEqual([pieces, ["undo harsh"]]);
    // Without the "and", or with talk after it, she counts children.
    for (const pieces of [["Harsh 7", "fourth"], ["Harsh 7", "and fourth row sit down"]]) expect([pieces, onPage(pieces)]).toEqual([pieces, [["harsh 7"], []]]);
  });

  it("leaves both marks alone when she counts children after any mark but a 1", () => {
    for (const mark of ["2", "3", "5", "8"]) {
      for (const next of ["third, Dhruv 8", "third 8", "Third.", "fourth, Dhruv 8", "fourth one is Dhruv"]) {
        expect([mark, next, heard([`roll order 7 and ${mark}`, next], ROLL, 10)[1]!.filter((e) => e.startsWith("undo"))]).toEqual([mark, next, []]);
      }
    }
  });

  it("says which question \"quarters\" clears when it is not the latest one", () => {
    const first = readSpokenMarks("Aarav twenty two and three", SHEET, 50);
    const [question] = first.entries;
    expect(first.entries.map((e) => e.kind)).toEqual(["mark", "unclear"]);
    const undone = readSpokenMarks("quarters", SHEET, 50, first.dictation).entries.filter((e) => e.kind === "undo");
    // The "three" is the latest thing heard, as for "undo" by itself; the 22 before it is named.
    expect(undone.map((e) => e.asked)).toEqual([undefined, question]);
    // So is a "three" that is itself asked about.
    const more = readSpokenMarks("Aarav twenty two and three, two", SHEET, 50);
    const both = readSpokenMarks("quarters", SHEET, 50, more.dictation).entries.filter((e) => e.kind === "undo");
    expect(both.map((e) => e.asked)).toEqual([undefined, more.entries[1]]);
  });

  it("reads \"Viraj.40\", with no space after the full stop, as before", () => {
    expect(said("Harsh 42.Viraj.40")).toEqual(["harsh: 42", "viraj: 40"]);
  });

  it("leaves the numbers of the attendance register and of the misheard names as they were", () => {
    const read = (words: string) => { const n = numberAt(words.split(" "), 0); return n && `${n.text}, ${n.end} words`; };
    expect(["twenty and a half", "twenty and half", "twenty and a quarter", "twenty and quarter", "twenty point five and a half", "twenty and three quarters"].map(read)).toEqual([
      "20.5, 4 words", "20.5, 3 words", "20.25, 4 words", "20, 1 words", "20.5, 3 words", "20, 1 words",
    ]);
  });

  it("reads \"and a half\" when the words after it are about the mark, or lead to the next child", () => {
    for (const after of [" only", " please", " very good", " very good. Sit down", " so", " the next is", " marks Swavik", " marks for Viraj"]) {
      expect([after, said(`Harsh twenty and a half${after}. Viraj 40`)[0]]).toEqual([after, "harsh: 20.5"]);
    }
    for (const after of ["so Viraj 40", "now Viraj 40", "the next is Viraj 40", "so 40"]) expect([after, said(`Harsh twenty and a half ${after}`)[0]]).toEqual([after, "harsh: 20.5"]);
    expect(said("Harsh twenty and half is absent")[0]).toEqual("harsh: twenty and half (not_whole)");
  });

  it("asks when \"so\" or \"now\" stands between a mark and its half", () => {
    for (const between of [", so, and", " so and", ", now, and", ". So and", " and, now,", ", um, so,"]) {
      expect([between, said(`Harsh twenty${between} a half, Viraj 40`).map((e) => e.replace(/ twenty .*half/, " asked"))]).toEqual([between, ["harsh: asked (not_whole)", "viraj: 40"]]);
    }
    expect(heard(["Harsh twenty", "so", "and a half"])[2]).toEqual(["undo harsh", "harsh and a half (not_whole)"]);
    expect(heard(["Harsh twenty", "so, and three quarters. Viraj 40"])[1]).toEqual(["undo harsh", "harsh and three quarters (not_whole)", "viraj 40"]);
    // Talk that "so" or "now" opens leaves the mark alone.
    for (const talk of ["So half marks for everyone", "And now half sleeves are not allowed", "So three quarter sleeves are allowed", "So a half day today", "Now fourth one is Viraj"]) {
      expect([talk, said(`Harsh twenty. ${talk}`)[0]]).toEqual([talk, "harsh: 20"]);
      expect([talk, heard(["Harsh twenty", talk])[1]!.filter((e) => e.startsWith("undo"))]).toEqual([talk, []]);
    }
  });

  it("asks about \"point five\" and \".5\" with no number before them, and never writes 5", () => {
    expect(said("Harsh .5, Viraj 40")).toEqual(["harsh: point 5 (not_whole)", "viraj: 40"]);
    expect(said("Harsh got point five, Viraj 40")).toEqual(["harsh: point five (not_whole)", "viraj: 40"]);
    expect(said("Harsh,.75, Viraj 40")).toEqual(["harsh: point 75 (not_whole)", "viraj: 40"]);
    expect(inOrder("roll order .5, 18")).toEqual(["roll order", "aadhya point 5* (not_whole)", "unclear"]);
    expect(heard(["Harsh twenty", ".5, Viraj 40"])[1]).toEqual(["undo harsh", "harsh point 5 (not_whole)", "viraj 40"]);
    // Dots that only stand for a pause, and a mark with decimals of its own, stay as they are.
    expect(said("Harsh...5, Viraj 40.25")).toEqual(["harsh: 5", "viraj: 40.25"]);
    // Straight after a figure it is a part of that mark, as "20 ½" is, and "zero point five" is a whole mark.
    expect(said("Harsh 20 .5, Viraj 40")).toEqual(["harsh: 20.5", "viraj: 40"]);
    expect(said("Harsh zero point five, Viraj 0.5")).toEqual(["harsh: 0.5", "viraj: 0.5"]);
  });

  it("asks when \"three quarters\" by itself can be talk, and never writes 0.75 for the next child", () => {
    for (const talk of ["three quarters of the class are absent", "three quarters of you sit down", "three quarter sleeves are allowed", "three quarter sleeves. 18"]) {
      const read = [`Harsh ${talk}`, `roll order ${talk}`, `roll order twenty, ${talk}`, `roll order twenty and ${talk}`].map((text) => inOrder(text).join(", "));
      expect([talk, read.filter((r) => r.includes("0.75"))]).toEqual([talk, []]);
    }
    expect(said("Harsh three quarters, Viraj 40")).toEqual(["harsh: 0.75", "viraj: 40"]);
    expect(said("Harsh three quarters Viraj 40")).toEqual(["harsh: 0.75", "viraj: 40"]);
  });
});
