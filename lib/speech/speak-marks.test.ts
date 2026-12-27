import { describe, expect, it } from "vitest";
import { sarvamKeyterms } from "./sarvam";
import { NEW_SHEET_VOICE, freshNext, hearOnSheet, namesToHear, notSavedOnSheet, pickedOnSheet, pressedAgain } from "./speak-marks";
import type { SheetChild } from "./spoken-marks";

const sheet: SheetChild[] = [
  { studentId: "aarav-s", name: "Aarav Sharma", rollNo: "1" },
  { studentId: "aarav-g", name: "Aarav Gupta", rollNo: "2" },
  { studentId: "diya", name: "Diya Rao", rollNo: "3" },
  { studentId: "harsh", name: "Harsh Verma", rollNo: "4" },
];

describe("spoken pieces on the mark sheet", () => {
  it("joins a name at the end of one piece to the mark at the start of the next", () => {
    const first = hearOnSheet(NEW_SHEET_VOICE, "Diya Rao forty, Harsh", sheet, 50);
    expect(first.entries).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "diya" }, mark: "40" }]);
    expect(first.voice.leftover).toBe("harsh");
    const second = hearOnSheet(first.voice, "forty-two.", sheet, 50);
    expect(second.entries).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "harsh" }, mark: "42" }]);
    expect(second.voice.leftover).toBe("");
  });

  it("does not let talk left over from one piece spoil the next piece's name", () => {
    const talk = hearOnSheet(NEW_SHEET_VOICE, "we had forty people in the hall", sheet, 50);
    expect(talk.voice.leftover).toBe("people in the hall");
    const next = hearOnSheet(talk.voice, "Harsh Verma thirty", sheet, 50);
    expect(next.entries).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "harsh" }, mark: "30" }]);
    expect(next.voice.leftover).toBe("");
  });

  it("keeps a name said before a pause, so a surname after it never lands on another child", () => {
    // "Harsh" | "Gupta thirty": no Harsh Gupta, and Aarav Gupta must not get thirty.
    const start = hearOnSheet(NEW_SHEET_VOICE, "Harsh", sheet, 50);
    expect(start.voice.leftover).toBe("harsh");
    const next = hearOnSheet(start.voice, "Gupta thirty", sheet, 50);
    expect(next.entries).toMatchObject([{ kind: "mark", match: { kind: "none" }, mark: "30" }]);
  });

  it("moves roll order's place past a child whose mark was typed since", () => {
    const start = hearOnSheet(NEW_SHEET_VOICE, "roll order", sheet, 50);
    expect(start.voice.dictation.next).toBe("aarav-s");
    const typed = sheet.map((c) => (c.studentId === "aarav-s" ? { ...c, hasMark: true } : c));
    expect(freshNext(start.voice, typed).dictation.next).toBe("aarav-g");
    expect(freshNext(start.voice, sheet)).toBe(start.voice);
    const next = hearOnSheet(start.voice, "thirty-five", typed, 50);
    expect(next.entries).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "aarav-g" }, mark: "35", byRollOrder: true }]);
  });

  it("forgets a spoken mark that was not saved, and comes back to the child in roll order", () => {
    const heard = hearOnSheet(NEW_SHEET_VOICE, "roll order twelve", sheet, 50);
    expect(heard.voice.dictation.next).toBe("aarav-g");
    const failed = notSavedOnSheet(heard.voice, "aarav-s");
    expect(failed.dictation.saved).toEqual([]);
    expect(failed.dictation.next).toBe("aarav-s");
    expect(hearOnSheet(failed, "undo", sheet, 50).entries).toEqual([{ kind: "undo", heard: "undo", studentId: null }]);
    expect(notSavedOnSheet(failed, "diya")).toBe(failed);
  });

  it("takes back the mark she tapped for when a pause cut its half off, and no other", () => {
    const asked = hearOnSheet(NEW_SHEET_VOICE, "Aarav twenty", sheet, 50);
    const picked = pickedOnSheet(asked.voice, sheet, "aarav-s", true);
    expect(hearOnSheet(picked, "and a half", sheet, 50).entries).toMatchObject([
      { kind: "undo", studentId: "aarav-s" },
      { kind: "mark", match: { kind: "one", studentId: "aarav-s" }, problem: "not_whole" },
    ]);
    // Harsh's twenty came after the question, so the half is his.
    const later = pickedOnSheet(hearOnSheet(asked.voice, "Harsh twenty", sheet, 50).voice, sheet, "aarav-s", false);
    expect(hearOnSheet(later, "and a half", sheet, 50).entries).toMatchObject([
      { kind: "undo", studentId: "harsh" },
      { kind: "mark", match: { kind: "one", studentId: "harsh" }, problem: "not_whole" },
    ]);
  });

  describe("a half or quarters that a pause cut off belong to one mark, and only that one is taken back", () => {
    const notWhole = (studentId: string) => ({ kind: "mark", match: { kind: "one", studentId }, problem: "not_whole" });
    const after = (voice: typeof NEW_SHEET_VOICE, words: string, children = sheet) => hearOnSheet(voice, words, children, 50).entries;

    it("leaves Harsh's saved 18 when his 20 was not saved", () => {
      const heard = hearOnSheet(NEW_SHEET_VOICE, "Harsh 18, Diya 30, Harsh twenty", sheet, 50);
      const failed = notSavedOnSheet(heard.voice, "harsh");
      expect(failed.dictation.saved.map((s) => s.studentId)).toEqual(["harsh", "diya"]);
      const half = hearOnSheet(failed, "and a half", sheet, 50);
      expect(half.entries).toMatchObject([notWhole("harsh")]);
      expect(half.voice.dictation.saved.map((s) => s.studentId)).toEqual(["harsh", "diya"]);
    });

    it("takes Harsh's 20 back when it was his earlier 18 that was not saved", () => {
      const heard = hearOnSheet(NEW_SHEET_VOICE, "Harsh 18, Harsh twenty", sheet, 50);
      const failed = notSavedOnSheet(heard.voice, "harsh", 1);
      expect(after(failed, "and a half")).toMatchObject([{ kind: "undo", studentId: "harsh" }, notWhole("harsh")]);
    });

    it("clears the question that holds the 20, also after she tapped a child for an earlier one", () => {
      const asked = hearOnSheet(hearOnSheet(NEW_SHEET_VOICE, "Diya 30, Aarav ten", sheet, 50).voice, "Aarav twenty", sheet, 50);
      const ten = pickedOnSheet(asked.voice, sheet, "aarav-s", false);
      const half = hearOnSheet(ten, "and a half", sheet, 50);
      expect(half.entries).toEqual([{ kind: "undo", heard: "and a half", studentId: null }, { kind: "unclear", heard: "and a half" }]);
      // Diya's 30 and the ten she tapped for stay.
      expect(half.voice.dictation.saved.map((s) => s.studentId)).toEqual(["diya", "aarav-s"]);
    });

    it("leaves a mark she has typed over since", () => {
      const heard = hearOnSheet(NEW_SHEET_VOICE, "roll order. Harsh twenty", sheet, 50);
      const holds = (mark: string) => sheet.map((c) => (c.studentId === "harsh" ? { ...c, hasMark: true, mark } : c));
      expect(after(heard.voice, "and a half", holds("20"))).toMatchObject([{ kind: "undo", studentId: "harsh" }, notWhole("harsh")]);
      for (const typed of ["20.5", "absent", ""]) expect(after(heard.voice, "and a half", holds(typed))).toMatchObject([notWhole("harsh")]);
    });

    it("takes nothing back after \"Aarav 20.5\" and a tap: three quarters are the next child's mark", () => {
      const asked = hearOnSheet(NEW_SHEET_VOICE, "roll order. Aarav 20.5", sheet, 50);
      const picked = pickedOnSheet(asked.voice, sheet, "aarav-g", true);
      expect(after(picked, "three quarters")).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "diya" }, mark: "0.75", problem: null }]);
    });
  });

  describe("talk that opens with a half, in the same breath as a mark and with a pause before the next child", () => {
    const talks = ["half pants", "half sleeves today", "quarter plates"];

    it("leaves Harsh's 20 on the sheet and writes Diya's 40", () => {
      for (const talk of talks) {
        const first = hearOnSheet(NEW_SHEET_VOICE, `Harsh twenty, ${talk}`, sheet, 50);
        expect([talk, first.entries]).toMatchObject([talk, [{ kind: "mark", match: { kind: "one", studentId: "harsh" }, mark: "20", problem: null }]]);
        const next = hearOnSheet(first.voice, "Diya forty", sheet, 50);
        expect([talk, next.entries.length, next.entries]).toMatchObject([talk, 1, [{ kind: "mark", match: { kind: "one", studentId: "diya" }, mark: "40", problem: null }]]);
        expect(next.voice.dictation.saved.map((s) => s.studentId)).toEqual(["harsh", "diya"]);
      }
    });

    it("leaves the first child's 20 in roll order, and asks whose the bare 40 is", () => {
      const first = hearOnSheet(NEW_SHEET_VOICE, "roll order twenty, half pants", sheet, 50);
      const next = hearOnSheet(first.voice, "forty", sheet, 50);
      expect(next.entries).toMatchObject([{ kind: "mark", match: { kind: "none" }, mark: "40" }]);
      expect(next.voice.dictation.saved.map((s) => s.studentId)).toEqual(["aarav-s"]);
    });
  });

  it("joins nothing said before \"Speak marks\" was pressed again, neither a name nor a half", () => {
    const name = pressedAgain(hearOnSheet(NEW_SHEET_VOICE, "Diya Rao forty, Harsh", sheet, 50).voice);
    expect(name.leftover).toBe("");
    expect(name.dictation.saved.map((s) => s.studentId)).toEqual(["diya"]);
    const mark = pressedAgain(hearOnSheet(NEW_SHEET_VOICE, "roll order twenty", sheet, 50).voice);
    expect(hearOnSheet(mark, "three quarters", sheet, 50).entries).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "aarav-g" }, mark: "0.75", problem: null }]);
  });

  it("never gives a bare mark to the roll-order child when the name before it fitted nobody", () => {
    const start = hearOnSheet(NEW_SHEET_VOICE, "roll order. Rohit", sheet, 50);
    expect(start.voice.leftover).toBe("rohit");
    const next = hearOnSheet(start.voice, "twenty", sheet, 50);
    expect(next.entries).toMatchObject([{ kind: "mark", match: { kind: "none" }, mark: "20" }]);
  });

  describe("in roll order, after \"Rohit twenty\" fitted no child (#1624)", () => {
    const rohit = hearOnSheet(NEW_SHEET_VOICE, "roll order. Rohit twenty", sheet, 50);
    const marks = (h: ReturnType<typeof hearOnSheet>) => h.entries.filter((e) => e.kind === "mark");

    it("asks whose a bare mark is instead of saving it for the child roll order had reached, however many follow", () => {
      const one = hearOnSheet(rohit.voice, "thirty", sheet, 50);
      expect(one.entries).toMatchObject([{ kind: "unclear", heard: "thirty" }]);
      expect(hearOnSheet(one.voice, "thirty-one", sheet, 50).entries).toMatchObject([{ kind: "unclear", heard: "thirty one" }]);
    });

    it("goes on from the next child she names", () => {
      const diya = hearOnSheet(rohit.voice, "Diya thirty", sheet, 50);
      expect(marks(hearOnSheet(diya.voice, "forty", sheet, 50))).toMatchObject([{ match: { kind: "one", studentId: "harsh" }, mark: "40", byRollOrder: true }]);
    });

    it("goes on from the child she taps, when nothing was said since", () => {
      const picked = pickedOnSheet(rohit.voice, sheet, "aarav-s", true);
      expect(marks(hearOnSheet(picked, "thirty", sheet, 50))).toMatchObject([{ match: { kind: "one", studentId: "aarav-g" }, mark: "30" }]);
    });

    it("still asks after the tap when a bare mark was said in between, for nobody knows how far she had read", () => {
      const between = hearOnSheet(rohit.voice, "thirty", sheet, 50);
      const picked = pickedOnSheet(between.voice, sheet, "aarav-s", false);
      expect(picked.dictation.saved.at(-1)?.studentId).toBe("aarav-s");
      expect(hearOnSheet(picked, "forty", sheet, 50).entries).toMatchObject([{ kind: "unclear", heard: "forty" }]);
    });

    it("still asks when the child named next was taken back, was not saved, or comes earlier on the sheet", () => {
      const diya = hearOnSheet(rohit.voice, "Diya thirty", sheet, 50);
      expect(hearOnSheet(notSavedOnSheet(diya.voice, "diya"), "forty", sheet, 50).entries).toMatchObject([{ kind: "unclear" }]);
      const later = hearOnSheet(NEW_SHEET_VOICE, "roll order twelve thirteen. Rohit twenty. Aarav Sharma fourteen, thirty", sheet, 50);
      expect(later.entries.at(-1)).toMatchObject({ kind: "unclear", heard: "thirty" });
      const undone = hearOnSheet(diya.voice, "undo", sheet, 50);
      expect(undone.voice.dictation.held).toBe(true);
    });

    it("starts afresh at \"roll order\"", () => {
      const again = hearOnSheet(rohit.voice, "roll order thirty", sheet, 50);
      expect(marks(again)).toMatchObject([{ match: { kind: "one", studentId: "aarav-s" }, mark: "30" }]);
    });
  });

  it("waits in the same way after \"Aarav eighteen\" with two Aaravs, until she taps one (#1624)", () => {
    const asked = hearOnSheet(NEW_SHEET_VOICE, "roll order. Aarav eighteen", sheet, 50);
    const bare = hearOnSheet(asked.voice, "forty", sheet, 50);
    expect(bare.entries).toMatchObject([{ kind: "unclear", heard: "forty" }]);
    expect(hearOnSheet(pickedOnSheet(asked.voice, sheet, "aarav-g", true), "forty", sheet, 50).entries).toMatchObject([{ match: { kind: "one", studentId: "diya" }, mark: "40" }]);
    expect(hearOnSheet(pickedOnSheet(bare.voice, sheet, "aarav-g", false), "thirty", sheet, 50).entries).toMatchObject([{ kind: "unclear", heard: "thirty" }]);
  });

  describe("a tap on Souvik, offered for \"Swavik thirty six\", after the teacher has gone on reading in roll order", () => {
    const five: SheetChild[] = ["Aanya Iyer", "Abhinav Nair", "Bala Murugan", "Souvik Das", "Tanishq Rao"].map((name, i) => ({ studentId: name.split(" ")[0]!.toLowerCase(), name, rollNo: String(i + 1) }));
    const whose = (voice: typeof NEW_SHEET_VOICE, said: string) => hearOnSheet(voice, said, five, 50).entries;

    it("leaves the place where Aanya's name put it: the next bare mark is Abhinav's, never Tanishq's", () => {
      const gone = hearOnSheet(NEW_SHEET_VOICE, "roll order. Swavik thirty six. Aanya forty.", five, 50);
      expect(gone.voice.dictation).toMatchObject({ next: "abhinav", held: false });
      const picked = pickedOnSheet(gone.voice, five, "souvik", false);
      expect(whose(picked, "thirty eight")).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "abhinav" }, mark: "38" }]);
    });

    it("leaves the place where \"roll order\", said again, put it", () => {
      const again = hearOnSheet(NEW_SHEET_VOICE, "roll order. Swavik thirty six. Roll order.", five, 50);
      const picked = pickedOnSheet(again.voice, five, "souvik", false);
      expect(whose(picked, "thirty eight")).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "aanya" }, mark: "38" }]);
    });

    it("goes past Souvik when the place was his, for he has his mark now", () => {
      const his = hearOnSheet(NEW_SHEET_VOICE, "roll order. Swavik thirty six. Bala thirty.", five, 50);
      expect(his.voice.dictation).toMatchObject({ next: "souvik", held: false });
      const picked = pickedOnSheet(his.voice, five, "souvik", false);
      expect(whose(picked, "thirty eight")).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "tanishq" }, mark: "38" }]);
    });

    it("is what \"undo\" takes back, and the place is still Abhinav's after it", () => {
      // A bare mark straight after "undo" is the undone child's, as ever, so the place itself is looked at.
      const gone = hearOnSheet(NEW_SHEET_VOICE, "roll order. Swavik thirty six. Aanya forty.", five, 50);
      const undone = hearOnSheet(pickedOnSheet(gone.voice, five, "souvik", false), "undo", five, 50);
      expect(undone.entries).toMatchObject([{ kind: "undo", studentId: "souvik" }]);
      expect(undone.voice.dictation).toMatchObject({ next: "abhinav", held: false });
    });
  });

  it("asks which child when a name fits two, and the choice counts for undo and roll order", () => {
    const heard = hearOnSheet(NEW_SHEET_VOICE, "roll order. Aarav eighteen", sheet, 50);
    expect(heard.entries.at(-1)).toMatchObject({ kind: "mark", match: { kind: "several", studentIds: ["aarav-s", "aarav-g"] }, mark: "18" });
    expect(heard.used).toBe(true);
    const picked = pickedOnSheet(heard.voice, sheet, "aarav-s");
    expect(picked.dictation.saved.at(-1)?.studentId).toBe("aarav-s");
    expect(picked.dictation.next).toBe("aarav-g");
    const undo = hearOnSheet(picked, "undo", sheet, 50);
    expect(undo.entries).toEqual([{ kind: "undo", heard: "undo", studentId: "aarav-s" }]);
  });

  it("fills the next child in roll order with a bare mark", () => {
    const heard = hearOnSheet(NEW_SHEET_VOICE, "roll order twelve absent", sheet, 50);
    expect(heard.entries.filter((e) => e.kind === "mark")).toMatchObject([
      { match: { kind: "one", studentId: "aarav-s" }, mark: "12", byRollOrder: true },
      { match: { kind: "one", studentId: "aarav-g" }, mark: "absent", byRollOrder: true },
    ]);
    expect(heard.voice.dictation.next).toBe("diya");
  });

  it("says talk that names no child on the sheet was not for it", () => {
    for (const talk of ["we had forty people at the wedding", "Rohan got thirty in the last test", "the bus is at four", ""]) {
      expect(hearOnSheet(NEW_SHEET_VOICE, talk, sheet, 50).used, talk).toBe(false);
    }
    expect(hearOnSheet(NEW_SHEET_VOICE, "Diya Rao sixty", sheet, 50)).toMatchObject({ used: true, entries: [{ kind: "mark", problem: "over_max" }] });
  });
});

