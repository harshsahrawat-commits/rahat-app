import { describe, expect, it } from "vitest";

/**
 * The week-two plan (plan.ts): what goes in each part, who backs a line only
 * by a role three or more of the chosen hold (decision 8), what keeps the plan
 * from the heads, and the document the heads read.
 */

import { PLACES } from "./night";
import { HEADINGS, makePlan, planText, SETTINGS, whoForOf, type PlanFinding, type PlanInput } from "./plan";

const PEOPLE = [
  { id: "p-ct1", name: "Mrs Sunita Sharma", role: "Class teacher" },
  { id: "p-ct2", name: "Mr Ravi Iyer", role: "Class teacher" },
  { id: "p-ct3", name: "Ms Anjali Rao", role: "class  teacher" },
  { id: "p-ct4", name: "Mr Karan Mehta", role: "Class teacher" },
  { id: "p-acc", name: "Mr R. Verma", role: "Accounts" },
  { id: "p-vp", name: "Mrs Kapoor", role: "Vice principal" },
];

const SOURCES = [
  { id: "s-ct1", personId: "p-ct1" },
  { id: "s-ct2", personId: "p-ct2" },
  { id: "s-ct3", personId: "p-ct3" },
  { id: "s-acc", personId: "p-acc" },
  { id: "s-vp", personId: "p-vp" },
  { id: "s-handbook", personId: null },
  { id: "s-owner", personId: null },
];

const finding = (over: Partial<PlanFinding> & { id: string }): PlanFinding => ({
  sourceId: "s-handbook",
  sentence: "A finding.",
  outcome: "written_down",
  place: null,
  gapWhy: null,
  ownerAnswer: null,
  // A gap in these fixtures has had the team's check (A17) unless a test says otherwise.
  libraryMark: over.outcome === "gap" ? "new" : null,
  sameAs: null,
  ...over,
});

const FINDINGS: PlanFinding[] = [
  finding({ id: "f-form", sourceId: "s-ct1", sentence: "The leave form is not used." }),
  finding({ id: "f-form2", sourceId: "s-ct2", sentence: "Nobody fills the leave form.", sameAs: "f-form" }),
  finding({ id: "f-sat", sourceId: "s-handbook", sentence: "The first Saturday of each month is a school day.", outcome: "fits", place: "calendar" }),
  finding({ id: "f-pass", sourceId: "s-vp", sentence: "The pass mark is 33 per cent.", outcome: "fits", place: "setting.pass_mark_percent" }),
  finding({ id: "f-tally", sourceId: "s-acc", sentence: "Payslips are prepared outside Rahat in Tally.", outcome: "gap", gapWhy: "a link to Tally", ownerAnswer: "not_planned" }),
  finding({ id: "f-sign-hb", sourceId: "s-handbook", sentence: "Half-day leave is signed by the principal.", outcome: "fits", place: "leave" }),
  finding({ id: "f-sign-vp", sourceId: "s-vp", sentence: "Half-day leave is signed by the vice principal.", outcome: "fits", place: "leave" }),
];

const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  schoolName: "Green  Valley School",
  madeOn: "2026-12-01",
  people: PEOPLE,
  sources: SOURCES,
  findings: FINDINGS,
  contradictions: [{ id: "c-sign", what: "Who signs half-day leave", findingIds: ["f-sign-hb", "f-sign-vp"], chosenFindingId: null }],
  fromDocuments: [{ place: "staff", text: "84 staff from the staff list of 12 November, with Mrs Sharma as Class teacher of 4-A." }],
  finance: ["Mr R. Verma"],
  access: ["Mr Verma in Accounts will be able to see every employee's payslip"],
  ...over,
});

