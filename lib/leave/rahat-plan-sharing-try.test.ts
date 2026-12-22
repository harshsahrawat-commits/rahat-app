import { describe, expect, it } from "vitest";
import { SHARING_BANK, scoreSharing, sharingPrompt, sharingProblems, sharingText, type SharingAnswer } from "./rahat-plan-sharing-try";

const all = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const sixteen = SHARING_BANK.find((c) => c.id.startsWith("16"))!;
const fifteen = SHARING_BANK.find((c) => c.id.startsWith("15"))!;
const answer = (threeB: SharingAnswer["classes"][number]["taken_by"], more: Partial<SharingAnswer> = {}): SharingAnswer => ({
  classes: [
    { class: "English, 3-A", taken_by: [{ who: "Neha Rao", days: all }], reason: "" },
    { class: "English, 3-B", taken_by: threeB, reason: "" },
  ],
  class_teacher: [{ section: "3-A", who: "Neha Rao", reason: "" }],
  papers: [],
  duties: [],
  events: [],
  summary: "",
  ...more,
});
const right = answer([{ who: "Neha Rao", days: all.slice(0, 3) }, { who: "Ravi Nair", days: all.slice(3) }]);

describe("trying a class shared by two teachers", () => {
  it("Mrs Rao on Monday to Wednesday and Mr Nair on Thursday and Friday is the right answer for 3-B's English", () => {
    expect(scoreSharing(sixteen, right)).toEqual({ right: 3, of: 3, missed: [], broken: [] });
  });
  it("a temporary teacher for 3-B's English breaks no rule but misses the sharing line", () => {
    const s = scoreSharing(sixteen, answer([{ who: "Temporary teacher", days: all }]));
    expect([s.right, s.broken]).toEqual([2, []]);
  });
  it("a day on which the teacher is busy, a day left out, a day given twice and a temporary teacher as one of the two are each sent back", () => {
    const wrong = [
      [{ who: "Neha Rao", days: all.slice(0, 4) }, { who: "Ravi Nair", days: ["Friday"] }],
      [{ who: "Neha Rao", days: all.slice(0, 3) }, { who: "Ravi Nair", days: ["Friday"] }],
      [{ who: "Neha Rao", days: all.slice(0, 3) }, { who: "Ravi Nair", days: ["Wednesday", "Thursday", "Friday"] }],
      [{ who: "Neha Rao", days: all.slice(0, 3) }, { who: "Temporary teacher", days: all.slice(3) }],
    ];
    for (const w of wrong) expect(sharingProblems(sixteen.facts, answer(w))).not.toEqual([]);
  });
  it("3-A's English is not split while Mrs Rao is free for all of it", () => {
    const a = answer(right.classes[1]!.taken_by);
    a.classes[0]!.taken_by = [{ who: "Neha Rao", days: ["Monday"] }, { who: "Ravi Nair", days: all.slice(1) }];
    expect(sharingProblems(sixteen.facts, a).join()).toContain("though one person is free");
  });
  it("Mrs Rao's class handed over already counts in her two extra periods a day when 3-B is shared", () => {
    const a = (threeA: string): SharingAnswer => ({
      ...answer([{ who: "Ravi Nair", days: ["Monday"] }, { who: "Neha Rao", days: all.slice(1) }]),
      classes: [{ class: "English, 3-A", taken_by: [{ who: threeA, days: all }], reason: "" }, { class: "English, 3-B", taken_by: [{ who: "Ravi Nair", days: ["Monday"] }, { who: "Neha Rao", days: all.slice(1) }], reason: "" }],
      class_teacher: [{ section: "3-A", who: "Meena Das", reason: "" }, { section: "3-B", who: "Amit Verma", reason: "" }],
      papers: [{ class: "English, 3-B", who: "Neha Rao", reason: "" }, { class: "English, 4-A", who: "Neha Rao", reason: "" }],
    });
    expect(scoreSharing(fifteen, a("Ravi Nair"))).toEqual({ right: 6, of: 6, missed: [], broken: [] });
    expect(sharingProblems(fifteen.facts, a("Neha Rao")).length).toBeGreaterThan(0);
  });
  it("the instructions allow two people and the leave's text says who is free on which days", () => {
    expect(sharingPrompt()).toContain("two colleagues may share it by days");
    expect(sharingPrompt()).not.toContain("A class keeps one person for the whole leave.");
    expect(sharingText(sixteen.facts)).toContain("English, 3-B:\n  - Neha Rao: free on Monday, Tuesday, Wednesday\n  - Ravi Nair: free on Thursday, Friday");
    expect(sharingText(SHARING_BANK[0]!.facts)).toContain("FREE FOR PART OF A CLASS\nNone.");
  });
});