describe("roll order's place, with a child of the class whose marks someone else enters (#1672)", () => {
  const children: SheetChild[] = [...sheet, { studentId: "meera", name: "Meera Nair", rollNo: "5", elsewhere: true }];

  it("ends when the child at the place leaves the sheet, so a mark said for him goes to nobody else", () => {
    const start = hearOnSheet(NEW_SHEET_VOICE, "roll order", children, 50);
    expect(start.voice.dictation.next).toBe("aarav-s");
    // Aarav Sharma's marks were taken away from her while she spoke, so he now comes after the sheet's own children.
    const left = [...children.slice(1), { ...children[0]!, elsewhere: true as const }];
    const ended = freshNext(start.voice, left);
    expect(ended.dictation).toMatchObject({ rollOrder: false, next: null });
    expect(freshNext(ended, left)).toBe(ended);
    // "Eighteen", said for him whether or not the sheet had refreshed on the screen, is asked about.
    for (const voice of [start.voice, ended]) {
      const bare = hearOnSheet(voice, "eighteen", left, 50);
      expect(bare.entries).toEqual([{ kind: "unclear", heard: "eighteen" }]);
      expect(bare.voice.dictation.saved).toEqual([]);
    }
  });

  it("ends the same way when that child leaves the class, or when a child further down does", () => {
    const start = hearOnSheet(NEW_SHEET_VOICE, "roll order", sheet, 50);
    expect(hearOnSheet(start.voice, "eighteen", sheet.slice(1), 50).entries).toEqual([{ kind: "unclear", heard: "eighteen" }]);
    // Aarav Gupta, second on the sheet, is gone: the mark said after Aarav Sharma's may be his, so Diya, third, doesn't get it.
    const without = sheet.filter((c) => c.studentId !== "aarav-g");
    const after = hearOnSheet(start.voice, "Aarav Sharma eighteen, fifteen", without, 50);
    expect(after.entries).toMatchObject([{ kind: "mark", match: { kind: "one", studentId: "aarav-s" }, mark: "18" }, { kind: "unclear", heard: "fifteen" }]);
    expect(after.voice.dictation.saved.map((s) => s.studentId)).toEqual(["aarav-s"]);
  });

  it("ends when a child who came onto the sheet since it was started leaves it again", () => {
    const start = hearOnSheet(NEW_SHEET_VOICE, "roll order", sheet.slice(1), 50);
    const joined = freshNext(start.voice, sheet);
    expect(joined.dictation).toMatchObject({ rollOrder: true, next: "aarav-g" });
    expect(freshNext(pressedAgain(joined), sheet.slice(1)).dictation).toMatchObject({ rollOrder: false, next: null });
  });

  it("starts anew at the first child without a mark when she says \"roll order\" again, and \"undo\" before that doesn't start it", () => {
    const first = hearOnSheet(NEW_SHEET_VOICE, "roll order, twenty", children, 50);
    expect(first.voice.dictation.next).toBe("aarav-g");
    const left = children.map((c) => (c.studentId === "aarav-g" ? { ...c, elsewhere: true as const } : c));
    const undone = hearOnSheet(first.voice, "undo", left, 50);
    expect(undone.entries).toEqual([{ kind: "undo", heard: "undo", studentId: "aarav-s" }]);
    expect(undone.voice.dictation).toMatchObject({ rollOrder: false, next: null, saved: [] });
    const again = hearOnSheet(first.voice, "roll order, thirty", left, 50);
    expect(again.entries).toMatchObject([{ kind: "roll order" }, { kind: "mark", match: { kind: "one", studentId: "diya" }, mark: "30", byRollOrder: true }]);
  });

  it("ends when \"undo\" takes the place back to a child who left the sheet before \"roll order\" was said again", () => {
    const before = hearOnSheet(NEW_SHEET_VOICE, "Aarav Sharma twenty, roll order, thirty", children, 50);
    expect(before.voice.dictation.saved.map((s) => s.studentId)).toEqual(["aarav-s", "aarav-g"]);
    const left = children.map((c) => (c.studentId === "aarav-g" ? { ...c, elsewhere: true as const } : c));
    const undone = hearOnSheet(before.voice, "roll order, undo", left, 50);
    expect(undone.voice.dictation.next).toBe("aarav-g");
    expect(freshNext(undone.voice, left).dictation).toMatchObject({ rollOrder: false, next: null });
  });

  it("counts a mark for Meera as words for the sheet, so the microphone keeps listening, and saves nothing", () => {
    const heard = hearOnSheet(NEW_SHEET_VOICE, "Meera thirty", children, 50);
    expect(heard).toMatchObject({ used: true, entries: [{ kind: "mark", problem: "elsewhere" }] });
    expect(heard.voice.dictation.saved).toEqual([]);
  });
});

describe("the names the speech service is told on a mark sheet, with children whose marks someone else enters (#1672)", () => {
  const named = (section: string, n: number) => Array.from({ length: n }, (_, i) => `Child${i + 1} Of${section}`);

  it("are the whole class's when they fit in its 50 terms", () => {
    expect(sarvamKeyterms(namesToHear(named("3A", 24), named("3B", 25)))).toEqual(["Rahat", ...named("3A", 24), ...named("3B", 25)]);
  });

  it("keep every listed child's full name in a group of 30 of 3-A and 30 of 3-B, and take of the others only as many as fit", () => {
    expect(sarvamKeyterms(namesToHear(named("3A", 30), named("3B", 30)))).toEqual(["Rahat", ...named("3A", 30), ...named("3B", 19)]);
  });

  it("are the listed children's alone when those fill the terms by themselves", () => {
    for (const listed of [49, 50, 60]) expect(namesToHear(named("3A", listed), named("3B", 5))).toEqual(named("3A", listed));
  });
});
