import { describe, expect, it } from "vitest";
import { dayWords, SKILLS_PAGE_COPY, skillsPage, type PageSkill, type PageUse, type PageVersion } from "./skills-page";

const NOW = new Date("2026-11-06T09:00:00Z");
const ME = "user-sharma";
const BOSE = "user-bose";

const skill = (id: string, name: string, over: Partial<PageSkill> = {}): PageSkill => ({
  id,
  name,
  scope: "personal",
  status: "active",
  currentVersion: 1,
  createdAt: "2026-10-21T04:00:00Z",
  proposedBy: null,
  decidedAt: null,
  decidedBy: null,
  ...over,
});
const version = (skillId: string, n: number, steps: string, writtenAt: string): PageVersion => ({ id: `${skillId}-v${n}`, skillId, n, steps, writtenAt });

const FRIDAY = skill("friday", "Friday absences", { currentVersion: 2 });
const REMINDER = skill("reminder", "Test reminder to families");
const PTM = skill("ptm", "PTM slips", { scope: "school", proposedBy: BOSE, decidedAt: "2026-10-20T06:00:00Z", decidedBy: BOSE });
const WAITING = skill("waiting", "Monday register", { scope: "school", status: "waiting", proposedBy: ME, createdAt: "2026-11-04T05:00:00Z" });

const VERSIONS = [
  version("friday", 1, "List who in 3-A was absent this week", "2026-10-23T04:00:00Z"),
  version("friday", 2, "List who in 3-A was absent twice or more this week\nDraft a note to each of their families", "2026-10-30T04:00:00Z"),
  version("reminder", 1, "Find 3-A's next test\nDraft a notice to 3-A's families", "2026-10-21T04:00:00Z"),
  version("ptm", 1, "List each child of your Section\nDraft the slip for each family", "2026-10-19T04:00:00Z"),
  version("waiting", 1, "Open 4-A's register", "2026-11-04T05:00:00Z"),
];

const uses = (versionId: string, ...at: string[]): PageUse[] => at.map((startedAt) => ({ versionId, startedAt }));
const NAMES = new Map([
  [BOSE, "Ms Anita Bose"],
  [ME, "Mrs Sunita Sharma"],
]);