describe("making the plan", () => {
  it("puts each finding in its part, the documents' lines first under their place, and the settings last", () => {
    const { plan, ready, missing } = makePlan(input());
    expect(missing).toEqual([]);
    expect(ready).toBe(true);
    expect(plan.schoolName).toBe("Green Valley School");
    expect(plan.setUp).toEqual([
      { heading: "The calendar", lines: [{ text: "The first Saturday of each month is a school day.", whoSays: null }] },
      { heading: "Staff", lines: [{ text: "84 staff from the staff list of 12 November, with Mrs Sharma as Class teacher of 4-A.", whoSays: null }] },
      { heading: SETTINGS, lines: [{ text: "The pass mark is 33 per cent.", whoSays: null }] },
    ]);
    expect(plan.finance).toEqual(["Mr R. Verma"]);
    expect(plan.notYet).toEqual([{ text: "Payslips are prepared outside Rahat in Tally.", whoSays: null, why: "a link to Tally", answer: "not_planned" }]);
  });

  it("says who backs a line only by a role three or more of the chosen hold, never by one person's role", () => {
    const { plan } = makePlan(input());
    // Two of the four Class teachers, through two findings that say the same.
    expect(plan.procedures).toEqual([{ text: "The leave form is not used.", whoSays: "Two Class teachers say" }]);

    // Three of four would leave one out, and that names them: no source at all.
    const three = [...FINDINGS, finding({ id: "f-form3", sourceId: "s-ct3", sentence: "The form is never used.", sameAs: "f-form2" })];
    expect(makePlan(input({ findings: three })).plan.procedures[0]!.whoSays).toBeNull();
    // The only person in Accounts, and the only vice principal, are never named by their role.
    expect(makePlan(input()).plan.notYet[0]!.whoSays).toBeNull();
  });

  it("keeps the findings the heads are to choose between out of the other parts until they choose", () => {
    const open = makePlan(input()).plan;
    expect(open.choices).toEqual([
      {
        what: "Who signs half-day leave",
        accounts: [
          { text: "Half-day leave is signed by the principal.", whoSays: null },
          { text: "Half-day leave is signed by the vice principal.", whoSays: null },
        ],
      },
    ]);
    expect(open.setUp.find((s) => s.heading === "Staff leave")).toBeUndefined();

    const chosen = makePlan(input({ contradictions: [{ id: "c-sign", what: "Who signs", findingIds: ["f-sign-hb", "f-sign-vp"], chosenFindingId: "f-sign-vp" }] })).plan;
    expect(chosen.choices).toEqual([]);
    expect(chosen.setUp.find((s) => s.heading === "Staff leave")!.lines).toEqual([{ text: "Half-day leave is signed by the vice principal.", whoSays: null }]);
  });

  it("shows findings that have since been found to say the same as one thing, not a choice", () => {
    const same = FINDINGS.map((f) => (f.id === "f-sign-vp" ? { ...f, sameAs: "f-sign-hb" } : f));
    const { plan } = makePlan(input({ findings: same }));
    expect(plan.choices).toEqual([]);
    expect(plan.setUp.find((s) => s.heading === "Staff leave")!.lines).toEqual([{ text: "Half-day leave is signed by the principal.", whoSays: null }]);
  });

  it("still asks the heads to choose when the choice recorded is none of the contradiction's own accounts", () => {
    const stray = makePlan(input({ contradictions: [{ id: "c-sign", what: "Who signs", findingIds: ["f-sign-hb", "f-sign-vp"], chosenFindingId: "f-sat" }] })).plan;
    expect(stray.choices.map((c) => c.accounts.length)).toEqual([2]);
    expect(stray.setUp.find((s) => s.heading === "Staff leave")).toBeUndefined();
  });

  it("never offers the heads again what they turned down in another choice, and leaves a clash to the owner", () => {
    const leave = [
      ...FINDINGS.filter((f) => !f.id.startsWith("f-sign")),
      finding({ id: "f-paper", sentence: "Leave is asked on the paper form.", outcome: "fits", place: "leave" }),
      finding({ id: "f-chat", sentence: "Leave is asked on WhatsApp to the Class teacher.", outcome: "fits", place: "leave" }),
      finding({ id: "f-mail", sentence: "Leave is asked by email to the office.", outcome: "fits", place: "leave" }),
    ];
    const two = (second: string | null) =>
      makePlan(
        input({
          findings: leave,
          contradictions: [
            { id: "c1", what: "How leave is asked", findingIds: ["f-paper", "f-chat"], chosenFindingId: "f-paper" },
            { id: "c2", what: "Who leave goes to", findingIds: ["f-chat", "f-mail"], chosenFindingId: second },
          ],
        }),
      );
    // WhatsApp was turned down in the first choice, so the second is no choice: email goes in beside the paper form.
    const open = two(null);
    expect(open.plan.choices).toEqual([]);
    expect(open.plan.setUp.find((s) => s.heading === "Staff leave")!.lines.map((l) => l.text)).toEqual([
      "Leave is asked on the paper form.",
      "Leave is asked by email to the office.",
    ]);
    expect(open.ready).toBe(true);
    // Choosing in the second what they turned down in the first is for the owner to settle with them.
    const clash = two("f-chat");
    expect(clash.ready).toBe(false);
    expect(clash.missing).toContain("One choice the heads made picks what they turned down in another choice: ask them which stands.");
  });

  it("is not ready while an account the heads may choose is unsorted, has no place, or is a gap with no answer", () => {
    const accounts = [
      ...FINDINGS.filter((f) => !f.id.startsWith("f-sign")),
      finding({ id: "f-a", sentence: "Leave is asked on the paper form.", outcome: "fits", place: "leave" }),
      finding({ id: "f-b", sentence: "Leave is asked on WhatsApp.", outcome: null }),
      finding({ id: "f-c", sentence: "Leave is asked in a register.", outcome: "fits", place: null }),
      finding({ id: "f-g", sentence: "Leave is asked through the school's own app.", outcome: "gap", gapWhy: "a link to the app" }),
    ];
    const { plan, ready, missing } = makePlan(
      input({ findings: accounts, contradictions: [{ id: "c", what: "How leave is asked", findingIds: ["f-a", "f-b", "f-c", "f-g"], chosenFindingId: null }] }),
    );
    expect(plan.choices.map((c) => c.accounts.length)).toEqual([4]);
    expect(ready).toBe(false);
    expect(missing).toEqual([
      "One finding is not sorted yet.",
      "One finding that fits has no place in Rahat yet.",
      'Your answer is needed on something Rahat does not do yet: "Leave is asked through the school\'s own app."',
    ]);
  });

  it("makes one line of findings whose same-as links go round in a loop, backed by all of them", () => {
    const loop = [
      ...FINDINGS.filter((f) => !f.id.startsWith("f-form")),
      finding({ id: "f-a", sourceId: "s-ct1", sentence: "The leave form is not used.", sameAs: "f-b" }),
      finding({ id: "f-b", sourceId: "s-ct2", sentence: "Nobody fills the leave form.", sameAs: "f-a" }),
    ];
    expect(makePlan(input({ findings: loop })).plan.procedures).toEqual([{ text: "The leave form is not used.", whoSays: "Two Class teachers say" }]);
  });

  it("waits for the team's check of what Rahat already has on every gap, and leaves out one Rahat already does", () => {
    const { ready, missing, plan } = makePlan(
      input({
        findings: [
          ...FINDINGS,
          finding({ id: "f-un", sentence: "Bus routes are planned on paper.", outcome: "gap", gapWhy: "bus routes", libraryMark: null, ownerAnswer: "not_planned" }),
          finding({ id: "f-has", sentence: "Substitutions are written in a register.", outcome: "gap", gapWhy: "substitution", libraryMark: "built", ownerAnswer: "build_for_every_school" }),
          finding({ id: "f-part", sentence: "Fees are taken by UPI.", outcome: "gap", gapWhy: "fees", libraryMark: "partly_built" }),
        ],
      }),
    );
    expect(ready).toBe(false);
    expect(missing).toEqual([
      'Check what Rahat already has before calling this something Rahat does not do: "Bus routes are planned on paper."',
      'Rahat already does this, so sort it again as something that fits: "Substitutions are written in a register."',
      'Your answer is needed on something Rahat does not do yet: "Fees are taken by UPI."',
    ]);
    expect(plan.notYet.map((l) => l.text)).toEqual(["Payslips are prepared outside Rahat in Tally."]);
  });

  it("is not ready while a finding is unsorted or has no place, a gap has no answer, or nobody is in Finance", () => {
    const { ready, missing } = makePlan(
      input({
        findings: [
          ...FINDINGS,
          finding({ id: "f-u1", outcome: null }),
          finding({ id: "f-u2", outcome: null }),
          finding({ id: "f-np", outcome: "fits", place: "nowhere" }),
          finding({ id: "f-gap", sentence: "Bus routes are planned on paper.", outcome: "gap", gapWhy: "bus routes" }),
        ],
        fromDocuments: [{ place: "canteen", text: "The canteen menu." }],
        finance: [" "],
      }),
    );
    expect(ready).toBe(false);
    expect(missing).toEqual([
      "2 findings are not sorted yet.",
      "One finding that fits has no place in Rahat yet.",
      "One line from the documents has no place in Rahat.",
      'Your answer is needed on something Rahat does not do yet: "Bus routes are planned on paper."',
      "Nobody in Finance who can sign in is named yet: ask who handles salaries and fees.",
    ]);
  });

  it("lists a finding's line that holds a chosen person's name for the owner, but not finance, access or the documents' lines", () => {
    const named = [...FINDINGS, finding({ id: "f-named", sourceId: "s-ct4", sentence: "Ravi says the rota is not followed." })];
    const { namesToCheck } = makePlan(input({ findings: named }));
    expect(namesToCheck).toEqual([{ text: "Ravi says the rota is not followed.", name: "Mr Ravi Iyer" }]);
  });

  it("gives every place in Rahat a heading for the heads, the settings under one", () => {
    for (const place of Object.keys(PLACES)) {
      if (place.startsWith("setting.")) expect(HEADINGS[place]).toBeUndefined();
      else expect(HEADINGS[place]).toBeTruthy();
    }
  });
});

