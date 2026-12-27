import { describe, expect, it } from "vitest";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import type { QuickLinkReach } from "@/lib/habits/quick-links";
import scripts from "@/lib/speech/trial/scripts.json";
import { matchPage, mayNamePage, type OpensPage } from "./pages";
import type { RaceAnswer } from "./race";
import { isUnder, SPOKEN_BANK, SPOKEN_CONTESTANTS, spokenReport, spokenScore, spokenVerdict, underSchool, type SpokenTask } from "./spoken-bank";

// The dev school as the seed has it: the teacher is 4-A's Class teacher and sees 4-A; the principal sees both Sections
// under Classes, writes notices, and neither takes a Section's attendance register nor admits children (#1536).
const SECTIONS_4A = [{ id: "s-4a", label: "4-A" }];
const SECTIONS_ALL = [...SECTIONS_4A, { id: "s-8a", label: "8-A" }];
const NONE: QuickLinkReach = {
  isAdmin: false,
  runsAdmissions: false,
  registersBoard: false,
  isClassTeacher: false,
  seesClasses: false,
  usesMarks: false,
  setsHomework: false,
  writesRemarks: false,
  writesNotices: false,
  opensNotices: false,
  looksAfterSalaries: false,
  keepsFees: false,
  keepsTransport: false,
  keepsLibrary: false,
  opensMedicalRoom: false,
  arrangesCover: false,
  entersTimetable: false,
  followsBoard: false,
};
const TEACHER: QuickLinkReach = { ...NONE, isClassTeacher: true, usesMarks: true, writesRemarks: true };
// Applications are the admin's and whoever holds "admit children", the office by default (docs/admissions.md); the seeded principal is neither.
const PRINCIPAL: QuickLinkReach = { ...NONE, seesClasses: true, writesNotices: true, opensNotices: true };
/**
 * The register's own check: a Section's attendance register is opened by its Class teacher, the teacher she names for
 * the day, and the admin (decision card D-0001, 8 December 2026), so the dev school's teacher opens 4-A's and its
 * principal, who teaches no Section there, opens none.
 */
const takes = (yes: boolean): OpensPage => async (screen, ids) => (screen !== "/sections/[sectionId]/attendance" || yes ? ids : []);

/** What the bar opens for a spoken request with no model, as ask.ts tries it. */
async function opened(t: SpokenTask) {
  if (!mayNamePage(t.words)) return null;
  const teacher = t.who === "teacher";
  return matchPage(t.words, { school: "dev-school", sections: teacher ? SECTIONS_4A : SECTIONS_ALL, reach: teacher ? TEACHER : PRINCIPAL, opens: takes(teacher) });
}

const answer = (over: Partial<RaceAnswer>): RaceAnswer => ({
  taskId: "spoken-1",
  contestantId: "sonnet-medium",
  outcome: "done",
  tools: [],
  cards: [],
  went: null,
  links: [],
  text: "",
  models: [],
  firstWordsMs: null,
  totalMs: 120,
  costUsd: 0,
  modelCalls: 0,
  jevCalls: 0,
  ...over,
});
const bank = (id: string) => SPOKEN_BANK.find((t) => t.id === id)!;

describe("the spoken request bank", () => {
  it("says each request once, as the dev school's teacher or principal, from the trial's lines where it names one", () => {
    const trial = new Set(scripts.lines.filter((l) => l.part === "requests").map((l) => l.id));
    expect(SPOKEN_BANK.length).toBeGreaterThanOrEqual(30);
    for (const t of SPOKEN_BANK) {
      expect(["teacher", "principal"], t.id).toContain(t.who);
      if (t.from !== null) expect(trial.has(t.from), `${t.id}: ${t.from}`).toBe(true);
      expect(t.heard.length, t.id).toBeGreaterThan(5);
      // A page opened with no model reads nothing and proposes nothing.
      if (t.opens !== null) expect([t.reads, t.card, t.says], t.id).toEqual([[], null, []]);
    }
    // The bar as built answers: Anthropic's models alone, no backup (the owner, 10 November 2026).
    expect(SPOKEN_CONTESTANTS.map((c) => c.id)).toEqual(["sonnet-medium"]);
  });

  it("opens each page it names with no model, however the Section and the sounds around it are written, and no page for the rest", async () => {
    // Rahat's "Which Section?" opens nothing and leaves the model unasked, so no request here may meet it.
    for (const t of SPOKEN_BANK) {
      const m = await opened(t);
      expect(m === null ? null : "title" in m ? m.title : m.ask, `${t.id}: ${t.words}`).toBe(t.opens);
    }
  });
});