describe("Your skills", () => {
  it("lists the person's own skills with their version, how often they used them and their older versions, newest first", () => {
    const page = skillsPage(
      {
        skills: [REMINDER, FRIDAY],
        versions: VERSIONS,
        uses: [...uses("friday-v1", "2026-10-23T08:00:00Z"), ...uses("friday-v2", "2026-10-30T08:00:00Z", "2026-11-06T08:30:00Z")],
        names: NAMES,
        me: ME,
        admin: false,
      },
      NOW,
    );
    expect(page.yours.map((c) => c.name)).toEqual(["Friday absences", "Test reminder to families"]);
    expect(page.yours[0]).toEqual({
      skillId: "friday",
      name: "Friday absences",
      scope: "personal",
      version: 2,
      steps: ["List who in 3-A was absent twice or more this week", "Draft a note to each of their families"],
      stepsText: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families",
      line: "Version 2, written on 30 October. Used 3 times, last on 6 November",
      schedules: [],
      older: [{ n: 1, line: "Version 1, written on 23 October", steps: ["List who in 3-A was absent this week"] }],
      mayChange: true,
    });
    expect(page.yours[1].line).toBe("Version 1, kept on 21 October. Not used yet");
    expect(page.yours[1].older).toEqual([]);
  });

  it("shows the school's skills to everyone, and lets only the admin change them", () => {
    const input = { skills: [PTM], versions: VERSIONS, uses: uses("ptm-v1", "2026-11-02T08:00:00Z", "2026-11-03T08:00:00Z"), names: NAMES, me: ME };
    const teacher = skillsPage({ ...input, admin: false }, NOW);
    expect(teacher.school).toHaveLength(1);
    expect(teacher.school[0]).toMatchObject({ mayChange: false, line: "Approved by Ms Anita Bose on 20 October. Version 1. Used twice, last on 3 November" });
    expect(skillsPage({ ...input, admin: true }, NOW).school[0].mayChange).toBe(true);
    // Without the approver's name, still the day it came in.
    expect(skillsPage({ ...input, names: new Map(), admin: false }, NOW).school[0].line).toMatch(/^For all staff on 20 October\. Version 1\./);
  });

  it("says a skill that came from School rules is from there, on the day, and who stopping it touches", () => {
    // Harsh, 28 November 2026: a procedure with steps becomes a school skill; it is for whoever its line in School rules is for.
    const cash = skill("cash", "Cash counting", { scope: "school", decidedAt: "2026-11-03T06:00:00Z", fromRules: true });
    const versions = [version("cash", 1, "Count the notes\nWrite the total in the cash book", "2026-11-03T06:00:00Z"), ...VERSIONS];
    const page = skillsPage({ skills: [cash, PTM], versions, uses: [], names: NAMES, me: BOSE, admin: true }, NOW);
    expect(page.school.map((c) => [c.name, c.line, c.fromRules ?? false])).toEqual([
      ["Cash counting", "From School rules on 3 November. Version 1. Not used yet", true],
      ["PTM slips", "Approved by Ms Anita Bose on 20 October. Version 1. Not used yet", false],
    ]);
    expect(SKILLS_PAGE_COPY.stopQuestion("Cash counting", true, false, true)).toBe(
      `Stop "Cash counting" for everyone its line in School rules is for? The line stays. A stopped skill can't be started again; you can keep a new one. A scheduled task that follows it won't run again.`,
    );
    expect(SKILLS_PAGE_COPY.schoolHint).not.toContain("Every member of staff");
  });

  it("tells the admin when a skill's rule is taken out of School rules, so nobody uses it for now, and lets her stop it for good", () => {
    const cash = skill("cash", "Cash counting", { scope: "school", decidedAt: "2026-11-03T06:00:00Z", fromRules: true, ruleOut: true });
    const versions = [version("cash", 1, "Count the notes\nWrite the total in the cash book", "2026-11-03T06:00:00Z"), ...VERSIONS];
    const page = skillsPage({ skills: [cash, PTM], versions, uses: [], names: NAMES, me: BOSE, admin: true }, NOW);
    expect(page.school.map((c) => [c.name, c.ruleOut ?? false, c.mayChange])).toEqual([
      ["Cash counting", true, true],
      ["PTM slips", false, true],
    ]);
    expect(SKILLS_PAGE_COPY.ruleOut).toBe("Its rule is taken out of School rules, so nobody can use it for now. It comes back with the rule.");
    expect(SKILLS_PAGE_COPY.stopQuestion("Cash counting", true, false, true, true)).toBe(
      `Stop "Cash counting" for good? It won't come back with its rule. A stopped skill can't be started again; you can keep a new one. A scheduled task that follows it won't run again.`,
    );
  });

  it("puts a waiting school skill before the admin to answer, and before whoever proposed it to wait", () => {
    const input = { skills: [WAITING], versions: VERSIONS, uses: [], names: NAMES };
    const admin = skillsPage({ ...input, me: BOSE, admin: true }, NOW);
    expect(admin.toAnswer).toEqual([expect.objectContaining({ name: "Monday register", line: "Proposed by Mrs Sunita Sharma on 4 November. Version 1", older: [] })]);
    expect(admin.proposed).toEqual([]);
    const proposer = skillsPage({ ...input, me: ME, admin: false }, NOW);
    expect(proposer.proposed).toEqual([expect.objectContaining({ line: "Proposed by you on 4 November. Version 1", mayChange: false })]);
    expect(proposer.toAnswer).toEqual([]);
    // Anyone else at the school does not see it at all (and the database would not hand it to them).
    expect(skillsPage({ ...input, me: "user-other", admin: false }, NOW)).toEqual({ yours: [], school: [], toAnswer: [], proposed: [] });
  });

  it("says when the person has a skill on a schedule, under Yours and From the school", () => {
    const page = skillsPage(
      {
        skills: [FRIDAY, PTM, REMINDER],
        versions: VERSIONS,
        uses: [],
        names: NAMES,
        me: ME,
        admin: false,
        schedules: [
          { skillId: "friday", title: "Friday absences", weekdays: [5], onDate: null, at: "15:00" },
          { skillId: "ptm", title: "PTM slips", weekdays: [], onDate: "2026-11-21", at: "07:30" },
        ],
      },
      NOW,
    );
    expect(page.yours.find((c) => c.skillId === "friday")?.schedules).toEqual(["On a schedule: every Friday at 3 pm"]);
    expect(page.yours.find((c) => c.skillId === "reminder")?.schedules).toEqual([]);
    expect(page.school[0].schedules).toEqual(["On a schedule: on Saturday, 21 November 2026 at 7:30 am"]);
    // Stopping one says its schedule won't run again; a school's skill may be on anyone's schedule.
    expect(SKILLS_PAGE_COPY.stopQuestion("Friday absences", false, true)).toBe(
      `Stop using "Friday absences"? A stopped skill can't be started again; you can keep a new one. A scheduled task that follows it won't run again.`,
    );
    expect(SKILLS_PAGE_COPY.stopQuestion("Friday absences", false)).not.toContain("scheduled");
    expect(SKILLS_PAGE_COPY.stopQuestion("PTM slips", true)).toContain("A scheduled task that follows it won't run again.");
  });

  it("leaves out a skill whose version in use it cannot read", () => {
    expect(skillsPage({ skills: [skill("lost", "Lost", { currentVersion: 3 })], versions: [], uses: [], names: NAMES, me: ME, admin: false }, NOW).yours).toEqual([]);
  });

  it("names a day as India's, with the year only when it is not this year's", () => {
    expect(dayWords("2026-10-30T20:00:00Z", "2026-11-06")).toBe("31 October");
    expect(dayWords("2025-12-01T04:00:00Z", "2026-11-06")).toBe("1 December 2025");
  });

  it("says on My memory how many skills are in use, and how many wait for the admin's answer", () => {
    expect(SKILLS_PAGE_COPY.onMemoryLine(0, 0)).toBe('None in use yet. Say "keep this as a skill" in the Rahat bar.');
    expect(SKILLS_PAGE_COPY.onMemoryLine(1, 0)).toBe("1 skill in use.");
    expect(SKILLS_PAGE_COPY.onMemoryLine(3, 2)).toBe("3 skills in use. 2 are waiting for your answer.");
  });
});