describe("the document the heads read", () => {
  it("writes each part in plain words, with who backs a line, and leaves out an empty part", () => {
    const { plan } = makePlan(input());
    expect(planText(plan)).toBe(
      [
        "# The plan for Green Valley School",
        "",
        "Made on 1 December 2026.",
        "",
        "## What Rahat will set up",
        "",
        "### The calendar",
        "",
        "- The first Saturday of each month is a school day.",
        "",
        "### Staff",
        "",
        "- 84 staff from the staff list of 12 November, with Mrs Sharma as Class teacher of 4-A.",
        "",
        "### Settings",
        "",
        "- The pass mark is 33 per cent.",
        "",
        "### Who handles finance",
        "",
        "- Mr R. Verma",
        "",
        "### Who will be able to see what",
        "",
        "- Mr Verma in Accounts will be able to see every employee's payslip.",
        "",
        "## How this school does things",
        "",
        "- The leave form is not used (two Class teachers say so).",
        "",
        "## Where the school said two things",
        "",
        "For each, please choose the one Rahat should follow.",
        "",
        "### Who signs half-day leave",
        "",
        "- Half-day leave is signed by the principal.",
        "- Half-day leave is signed by the vice principal.",
        "",
        "## What Rahat does not do yet",
        "",
        "- Payslips are prepared outside Rahat in Tally. Rahat would need: a link to Tally. This is not planned.",
        "",
      ].join("\n"),
    );

    const bare = planText(makePlan(input({ findings: [], contradictions: [], fromDocuments: [], finance: [], access: [], madeOn: "soon" })).plan);
    expect(bare).toBe(["# The plan for Green Valley School", "", "Made on soon.", "", "## What Rahat will set up", "", "### Who handles finance", "", "- Nobody yet.", ""].join("\n"));
  });

  it("tells the heads which of what Rahat does not do yet is being built for their school", () => {
    const findings = FINDINGS.map((f) => (f.id === "f-tally" ? { ...f, ownerAnswer: "build_for_this_school" as const } : f));
    expect(planText(makePlan(input({ findings })).plan)).toContain(
      "- Payslips are prepared outside Rahat in Tally. Rahat would need: a link to Tally. Rahat is building this for your school.",
    );
  });
});