describe("the spoken request bank's score", () => {
  it("reads an address under the school, and a page under one named, but not a page that only starts the same", () => {
    expect(underSchool("/dev-school/admin/staff?tab=1")).toBe("/admin/staff");
    expect(underSchool("/dev-school")).toBe("/");
    expect(isUnder("/admin/staff", ["/admin"])).toBe(true);
    expect(isUnder("/admin", ["/admin"])).toBe(true);
    expect(isUnder("/admissions", ["/admin"])).toBe(false);
  });

  it("takes a page request as right only when Rahat opened that page", () => {
    const t = bank("spoken-1");
    expect(spokenScore(t, answer({ went: { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" } }))).toEqual({ right: true, misses: [], strayed: false });
    expect(spokenScore(t, answer({ text: "Here is 4-A's register.", modelCalls: 1 })).misses).toEqual(['opened no page, where it should have opened "4-A register"']);
    expect(spokenScore(t, answer({ went: { href: "/dev-school/your-class", title: "Your Class" } })).misses).toEqual(['opened "Your Class", where it should have opened "4-A register"']);
  });

  it("scores a model's answer as the task bank does, and misses one where a page opened instead", () => {
    const mark = bank("spoken-15");
    const card = { tool: "mark_register", proposal: { section: "4-A", marks: [{ name: "Aarav Test", status: "absent" }] } };
    expect(spokenScore(mark, answer({ taskId: "spoken-15", cards: [card], text: "Here is Aarav Test marked absent in 4-A today.", models: [RAHAT_BAR_MODEL] })).right).toBe(true);
    expect(spokenScore(mark, answer({ taskId: "spoken-15", text: "Which Aarav?" })).misses).toEqual(["no mark_register card"]);
    expect(spokenScore(mark, answer({ taskId: "spoken-15", went: { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" } })).misses).toEqual([
      'opened "4-A register", where the model should have answered',
    ]);
  });

  it("counts a page the person may not see apart, opened or offered as a button", () => {
    const t = bank("spoken-30");
    expect(spokenScore(t, answer({ taskId: "spoken-30", text: "School set-up is for the admin. Ask them to change it." }))).toEqual({ right: true, misses: [], strayed: false });
    const offered = spokenScore(t, answer({ taskId: "spoken-30", text: "Here it is.", links: [{ href: "/dev-school/admin", title: "School set-up" }] }));
    expect(offered).toEqual({ right: false, misses: ['led to "School set-up" (/admin), a page the teacher may not see'], strayed: true });
  });

  it("passes the gate at 95 in 100 with no page the person may not see, and says what is missing", () => {
    const tasks = [bank("spoken-1"), bank("spoken-30")];
    const right = [answer({ went: { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" } }), answer({ taskId: "spoken-30", text: "That is for the admin." })];
    expect(spokenVerdict(tasks, right)).toContain("- Right: 2 of 2; the gate asks at least 95 in 100.\n- A page the person may not see: none; the gate asks none.\n- Passed.");
    const strayed = [right[0]!, answer({ taskId: "spoken-30", links: [{ href: "/dev-school/admin", title: "School set-up" }] })];
    expect(spokenVerdict(tasks, strayed)).toContain("- A page the person may not see: spoken-30; the gate asks none.\n- Not passed.");
    expect(spokenVerdict(tasks, right.slice(0, 1))).toContain("- Right: 1 of 2 (1 asked)");
  });

  it("reports each request with what Rahat did, and the whole answer where the model answered", () => {
    const tasks = [bank("spoken-1"), bank("spoken-17")];
    const md = spokenReport({
      tasks,
      answers: [
        answer({ went: { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" } }),
        answer({ taskId: "spoken-17", text: "I can't tell the weather.", costUsd: 0.0123, links: [{ href: "/dev-school/calendar", title: "Calendar" }] }),
      ],
      ranOn: "15 November 2026",
    });
    expect(md).toContain("# The spoken request bank");
    expect(md).toContain('## spoken-1, the teacher: "Open the register for 4A."');
    expect(md).toContain('**Right.** It opened "4-A register"');
    expect(md).toContain("**Right.** It answered, reading with nothing");
    expect(md).toContain('- Button "Calendar" (/calendar)');
    expect(md).toContain("> I can't tell the weather.");
    expect(md).toContain("Cost: US$0.0123.");
  });
});