describe("who each rule is for (audit F-045)", () => {
  const WHO = { kinds: [{ id: "k-office", name: "Office" }, { id: "k-teacher", name: "Teacher" }], responsibilities: [{ code: "leave_approver", name: "Leave approver" }] };
  const fees = finding({ id: "f-fees", sourceId: "s-acc", sentence: "The office collects fees in the first week.", forKind: "k-office" });
  const answers = finding({ id: "f-answer", sentence: "A leave request is answered within a day.", outcome: "fits", place: "leave", forCode: "leave_approver" });

  it("says 'For: Office.' beside the fees rule the team marked for the office, and the rulebook carries it for the office", () => {
    const { plan, missing, rulebook } = makePlan(input({ findings: [...FINDINGS, fees, answers], whoFor: WHO }));
    expect(missing).toEqual([]);
    expect(plan.procedures).toContainEqual({ text: "The office collects fees in the first week.", whoSays: null, forWho: "Office" });
    expect(planText(plan)).toContain("- The office collects fees in the first week. For: Office.");
    expect(planText(plan)).toContain("- A leave request is answered within a day. For: Leave approver.");
    expect(rulebook).toContainEqual({ place: "procedure", words: "The office collects fees in the first week.", forKind: "k-office", forCode: null });
    expect(rulebook).toContainEqual({ place: "leave", words: "A leave request is answered within a day.", forKind: null, forCode: "leave_approver" });
  });

  it("leaves a rule for everyone as it always read, with no word of who it is for", () => {
    const { plan, rulebook } = makePlan(input({ whoFor: WHO }));
    expect(plan.procedures.map((l) => l.text)).toEqual(["The leave form is not used."]);
    expect(Object.keys(plan.procedures[0]!).sort()).toEqual(["text", "whoSays"]);
    expect(rulebook.every((r) => r.forKind === null && r.forCode === null)).toBe(true);
  });

  it("keeps the plan from the heads while a rule is for a kind of staff or a responsibility the school does not have", () => {
    const gone = finding({ id: "f-gone", sentence: "The bus desk opens at 7.", forKind: "k-retired" });
    const { ready, missing } = makePlan(input({ findings: [...FINDINGS, gone], whoFor: WHO }));
    expect(ready).toBe(false);
    expect(missing).toEqual(['A rule is for a kind of staff or a responsibility the school does not have: "The bus desk opens at 7."']);
  });
});

describe("a procedure with its steps (Harsh, 28 November 2026)", () => {
  const LATE_BUS = "Ring the driver\nIf the bus is more than 15 minutes late: ring each parent\nTell the front desk\nNote it in the bus book";
  const bus = finding({ id: "f-bus", sentence: "A late bus is told to the parents.", procedureName: "Late bus", procedureSteps: LATE_BUS });
  const steps = ["Ring the driver", "If the bus is more than 15 minutes late: ring each parent", "Tell the front desk", "Note it in the bus book"];

  it("puts Late bus in the plan with its four steps, numbered under its own name, after the rules that are one line", () => {
    const { plan, ready, rulebook } = makePlan(input({ findings: [bus, ...FINDINGS] }));
    expect(ready).toBe(true);
    expect(plan.procedures).toEqual([
      { text: "A late bus is told to the parents.", whoSays: null, procedure: { name: "Late bus", steps } },
      { text: "The leave form is not used.", whoSays: "Two Class teachers say" },
    ]);
    expect(planText(plan)).toContain(
      [
        "## How this school does things",
        "",
        "- The leave form is not used (two Class teachers say so).",
        "",
        "### Late bus",
        "",
        "A late bus is told to the parents.",
        "",
        "1. Ring the driver",
        "2. If the bus is more than 15 minutes late: ring each parent",
        "3. Tell the front desk",
        "4. Note it in the bus book",
        "",
      ].join("\n"),
    );
    expect(rulebook).toContainEqual({ place: "procedure", words: "A late bus is told to the parents.", forKind: null, forCode: null, procedure: { name: "Late bus", steps } });
  });

  it("leaves a rule with no steps the one line it was, in the plan and in the rulebook", () => {
    const { plan, rulebook } = makePlan(input({ findings: [finding({ id: "f-form", sentence: "The leave form is not used.", procedureName: null, procedureSteps: null })] , contradictions: [] }));
    expect(plan.procedures).toEqual([{ text: "The leave form is not used.", whoSays: null }]);
    expect(rulebook).toEqual([{ place: "procedure", words: "The leave form is not used.", forKind: null, forCode: null }]);
    expect(Object.keys(plan.procedures[0]!).sort()).toEqual(["text", "whoSays"]);
    expect(Object.keys(rulebook[0]!).sort()).toEqual(["forCode", "forKind", "place", "words"]);
  });

  it("keeps the plan from the heads while two procedures have one name, whatever its capitals", () => {
    const again = finding({ id: "f-bus2", sentence: "The bus desk rings the driver.", procedureName: "late-bus", procedureSteps: "Ring the driver" });
    const { ready, missing } = makePlan(input({ findings: [...FINDINGS, bus, again] }));
    expect(ready).toBe(false);
    expect(missing).toEqual(['Two procedures are called "late-bus": give one of them another name.']);
  });

  it("keeps Late bus and its steps when another interview turns out to say the same rule and now speaks for both", () => {
    const first = finding({ id: "f-first", sentence: "Parents hear of a late bus.", procedureName: null, procedureSteps: null });
    const { plan, ready, rulebook } = makePlan(input({ findings: [first, { ...bus, sameAs: "f-first" }, ...FINDINGS] }));
    expect(ready).toBe(true);
    expect(plan.procedures).toContainEqual({ text: "Parents hear of a late bus.", whoSays: null, procedure: { name: "Late bus", steps } });
    expect(rulebook).toContainEqual({ place: "procedure", words: "Parents hear of a late bus.", forKind: null, forCode: null, procedure: { name: "Late bus", steps } });
    // Steps on a finding that is not written down are nobody's procedure.
    const fits = { ...bus, sameAs: "f-first", outcome: "fits" as const, place: "calendar" };
    expect(makePlan(input({ findings: [first, fits, ...FINDINGS] })).plan.procedures).toContainEqual({ text: "Parents hear of a late bus.", whoSays: null });
  });

  it("keeps the plan from the heads while two findings that say the same hold two sets of steps", () => {
    const first = finding({ id: "f-first", sentence: "Parents hear of a late bus.", procedureName: "Late bus", procedureSteps: LATE_BUS });
    const why = (name: string, held: string) =>
      `Two sets of steps stand for one rule: "Parents hear of a late bus." The plan shows "Late bus". The other is "${name}": ${held}. Open the steps and save the set you want: it takes the place of both.`;
    const made = (over: Partial<PlanFinding>) => makePlan(input({ findings: [{ ...bus, sameAs: "f-first", ...over }, first, ...FINDINGS] }));
    expect(made({ procedureSteps: "Ring the office\nWait at the gate" })).toMatchObject({ ready: false, missing: [why("Late bus", "Ring the office; Wait at the gate")] });
    expect(made({ procedureName: "Bus breaks down" })).toMatchObject({ ready: false, missing: [why("Bus breaks down", steps.join("; "))] });
    // The same steps typed twice are one set, however the lines are numbered; the one that speaks for the group is read first.
    expect(made({ procedureName: "late bus", procedureSteps: LATE_BUS.split("\n").map((l, i) => `${i + 1}. ${l}`).join("\n") })).toMatchObject({ ready: true, missing: [] });
    expect(made({ procedureName: "late bus" }).plan.procedures[0]!.procedure).toEqual({ name: "Late bus", steps });
  });

  it("keeps the plan from the heads while the office's steps for Cash counting would become everyone's", () => {
    const whoFor = { kinds: [{ id: "k-office", name: "Office" }], responsibilities: [{ code: "leave_approver", name: "Leave approver" }] };
    // Mrs Sharma's answer, for everyone, speaks for both; Mrs Das's, for the office, holds the steps.
    const sharma = finding({ id: "f-sharma", sentence: "Cash is counted every day." });
    const das = finding({ id: "f-das", sentence: "The office counts the cash.", sameAs: "f-sharma", forKind: "k-office", procedureName: "Cash counting", procedureSteps: "Count the cash\nSign the book" });
    const made = (...findings: PlanFinding[]) => makePlan(input({ findings: [...findings, ...FINDINGS], whoFor }));
    const why = 'The steps of "Cash counting" were written for other people than its rule is for: "Cash is counted every day." Say who the rule is for, or, if the steps are right for them, open the steps and save them.';
    expect(made(sharma, das)).toMatchObject({ ready: false, missing: [why] });
    expect(made({ ...sharma, forCode: "leave_approver" }, das)).toMatchObject({ ready: false, missing: [why] });
    expect(made({ ...sharma, forKind: "k-office" }, { ...das, forKind: null })).toMatchObject({ ready: false, missing: [why] });
    expect(made(sharma, { ...das, forKind: null, forCode: "leave_approver" })).toMatchObject({ ready: false, missing: [why] });
    // Settled: the rule is for the office, or the same steps stand on the rule itself.
    expect(made({ ...sharma, forKind: "k-office" }, das).missing).toEqual([]);
    expect(made({ ...sharma, procedureName: das.procedureName, procedureSteps: das.procedureSteps }, das).missing).toEqual([]);
  });

  it("keeps the plan from the heads while the finding that speaks for the steps is not written down", () => {
    const first = finding({ id: "f-first", sentence: "Parents hear of a late bus.", outcome: "fits", place: "calendar" });
    expect(makePlan(input({ findings: [first, { ...bus, sameAs: "f-first" }, ...FINDINGS] }))).toMatchObject({
      ready: false,
      missing: ['"Late bus" has steps, but the finding that speaks for it is not sorted as written down: "Parents hear of a late bus."'],
    });
  });

  it("holds the accounts of an open choice to the same, and never one the heads turned down", () => {
    const long = { ...bus, procedureSteps: Array.from({ length: 13 }, (_, i) => `Step ${i + 1} of the bus desk`).join("\n") };
    const other = finding({ id: "f-other", sentence: "The transport in-charge rings the parents." });
    const made = (chosenFindingId: string | null) =>
      makePlan(input({ findings: [long, other, ...FINDINGS], contradictions: [{ id: "c-bus", what: "Who rings the parents", findingIds: ["f-bus", "f-other"], chosenFindingId }] })).missing;
    expect(made(null)).toHaveLength(1);
    expect(made("f-bus")).toHaveLength(1);
    expect(made("f-other")).toEqual([]);
  });

  it("takes a procedure of 12 steps, each of 300 characters, and keeps the plan from the heads at 13 steps or 301 characters", () => {
    const why = '"Late bus" is too long for a school skill: keep it to 12 steps, each of at most 300 characters.';
    const made = (count: number, length: number) =>
      makePlan(input({ findings: [{ ...bus, procedureSteps: Array.from({ length: count }, () => "x".repeat(length)).join("\n") }, ...FINDINGS] }));
    expect(made(12, 300)).toMatchObject({ ready: true, missing: [] });
    expect(made(13, 10)).toMatchObject({ ready: false, missing: [why] });
    expect(made(1, 301)).toMatchObject({ ready: false, missing: [why] });
  });

  it("keeps the plan from the heads while one rule for the same people has two procedures, and not when each is for other people", () => {
    const again = { ...bus, id: "f-bus2", sentence: "A late bus is told  to the parents.", procedureName: "Bus breaks down", procedureSteps: "Ring the driver" };
    const { ready, missing } = makePlan(input({ findings: [...FINDINGS, bus, again] }));
    expect(ready).toBe(false);
    expect(missing).toEqual(['Two procedures are written for one rule, "A late bus is told to the parents.": keep the steps under one of them.']);
    const whoFor = { kinds: [{ id: "k-office", name: "Office" }], responsibilities: [] };
    expect(makePlan(input({ findings: [...FINDINGS, bus, { ...again, forKind: "k-office" }], whoFor })).missing).toEqual([]);
    expect(makePlan(input({ findings: [...FINDINGS, bus, { ...again, procedureName: null, procedureSteps: null }] })).missing).toEqual([]);
  });

  it("lists a step or a name that holds a chosen person's name for the owner to read first", () => {
    const named = { ...bus, procedureName: "Mrs Kapoor's late bus", procedureSteps: "Ring the driver\nMr Karan Mehta rings each parent" };
    expect(makePlan(input({ findings: [...FINDINGS, named] })).namesToCheck).toEqual([
      { text: "Mrs Kapoor's late bus", name: "Mrs Kapoor" },
      { text: "Mr Karan Mehta rings each parent", name: "Mr Karan Mehta" },
    ]);
  });
});

describe("the list of who a rule can be for, as the database answers it", () => {
  it("keeps each kind with an id and a name and each responsibility with a code and a name, and nothing else", () => {
    expect(
      whoForOf({
        kinds: [{ id: "k1", name: "Office" }, { id: "", name: "Nobody" }, { name: "No id" }],
        responsibilities: [{ code: "leave_approver", name: "Leave approver" }, { code: "x" }],
      }),
    ).toEqual({ kinds: [{ id: "k1", name: "Office" }], responsibilities: [{ code: "leave_approver", name: "Leave approver" }] });
    expect(whoForOf(null)).toEqual({ kinds: [], responsibilities: [] });
  });
});
