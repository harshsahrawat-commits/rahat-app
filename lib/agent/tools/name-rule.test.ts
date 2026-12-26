// The Rahat bar's attendance and marks cards under one rule for a child's name, the marks sheet's (the coordinator, 22
// December 2026, for #1550): a small slip in a name is taken only when one child fits, judged over every child the
// person could mean in that sentence and not only one Section, unless they named the Section or are on its page; a name
// spoken is spelled by the speech service, so a Mohammed and a Mohammad are both asked about, while a name typed counts
// as typed; and the card shows the child as the school writes them, with their Section, before anything is saved.
import { describe, expect, it, vi } from "vitest";
import type { MarkGroup, TestPage, TestRow } from "@/app/[school]/marks/read";
import { marksChange } from "../changes/marks";
import { registerChange, type RegisterMarks } from "../changes/register";
import type { SheetMarks } from "../changes/marks";
import type { ServerSupabase, StaffToolContext } from "./context";
import { marksTools, type MarksReads } from "./marks";
import { answerTo, registerTools, saidBy, type RegisterReads, type RosterChild } from "./register";
import type { AnyRahatTool, ToolTurn } from "./shape";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SEC_4A = { id: id(41), label: "4-A" };
const SEC_4B = { id: id(42), label: "4-B" };
const TODAY = "2026-11-04";

const kid = (n: number, name: string, roll: string): RosterChild => ({ id: id(n), name, rollNo: roll, admissionNo: `DEV-${String(n).padStart(3, "0")}` });
const SHWETA = kid(1, "Shweta Mehta", "1");
const ZUBIN = kid(2, "Zubin Rao", "2");
const SWETA_RAO = kid(3, "Sweta Rao", "4");
const KABIR = kid(4, "Kabir Shah", "5");
const MOHAMMAD = kid(5, "Mohammad Ali", "6");
const MOHAMMED = kid(6, "Mohammed Khan", "7");
const VINAY = kid(7, "Vinay Kumar", "8");
const RAJAT = kid(8, "Rajat Verma", "9");
const ROHIT = kid(9, "Rohit Sen", "10");
const SUMIT = kid(10, "Sumit Rao", "11");
const RIYA = kid(11, "Riya Kaur", "12");
const RIA = kid(12, "Ria Das", "13");
const POOJA_MEHTA = kid(14, "Pooja Mehta", "14");
const RIYA_MEHTA = kid(15, "Riya Mehta", "15");
const ANKITA = kid(16, "Ankita Sharma", "16");

const context = (place: string | null = null): StaffToolContext => ({
  db: {} as ServerSupabase,
  userId: "user-sharma",
  schoolId: "school-dev",
  slug: "dev-school",
  today: TODAY,
  who: { admin: false, codes: [] },
  place,
  sections: async () => [SEC_4A, SEC_4B],
});

const tool = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;

/** A teacher who takes 4-A's register, and 4-B's too unless `takes` says otherwise, with these children in each. */
function registerReads(rosters: Record<string, RosterChild[]>, over: { takes?: string[]; coversToday?: string[] } = {}): RegisterReads {
  return {
    access: vi.fn(async () => ({ reads: new Set([SEC_4A.id, SEC_4B.id]), takes: new Set(over.takes ?? [SEC_4A.id, SEC_4B.id]), coversToday: new Set(over.coversToday ?? []) })),
    roster: vi.fn(async (_ctx, sectionId: string) => rosters[sectionId] ?? []),
    marks: vi.fn(async () => []),
    schoolDay: vi.fn(async () => ({ placed: [], marks: [] })),
    toldOnLeave: vi.fn(async () => []),
  };
}

const spoken = (heard: string): ToolTurn => ({ heard, typed: null });
const typed = (words: string): ToolTurn => ({ heard: words, typed: words });

function markAbsent(reads: RegisterReads, child: string, turn: ToolTurn, place: string | null = null) {
  return tool(registerTools(context(place), reads), "mark_register").run({ section: "4-A", day: TODAY, children: [{ child, status: "absent" }] }, undefined, turn);
}

describe("a child's name on the Rahat bar's attendance card, under the marks sheet's rule (#1550)", () => {
  it("takes Shweta Mehta of 4-A when the teacher says \"Sweta\" and no child they could mean is called that, and the card shows her name as the school writes it, in 4-A", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [KABIR] });
    const done = await markAbsent(reads, "Sweta", spoken("Mark Sweta absent today"));
    expect(done.card?.proposal).toMatchObject({ section: "4-A", marks: [{ studentId: SHWETA.id, name: "Shweta Mehta", status: "absent" }] });
    expect(registerChange.lines(done.card!.proposal as RegisterMarks)).toEqual(["4-A's register for Wednesday, 4 November 2026", "Absent: Shweta Mehta"]);
  });

  it("asks which child when the teacher says \"Sweta\" and Sweta Rao is in 4-B, whose register they also take, unless they named 4-A or are on its page", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const asked = await markAbsent(reads, "Sweta", spoken("Mark Sweta absent today"));
    expect(asked.card).toBeUndefined();
    expect(asked.output).toMatchObject({ unclear: [{ asked: "Sweta", children: ["Shweta Mehta (roll 1) in 4-A", "Sweta Rao (roll 4) in 4-B"] }] });

    const named = await markAbsent(reads, "Sweta", spoken("Mark Sweta absent in 4A today"));
    expect(named.card?.proposal).toMatchObject({ marks: [{ name: "Shweta Mehta" }] });
    const onItsPage = await markAbsent(reads, "Sweta", spoken("Mark Sweta absent today"), `/dev-school/sections/${SEC_4A.id}/attendance`);
    expect(onItsPage.card?.proposal).toMatchObject({ marks: [{ name: "Shweta Mehta" }] });
    // Your Class names its Section after "?", as the bar sends it (lib/agent/page-address.ts; the review of #1636).
    const onYourClass = await markAbsent(reads, "Sweta", spoken("Mark Sweta absent today"), `/dev-school/your-class?section=${SEC_4A.id}`);
    expect(onYourClass.card?.proposal).toMatchObject({ marks: [{ name: "Shweta Mehta" }] });
  });

  it("asks which child when Sweta Rao is in 4-B, whose register the teacher takes today in a colleague's place", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO] }, { takes: [SEC_4A.id], coversToday: [SEC_4B.id] });
    const asked = await markAbsent(reads, "Sweta", spoken("Mark Sweta absent today"));
    expect(asked.card).toBeUndefined();
    expect(asked.output).toMatchObject({ unclear: [{ asked: "Sweta", children: ["Shweta Mehta (roll 1) in 4-A", "Sweta Rao (roll 4) in 4-B"] }] });
  });

  it("asks which child when the teacher says \"Mohammad\" with a Mohammad and a Mohammed in 4-A, and takes Mohammad Ali when they typed it", async () => {
    const reads = registerReads({ [SEC_4A.id]: [MOHAMMAD, MOHAMMED], [SEC_4B.id]: [KABIR] });
    const said = await markAbsent(reads, "Mohammad", spoken("Mark Mohammad absent in 4-A today"));
    expect(said.card).toBeUndefined();
    expect(said.output).toMatchObject({ unclear: [{ asked: "Mohammad", children: ["Mohammad Ali (roll 6)", "Mohammed Khan (roll 7)"] }] });
    const typedIn = await markAbsent(reads, "Mohammad", typed("Mark Mohammad absent in 4-A today"));
    expect(typedIn.card?.proposal).toMatchObject({ marks: [{ studentId: MOHAMMAD.id, name: "Mohammad Ali" }] });
  });

  it("asks which child when the teacher says \"Mohammad\" for Mohammad Ali of 4-A and a Mohammed is in 4-B, unless they typed it", async () => {
    const reads = registerReads({ [SEC_4A.id]: [MOHAMMAD, ZUBIN], [SEC_4B.id]: [MOHAMMED] });
    const said = await markAbsent(reads, "Mohammad", spoken("Mark Mohammad absent today"));
    expect(said.card).toBeUndefined();
    expect(said.output).toMatchObject({ unclear: [{ asked: "Mohammad", children: ["Mohammad Ali (roll 6) in 4-A", "Mohammed Khan (roll 7) in 4-B"] }] });
    const typedIn = await markAbsent(reads, "Mohammad", typed("Mark Mohammad absent today"));
    expect(typedIn.card?.proposal).toMatchObject({ marks: [{ name: "Mohammad Ali" }] });
  });

  it("asks whether the teacher means Vinay Kumar when they say \"Vijay\", another name, though only Vinay is a slip from it, also when they named 4-A", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    const asked = await markAbsent(reads, "Vijay", spoken("Mark Vijay absent in 4-A today"));
    expect(asked.card).toBeUndefined();
    expect(asked.output).toMatchObject({ unclear: [{ asked: "Vijay", children: ["Vinay Kumar (roll 8)"] }] });
  });

  it("puts no child on the card when the teacher says \"Rahat, mark Aarav absent\" and the model passes Rajat Verma or Rohit Sen: Rahat is the bar's name, not a slip of theirs", async () => {
    for (const child of [RAJAT, ROHIT]) {
      const reads = registerReads({ [SEC_4A.id]: [child, ZUBIN], [SEC_4B.id]: [KABIR] });
      const done = await markAbsent(reads, child.name, spoken("Rahat, mark Aarav absent in 4-A today"));
      expect(done.card).toBeUndefined();
      expect(done.output).toMatchObject({ notNamedByThem: [child.name] });
    }
  });

  it("puts no child on the card when the teacher says \"submit\" and the model passes Sumit Rao: a word one letter from a name is not that name", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SUMIT, ZUBIN], [SEC_4B.id]: [KABIR] });
    const done = await markAbsent(reads, SUMIT.name, spoken("Mark everyone in 4-A present and submit"));
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: ["Sumit Rao"] });
  });

  it("asks the teacher to name the child when they say \"Mohammad\" with Mohammed Khan in 4-A too and the model passes Mohammad Ali's whole name, and takes Mohammad Ali when they typed it", async () => {
    const reads = registerReads({ [SEC_4A.id]: [MOHAMMAD, MOHAMMED], [SEC_4B.id]: [KABIR] });
    const said = await markAbsent(reads, MOHAMMAD.name, spoken("Mark Mohammad absent in 4-A today"));
    expect(said.card).toBeUndefined();
    expect(said.output).toMatchObject({ notNamedByThem: ["Mohammad Ali"] });
    const typedIn = await markAbsent(reads, MOHAMMAD.name, typed("Mark Mohammad absent in 4-A today"));
    expect(typedIn.card?.proposal).toMatchObject({ marks: [{ studentId: MOHAMMAD.id, name: "Mohammad Ali" }] });
  });

  it("asks the teacher to name the child when they said \"Mohammad\" and then typed another answer (\"yes\"), with Mohammed Khan in 4-A too: the name was still spoken", async () => {
    // Found by the builder's own read of part 2 of #1550: a typed "yes" after a spoken name made the spoken name count as typed.
    const reads = registerReads({ [SEC_4A.id]: [MOHAMMAD, MOHAMMED], [SEC_4B.id]: [KABIR] });
    const later: ToolTurn = { heard: "Mark Mohammad absent in 4-A today\nyes", typed: "yes" };
    const said = await markAbsent(reads, MOHAMMAD.name, later);
    expect(said.card).toBeUndefined();
    expect(said.output).toMatchObject({ notNamedByThem: ["Mohammad Ali"] });
    const short = await markAbsent(reads, "Mohammad", later);
    expect(short.card).toBeUndefined();
    expect(short.output).toMatchObject({ unclear: [{ asked: "Mohammad", children: ["Mohammad Ali (roll 6)", "Mohammed Khan (roll 7)"] }] });
  });

  it("asks which child the teacher means by \"roll 4\" when they take 4-A's and 4-B's registers and named neither, and takes 4-A's roll 4 when they named 4-A", async () => {
    // Every Section has a roll 4, so "every child the person could mean" (the coordinator, 22 December 2026) holds for a
    // roll number as for a name; naming the Section or asking from its page settles it.
    const reads = registerReads({ [SEC_4A.id]: [SWETA_RAO, ZUBIN], [SEC_4B.id]: [kid(13, "Tara Sen", "4")] });
    const asked = await markAbsent(reads, "roll 4", spoken("Mark roll 4 absent today"));
    expect(asked.card).toBeUndefined();
    expect(asked.output).toMatchObject({ unclear: [{ asked: "roll 4", children: ["Sweta Rao (roll 4) in 4-A", "Tara Sen (roll 4) in 4-B"] }] });
    const named = await markAbsent(reads, "roll 4", spoken("Mark roll 4 absent in 4-A today"));
    expect(named.card?.proposal).toMatchObject({ marks: [{ studentId: SWETA_RAO.id, name: "Sweta Rao" }] });
  });

  it("reads Riya Kaur's attendance when the person typed \"Riya\" with a Ria Das in 4-A too, and asks which child when they said it", async () => {
    const reads = registerReads({ [SEC_4A.id]: [RIYA, RIA], [SEC_4B.id]: [KABIR] });
    const attendance = registerTools(context(), reads).find((t) => t.name === "section_attendance")!;
    const typedIn = await attendance.run({ section: "4-A", from: TODAY, to: TODAY, child: "Riya" }, undefined, typed("How was Riya's attendance in 4-A today?"));
    expect(typedIn.output).not.toHaveProperty("askWhich");
    expect(JSON.stringify(typedIn.output)).toContain("Riya Kaur");
    const said = await attendance.run({ section: "4-A", from: TODAY, to: TODAY, child: "Riya" }, undefined, spoken("How was Riya's attendance in 4-A today?"));
    expect(said.output).toEqual({ askWhich: 'More than one child in 4-A matches "Riya".', children: ["Riya Kaur (roll 12)", "Ria Das (roll 13)"] });
  });

  it("takes Pooja Mehta when the teacher typed \"Mark Puja Mehta absent in 4-A today\" and Riya Mehta is in 4-A too, as when they said it", async () => {
    // Found in the review of #1636: only "Mehta" was typed as the school writes it, and Riya has it too, so the typed
    // name was refused as never named.
    const reads = registerReads({ [SEC_4A.id]: [POOJA_MEHTA, RIYA_MEHTA], [SEC_4B.id]: [KABIR] });
    const typedIn = await markAbsent(reads, "Puja Mehta", typed("Mark Puja Mehta absent in 4-A today"));
    expect(typedIn.card?.proposal).toMatchObject({ marks: [{ studentId: POOJA_MEHTA.id, name: "Pooja Mehta" }] });
    const said = await markAbsent(reads, "Puja Mehta", spoken("Mark Puja Mehta absent in 4-A today"));
    expect(said.card?.proposal).toMatchObject({ marks: [{ studentId: POOJA_MEHTA.id, name: "Pooja Mehta" }] });
  });

  it("asks whether the teacher means Ankita Sharma when they say \"Ankit\", another name, and no Ankit is in 4-A, on the card and for her attendance", async () => {
    // Found in the review of #1636: how a name begins was tried before the check that the word is itself another name.
    const reads = registerReads({ [SEC_4A.id]: [ANKITA, ZUBIN], [SEC_4B.id]: [KABIR] });
    const asked = await markAbsent(reads, "Ankit", spoken("Mark Ankit absent in 4-A today"));
    expect(asked.card).toBeUndefined();
    expect(asked.output).toMatchObject({ unclear: [{ asked: "Ankit", children: ["Ankita Sharma (roll 16)"] }] });
    const read = await tool(registerTools(context(), reads), "section_attendance").run({ section: "4-A", from: TODAY, to: TODAY, child: "Ankit" }, undefined, spoken("Was Ankit in 4-A today?"));
    expect(read.output).toEqual({ askWhich: 'No child in 4-A is called "Ankit"; this child\'s name is close to it but another name.', children: ["Ankita Sharma (roll 16)"] });
  });

  it("asks whether the person means Vinay Kumar when they ask for Vijay's attendance in 4-A, and does not say more than one child matches", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    const read = await tool(registerTools(context(), reads), "section_attendance").run({ section: "4-A", from: TODAY, to: TODAY, child: "Vijay" }, undefined);
    expect(read.line).toBe("Name not clear");
    expect(read.output).toEqual({ askWhich: 'No child in 4-A is called "Vijay"; this child\'s name is close to it but another name.', children: ["Vinay Kumar (roll 8)"] });
  });
});

// The marks tool: a teacher who keeps Mathematics in 4-A and Science in 4-B.
const group = (gid: string, label: string, subject: string, section: { id: string; label: string }): MarkGroup => ({
  id: gid,
  sessionId: "s",
  subjectId: subject,
  subject,
  label,
  classLevelIds: [],
  sections: [section],
  place: 0,
});
const MATHS_4A = group("g-maths-4a", "Mathematics, 4-A", "Mathematics", SEC_4A);
const SCIENCE_4B = group("g-sci-4b", "Science, 4-B", "Science", SEC_4B);
const TEST = id(100);

const testRow = (): TestRow => ({
  id: TEST,
  name: "Unit Test 2",
  conductedOn: "2026-11-02",
  maxMarks: 25,
  marksDueOn: null,
  termId: null,
  component: null,
  publishedAt: null,
  sharedAt: null,
  counts: { marked: 0, absent: 0, missing: 2, total: 2 },
});

const sheet = (children: RosterChild[]): TestPage => ({
  group: MATHS_4A,
  test: testRow(),
  mine: true,
  rows: children.map((c) => ({ studentId: c.id, name: c.name, rollNo: c.rollNo, mark: { kind: "none" }, note: null, blank: false })),
  leftOut: [],
  steps: [],
  average: { entered: 0, value: null },
  terms: [],
  parts: [],
});

function marksReads(maths: RosterChild[], science: RosterChild[]): MarksReads & { children: ReturnType<typeof vi.fn> } {
  const kids: Record<string, RosterChild[]> = { [MATHS_4A.id]: maths, [SCIENCE_4B.id]: science };
  return {
    groups: vi.fn(async () => [MATHS_4A, SCIENCE_4B]),
    tests: vi.fn(async () => [testRow()]),
    page: vi.fn(async () => sheet(maths)),
    children: vi.fn(async (_ctx, groupIds: readonly string[]) => groupIds.flatMap((g) => (kids[g] ?? []).map((c) => ({ groupId: g, studentId: c.id, name: c.name, rollNo: c.rollNo })))),
  };
}

function saveMark(reads: MarksReads, child: string, turn: ToolTurn, place: string | null = null) {
  return tool(marksTools(context(place), reads), "save_marks").run({ testId: TEST, marks: [{ child, mark: "18" }] }, undefined, turn);
}

describe("a child's name on the Rahat bar's marks card, under the marks sheet's rule (#1550)", () => {
  it("takes Shweta Mehta when the teacher says \"Sweta\" and no child of their groups is called that, and the card shows her name as the school writes it, in Mathematics, 4-A", async () => {
    const reads = marksReads([SHWETA, ZUBIN], [KABIR]);
    const done = await saveMark(reads, "Sweta", spoken("Unit Test 2 marks: Sweta 18"));
    expect(done.card?.proposal).toMatchObject({ group: "Mathematics, 4-A", marks: [{ studentId: SHWETA.id, name: "Shweta Mehta", mark: "18" }] });
    expect(marksChange.lines(done.card!.proposal as SheetMarks)).toEqual(["Unit Test 2, Mathematics, 4-A, out of 25", "Shweta Mehta: 18"]);
    expect(reads.children).toHaveBeenCalledWith(expect.anything(), [SCIENCE_4B.id], "2026-11-02");
  });

  it("asks which child when the teacher says \"Sweta\" and Sweta Rao is in their Science group in 4-B, unless they named 4-A or are on the test's page", async () => {
    const reads = marksReads([SHWETA, ZUBIN], [SWETA_RAO, KABIR]);
    const asked = await saveMark(reads, "Sweta", spoken("Unit Test 2 marks: Sweta 18"));
    expect(asked.card).toBeUndefined();
    expect(asked.output).toMatchObject({ namesNotClear: [{ asked: "Sweta", children: ["Shweta Mehta (roll 1) in Mathematics, 4-A", "Sweta Rao (roll 4) in Science, 4-B"] }] });

    const named = await saveMark(reads, "Sweta", spoken("Unit Test 2 marks for 4-A: Sweta 18"));
    expect(named.card?.proposal).toMatchObject({ marks: [{ name: "Shweta Mehta" }] });
    const onItsPage = await saveMark(reads, "Sweta", spoken("Sweta 18"), `/dev-school/marks/tests/${TEST}`);
    expect(onItsPage.card?.proposal).toMatchObject({ marks: [{ name: "Shweta Mehta" }] });
  });

  it("asks which child when the teacher says \"Mohammad\" with a Mohammad and a Mohammed on the sheet, and takes Mohammad Ali when they typed it", async () => {
    const reads = marksReads([MOHAMMAD, MOHAMMED], [KABIR]);
    const said = await saveMark(reads, "Mohammad", spoken("Unit Test 2 for 4-A: Mohammad 18"));
    expect(said.card).toBeUndefined();
    expect(said.output).toMatchObject({ namesNotClear: [{ asked: "Mohammad", children: ["Mohammad Ali (roll 6)", "Mohammed Khan (roll 7)"] }] });
    const typedIn = await saveMark(reads, "Mohammad", typed("Unit Test 2 for 4-A: Mohammad 18"));
    expect(typedIn.card?.proposal).toMatchObject({ marks: [{ studentId: MOHAMMAD.id, name: "Mohammad Ali" }] });
  });

  it("asks the teacher to name the child when they say \"Mohammad\" with Mohammed Khan on the sheet too and the model passes Mohammad Ali's whole name, and takes Mohammad Ali when they typed it", async () => {
    const reads = marksReads([MOHAMMAD, MOHAMMED], [KABIR]);
    const said = await saveMark(reads, MOHAMMAD.name, spoken("Unit Test 2 for 4-A: Mohammad 18"));
    expect(said.card).toBeUndefined();
    expect(said.line).toBe("Not named by the person");
    expect(said.output).toMatchObject({ notNamedByThem: ["Mohammad Ali"] });
    const typedIn = await saveMark(reads, MOHAMMAD.name, typed("Unit Test 2 for 4-A: Mohammad 18"));
    expect(typedIn.card?.proposal).toMatchObject({ marks: [{ studentId: MOHAMMAD.id, name: "Mohammad Ali" }] });
  });

  it("puts no mark on the card for a child the teacher never named, when the model passes Zubin Rao from the sheet", async () => {
    const reads = marksReads([SHWETA, ZUBIN], [KABIR]);
    const done = await saveMark(reads, ZUBIN.name, spoken("Unit Test 2 for 4-A: Shweta 18"));
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: ["Zubin Rao"] });
  });
});

// A chat of several messages (the review of #1636): a name is judged by the message it came in, typed or spoken; a
// Section settles which child only when named in that message or in the person's answers after it; and the person's
// answer to Rahat's own question ("yes", "roll 4") picks out the child Rahat offered.
const chat = (messages: { words: string; typed: boolean }[], rahatAsked: string | null = null): ToolTurn => ({
  heard: messages.map((m) => m.words).join("\n"),
  typed: messages.at(-1)!.typed ? messages.at(-1)!.words : null,
  said: messages,
  rahatAsked,
});
const say = (words: string) => ({ words, typed: false });
const type = (words: string) => ({ words, typed: true });
const NEHA = kid(17, "Neha Joshi", "4");

function markIn(reads: RegisterReads, section: string, child: string, turn: ToolTurn) {
  return tool(registerTools(context(), reads), "mark_register").run({ section, day: TODAY, children: [{ child, status: "absent" }] }, undefined, turn);
}

describe("a child's name across the messages of one chat, on the attendance and marks cards (the review of #1636)", () => {
  it("asks which child when the teacher asked about 4-A earlier and now says \"Mark Sweta absent today\", with Sweta Rao in 4-B, and takes Shweta Mehta when they answer Rahat's question with \"4-A\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const earlier = await markAbsent(reads, "Sweta", chat([say("Who was absent in 4-A yesterday?"), say("Mark Sweta absent today")]));
    expect(earlier.card).toBeUndefined();
    expect(earlier.output).toMatchObject({ unclear: [{ asked: "Sweta", children: ["Shweta Mehta (roll 1) in 4-A", "Sweta Rao (roll 4) in 4-B"] }] });
    const answered = await markAbsent(reads, "Sweta", chat([say("Mark Sweta absent today"), say("4-A")], "Which Sweta: Shweta Mehta of 4-A or Sweta Rao of 4-B?"));
    expect(answered.card?.proposal).toMatchObject({ marks: [{ studentId: SHWETA.id }] });
  });

  it("asks which child on the marks card when the teacher asked about 4-A earlier and now says \"Unit Test 2 marks: Sweta 18\", with Sweta Rao in their Science group in 4-B", async () => {
    const reads = marksReads([SHWETA, ZUBIN], [SWETA_RAO, KABIR]);
    const earlier = await saveMark(reads, "Sweta", chat([say("How did 4-A do in Unit Test 1?"), say("Unit Test 2 marks: Sweta 18")]));
    expect(earlier.card).toBeUndefined();
    expect(earlier.output).toMatchObject({ namesNotClear: [{ asked: "Sweta" }] });
  });

  it("takes Mohammad Ali when the teacher typed \"Mark Mohammad absent\" and then typed \"4-A\" to Rahat's question, with Mohammed Khan in 4-A too", async () => {
    const reads = registerReads({ [SEC_4A.id]: [MOHAMMAD, MOHAMMED], [SEC_4B.id]: [KABIR] });
    for (const child of ["Mohammad", MOHAMMAD.name]) {
      const done = await markAbsent(reads, child, chat([type("Mark Mohammad absent today"), type("4-A")], "Which Section is Mohammad in?"));
      expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: MOHAMMAD.id }] });
    }
  });

  it("takes Mohammad Ali on the marks card when the teacher typed \"Unit Test 2: Mohammad 18\" and then typed \"4-A\", with Mohammed Khan on the sheet too", async () => {
    const reads = marksReads([MOHAMMAD, MOHAMMED], [KABIR]);
    const done = await saveMark(reads, "Mohammad", chat([type("Unit Test 2: Mohammad 18"), type("4-A")], "Which Section's Unit Test 2?"));
    expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: MOHAMMAD.id }] });
  });

  it("takes Vinay Kumar when the teacher said \"Vijay\", Rahat asked \"Did you mean Vinay Kumar?\" and the teacher said \"yes\", on both cards, and not when Rahat offered nobody", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    for (const child of ["Vijay", VINAY.name]) {
      const done = await markAbsent(reads, child, chat([say("Mark Vijay absent in 4-A today"), say("yes")], "Did you mean Vinay Kumar (roll 8)?"));
      expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: VINAY.id }] });
    }
    const offeredNobody = await markAbsent(reads, VINAY.name, chat([say("Mark Vijay absent in 4-A today"), say("yes")], "Shall I mark the others present?"));
    expect(offeredNobody.card).toBeUndefined();
    const marks = await saveMark(marksReads([VINAY, ZUBIN], [KABIR]), VINAY.name, chat([say("Unit Test 2: Vijay 18"), say("haan")], "Did you mean Vinay Kumar (roll 8)?"));
    expect(marks.card?.proposal).toMatchObject({ marks: [{ studentId: VINAY.id }] });
  });

  it("takes Sweta Rao of 4-B when Rahat offered Shweta Mehta (roll 1) and Sweta Rao (roll 4) and the teacher said \"roll 4\", though Neha Joshi of 4-A is roll 4 too", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, NEHA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const turn = chat([say("Mark Sweta absent today"), say("roll 4")], "Which Sweta: Shweta Mehta (roll 1) of 4-A or Sweta Rao (roll 4) of 4-B?");
    const done = await markIn(reads, "4-B", "roll 4", turn);
    expect(done.card?.proposal).toMatchObject({ section: "4-B", marks: [{ studentId: SWETA_RAO.id }] });
    const notOffered = await markIn(reads, "4-B", "roll 4", chat([say("Mark roll 4 absent today")]));
    expect(notOffered.card).toBeUndefined();
  });
});

describe("a whole sheet said in Hindi on the Rahat bar's marks card (the review of #1636)", () => {
  const AARAV = kid(18, "Aarav Mehta", "18");
  const DIYA = kid(19, "Diya Nair", "19");
  const saveAll = (reads: MarksReads, marks: { child: string; mark: string }[], turn: ToolTurn) =>
    tool(marksTools(context(), reads), "save_marks").run({ testId: TEST, marks }, undefined, turn);

  // Names said in Devanagari reach the card in the school's own spelling, as the model passes them.
  it("gives a card for all three children of the sheet when the teacher says \"आरव 18, दीया 22, कबीर 20\", as for two of them", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    const three = [
      { child: AARAV.name, mark: "18" },
      { child: DIYA.name, mark: "22" },
      { child: KABIR.name, mark: "20" },
    ];
    const all = await saveAll(reads, three, spoken("आरव 18, दीया 22, कबीर 20"));
    expect(all.card?.proposal).toMatchObject({ marks: [{ studentId: AARAV.id }, { studentId: DIYA.id }, { studentId: KABIR.id }] });
    const two = await saveAll(reads, three.slice(0, 2), spoken("आरव 18, दीया 22"));
    expect(two.card?.proposal).toMatchObject({ marks: [{ studentId: AARAV.id }, { studentId: DIYA.id }] });
  });

  it("gives no card for the whole sheet when the teacher said two names in Hindi and the model passes all three children", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    const done = await saveAll(reads, [{ child: AARAV.name, mark: "18" }, { child: DIYA.name, mark: "22" }, { child: KABIR.name, mark: "20" }], spoken("आरव 18, दीया 22"));
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: expect.arrayContaining([KABIR.name]) });
  });
});

// Rules of the two cards that the review of #1636 broke one at a time without a test failing: each has its own case.
describe("the rules for a child's name that each need their own case on the Rahat bar's cards (the review of #1636)", () => {
  const AARAV_MEHTA = kid(20, "Aarav Mehta", "20");
  const AARAV_SHAH = kid(21, "Aarav Shah", "21");
  const SWATI = kid(22, "Swati Rao", "22");
  const PUJA_MEHTA = kid(23, "Puja Mehta", "23");
  const PUJA_SHAH = kid(24, "Puja Shah", "24");

  it("never puts Sweta Rao of 4-B on 4-A's attendance card, nor on Mathematics, 4-A's marks card, when the model passes her name for them", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO] });
    const register = await markAbsent(reads, "Sweta Rao", spoken("Mark Sweta Rao absent today"));
    expect(register.card).toBeUndefined();
    expect(register.output).toMatchObject({ unclear: [{ asked: "Sweta Rao", children: ["Sweta Rao (roll 4) in 4-B"] }] });
    const marks = await saveMark(marksReads([SHWETA, ZUBIN], [SWETA_RAO]), "Sweta Rao", spoken("Unit Test 2 marks: Sweta Rao 18"));
    expect(marks.card).toBeUndefined();
    expect(marks.output).toMatchObject({ namesNotClear: [{ asked: "Sweta Rao", children: ["Sweta Rao (roll 4) in Science, 4-B"] }] });
  });

  it("asks the teacher to name the child when they say \"Aarav\" and the model passes Aarav Mehta of 4-A, while Aarav Shah is in 4-B, on both cards", async () => {
    const register = await markAbsent(registerReads({ [SEC_4A.id]: [AARAV_MEHTA, ZUBIN], [SEC_4B.id]: [AARAV_SHAH] }), AARAV_MEHTA.name, spoken("Mark Aarav absent today"));
    expect(register.card).toBeUndefined();
    expect(register.output).toMatchObject({ notNamedByThem: [AARAV_MEHTA.name] });
    const marks = await saveMark(marksReads([AARAV_MEHTA, ZUBIN], [AARAV_SHAH]), AARAV_MEHTA.name, spoken("Unit Test 2 marks: Aarav 18"));
    expect(marks.card).toBeUndefined();
    expect(marks.output).toMatchObject({ notNamedByThem: [AARAV_MEHTA.name] });
  });

  it("takes Shweta Mehta for yesterday's attendance when the teacher says \"Sweta\": 4-B, where Sweta Rao is, was theirs to mark for today alone", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO] }, { takes: [SEC_4A.id], coversToday: [SEC_4B.id] });
    const yesterday = await tool(registerTools(context(), reads), "mark_register").run(
      { section: "4-A", day: "2026-11-03", children: [{ child: "Sweta", status: "absent" }] },
      undefined,
      spoken("Mark Sweta absent yesterday"),
    );
    expect(yesterday.card?.proposal).toMatchObject({ day: "2026-11-03", marks: [{ studentId: SHWETA.id }] });
  });

  it("asks the teacher to name the child when they say \"Sweta\" in 4-A and the model passes Shweta Mehta, while Swati Rao is in 4-A too: the slip could be either name", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, SWATI], [SEC_4B.id]: [KABIR] });
    const done = await markAbsent(reads, SHWETA.name, spoken("Mark Sweta absent in 4-A today"));
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: [SHWETA.name] });
  });

  it("gives no card for Riya Kaur when the teacher typed \"Mark Riya Das absent in 4-A today\", with Reeya Das in 4-A too: Das was typed, Kaur was not", async () => {
    const REEYA = kid(25, "Reeya Das", "25");
    const reads = registerReads({ [SEC_4A.id]: [RIYA, REEYA], [SEC_4B.id]: [KABIR] });
    const done = await markAbsent(reads, RIYA.name, typed("Mark Riya Das absent in 4-A today"));
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: [RIYA.name] });
  });

  it("does not count \"Puja\" typed as naming Puja Mehta when Puja Shah is in the Section too", () => {
    expect(saidBy("Mark Puja absent", "Puja", PUJA_MEHTA, [PUJA_MEHTA, PUJA_SHAH], "Mark Puja absent")).toBe(false);
    expect(saidBy("Mark Puja absent", "Puja", PUJA_MEHTA, [PUJA_MEHTA, ZUBIN], "Mark Puja absent")).toBe(true);
  });

  it("takes Shweta Mehta on the marks card when the teacher says \"Sweta\" on Mathematics, 4-A's group page or on Your Class for 4-A, though Sweta Rao is in their Science group", async () => {
    const reads = marksReads([SHWETA, ZUBIN], [SWETA_RAO]);
    for (const place of [`/dev-school/marks/groups/${MATHS_4A.id}`, `/dev-school/your-class?section=${SEC_4A.id}`]) {
      const done = await saveMark(reads, "Sweta", spoken("Unit Test 2 marks: Sweta 18"), place);
      expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: SHWETA.id }] });
    }
  });

  it("takes Shweta Mehta on the marks card when she is in two of the teacher's groups, Mathematics, 4-A and Science, 4-B, and no other child is called Sweta", async () => {
    const done = await saveMark(marksReads([SHWETA, ZUBIN], [SHWETA, KABIR]), "Sweta", spoken("Unit Test 2 marks: Sweta 18"));
    expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: SHWETA.id }] });
  });
});

// The second reading of #1636: what the person answers to Rahat's own question, a Section said before the name, a sheet
// said in Hindi, and a short name that only begins a child's name. Each case is a sentence the review tried.
describe("the teacher's answers to Rahat, a Section said first and a sheet said in Hindi, on the Rahat bar's cards (the second reading of #1636)", () => {
  const VINAY_RAO = kid(26, "Vinay Rao", "3");
  const AARAV = kid(27, "Aarav Mehta", "27");
  const DIYA = kid(28, "Diya Nair", "28");
  const HARSHVARDHAN = kid(29, "Harshvardhan Singh", "29");
  const KAMALJEET = kid(30, "Kamaljeet Kaur", "30");
  const VIJAYALAKSHMI = kid(31, "Vijayalakshmi Iyer", "31");
  const many = (reads: RegisterReads, children: { child: string; status: "present" | "absent" }[], turn: ToolTurn) =>
    tool(registerTools(context(), reads), "mark_register").run({ section: "4-A", day: TODAY, children }, undefined, turn);
  const saveAll = (reads: MarksReads, marks: { child: string; mark: string }[], turn: ToolTurn) =>
    tool(marksTools(context(), reads), "save_marks").run({ testId: TEST, marks }, undefined, turn);

  it("puts no child on the attendance card by a roll number the teacher never said, when Rahat's own question listed the children with their rolls", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN, KABIR], [SEC_4B.id]: [SWETA_RAO] });
    const all = await many(
      reads,
      ["roll 1", "roll 2", "roll 5"].map((child) => ({ child, status: "present" as const })),
      chat([say("Who is in 4-A?"), say("Mark everyone in 4-A present today")], "Are Shweta Mehta (roll 1), Zubin Rao (roll 2) and Kabir Shah (roll 5) all here?"),
    );
    expect(all.card).toBeUndefined();
    expect(all.output).toMatchObject({ notNamedByThem: [SHWETA.name, ZUBIN.name, KABIR.name] });
    const yes = await markAbsent(reads, "roll 2", chat([say("Mark Shweta absent in 4-A today"), say("yes")], "Shweta Mehta (roll 1) or Zubin Rao (roll 2)?"));
    expect(yes.card).toBeUndefined();
  });

  it("puts no mark on the marks card by a roll number the teacher never said, when they answer \"Same as last time\" to Rahat's question that listed the children", async () => {
    const done = await saveAll(
      marksReads([SHWETA, ZUBIN, KABIR], [SWETA_RAO]),
      [{ child: "roll 1", mark: "18" }, { child: "roll 2", mark: "20" }],
      chat([say("Same as last time")], "What are the Unit Test 2 marks of Shweta Mehta (roll 1), Zubin Rao (roll 2) and Kabir Shah (roll 5)?"),
    );
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: [SHWETA.name, ZUBIN.name] });
  });

  it("does not take the 4 of \"4-A\" as roll 4 when the teacher answers \"4-A\" to Rahat's question about two Swetas, in either Section", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, NEHA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const turn = chat([say("Mark Sweta absent today"), say("4-A")], "Which Sweta: Shweta Mehta (roll 1) of 4-A or Sweta Rao (roll 4) of 4-B?");
    for (const section of ["4-A", "4-B"]) {
      const done = await markIn(reads, section, "roll 4", turn);
      expect(done.card).toBeUndefined();
    }
  });

  it("puts no child on either card when the teacher says \"yes\" to a question of Rahat's that only mentioned the child in a sentence before it", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    const register = await markAbsent(reads, VINAY.name, chat([say("Take 4-A's attendance today"), say("yes")], "Vinay Kumar (roll 8) was absent yesterday. Shall I mark today's attendance for 4-A?"));
    expect(register.card).toBeUndefined();
    expect(register.output).toMatchObject({ notNamedByThem: [VINAY.name] });
    const marks = await saveMark(
      marksReads([SHWETA, ZUBIN], [KABIR]),
      SHWETA.name,
      chat([say("Which marks are missing in Unit Test 2?"), say("yes")], "Shweta Mehta (roll 1) has no mark yet. Do you want to enter marks for Unit Test 2?"),
    );
    expect(marks.card).toBeUndefined();
    expect(marks.output).toMatchObject({ notNamedByThem: [SHWETA.name] });
  });

  it("takes Sweta Rao of 4-B when Rahat asked \"Which Sweta do you mean?\" with the two children listed under it and the teacher said \"roll 4\", and no child when the list came before a question about something else", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, NEHA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const listed = chat([say("Mark Sweta absent today"), say("roll 4")], "Which Sweta do you mean?\n\n- Shweta Mehta (roll 1) in 4-A\n- Sweta Rao (roll 4) in 4-B");
    const done = await markIn(reads, "4-B", "roll 4", listed);
    expect(done.card?.proposal).toMatchObject({ section: "4-B", marks: [{ studentId: SWETA_RAO.id }] });
    const before = await markAbsent(
      registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] }),
      VINAY.name,
      chat([say("Take 4-A's attendance today"), say("yes")], "Absent yesterday:\n- Vinay Kumar (roll 8)\n\nShall I mark today's attendance for 4-A?"),
    );
    expect(before.card).toBeUndefined();
  });

  it("takes Vinay Kumar when the teacher answers \"Did you mean Vinay Kumar?\" with \"yes, Vinay\", \"Yes, that's right\" or \"Yes ma'am\", though Vinay Rao is in 4-B", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] });
    for (const answer of ["yes, Vinay", "Yes, that's right", "Yes ma'am", "Yes ma’am"]) {
      const done = await markAbsent(reads, VINAY.name, chat([say("Mark Vijay absent in 4-A today"), say(answer)], "Did you mean Vinay Kumar (roll 8)?"));
      expect(done.card?.proposal, answer).toMatchObject({ marks: [{ studentId: VINAY.id }] });
    }
  });

  it("puts no child on the card when the teacher answers \"Did you mean Vinay Kumar?\" with \"Yes, but Zubin\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    const done = await markAbsent(reads, VINAY.name, chat([say("Mark Vijay absent in 4-A today"), say("Yes, but Zubin")], "Did you mean Vinay Kumar (roll 8)?"));
    expect(done.card).toBeUndefined();
  });

  it("puts no child on the card when the teacher says \"yes\" to Rahat asking about two children, Shweta Mehta in 4-A or Sweta Rao in 4-B", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const done = await markAbsent(reads, SHWETA.name, chat([say("Mark Sweta absent today"), say("yes")], "Did you mean Shweta Mehta in 4-A or Sweta Rao in 4-B?"));
    expect(done.card).toBeUndefined();
  });

  it("puts no child on either card when the teacher says \"yes\" to \"Did you mean Vinay Kumar?\" and the model passes Aarav, a name that is not his", async () => {
    const register = await markAbsent(registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] }), "Aarav", chat([say("Mark Vijay absent in 4-A today"), say("yes")], "Did you mean Vinay Kumar (roll 8)?"));
    expect(register.card).toBeUndefined();
    const marks = await saveMark(marksReads([VINAY, ZUBIN], [KABIR]), "Aarav", chat([say("Unit Test 2: Vijay 18"), say("yes")], "Did you mean Vinay Kumar (roll 8)?"));
    expect(marks.card).toBeUndefined();
  });

  it("takes Neha Joshi of 4-A when the teacher said \"Mark 4-A's attendance today\", Rahat asked \"Who is absent in 4-A?\" and they said \"roll 4 is absent\", though Sweta Rao of 4-B is roll 4 too", async () => {
    const reads = registerReads({ [SEC_4A.id]: [NEHA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const done = await markAbsent(reads, "roll 4", chat([say("Mark 4-A's attendance today"), say("roll 4 is absent")], "Who is absent in 4-A?"));
    expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: NEHA.id }] });
  });

  it("takes Shweta Mehta when the teacher said \"Mark 4-A's attendance today\", Rahat asked about 4-A and they said \"Sweta is absent\", on the attendance card and the marks card", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const register = await markAbsent(reads, "Sweta", chat([say("Mark 4-A's attendance today"), say("Sweta is absent")], "Who is absent in 4-A today?"));
    expect(register.card?.proposal).toMatchObject({ marks: [{ studentId: SHWETA.id }] });
    const marks = await saveMark(marksReads([SHWETA, ZUBIN], [SWETA_RAO, KABIR]), "Sweta", chat([say("Enter Unit Test 2 marks for 4-A"), say("Sweta 18")], "What are the marks for Mathematics, 4-A?"));
    expect(marks.card?.proposal).toMatchObject({ marks: [{ studentId: SHWETA.id }] });
  });

  it("asks which Sweta when Rahat's question names 4-A and 4-B, or names 4-A though the teacher never did, or names 4-A in a sentence that is not its last question", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const turns = [
      chat([say("Who was absent in 4-A yesterday?"), say("Mark Sweta absent"), say("Sweta")], "Shweta Mehta (roll 1) in 4-A or Sweta Rao (roll 4) in 4-B?"),
      chat([say("Good morning"), say("Sweta is absent")], "Shall I open 4-A's attendance today?"),
      chat([say("Who was absent in 4-A yesterday?"), say("Mark Sweta absent today")], "Nobody was absent in 4-A yesterday. Anything else?"),
    ];
    for (const turn of turns) {
      const done = await markAbsent(reads, "Sweta", turn);
      expect(done.card, turn.rahatAsked ?? "").toBeUndefined();
      expect(done.output).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    }
  });

  it("takes Shweta Mehta when the teacher said \"Mark Sweta absent in 4-A today\" and then \"yes please do\", and the model passes \"Shweta\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const done = await markAbsent(reads, "Shweta", chat([say("Mark Sweta absent in 4-A today"), say("yes please do")]));
    expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: SHWETA.id }] });
  });

  it("gives no card for the whole sheet when a teacher saying it in Hindi names two children and a test, and the model passes a mark for the third child, even the test's number or a mark said for another child", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    const three = [
      { child: AARAV.name, mark: "18" },
      { child: DIYA.name, mark: "22" },
      { child: KABIR.name, mark: "20" },
    ];
    for (const words of ["यूनिट टेस्ट 2: आरव 18, दीया 22", "आरव 18, दीया 22 लिखो"]) {
      const done = await saveAll(reads, three, spoken(words));
      expect(done.card, words).toBeUndefined();
      expect(done.output).toMatchObject({ notNamedByThem: expect.arrayContaining([KABIR.name]) });
    }
    const testNumber = await saveAll(reads, [...three.slice(0, 2), { child: KABIR.name, mark: "2" }], spoken("यूनिट टेस्ट 2: आरव 18, दीया 22"));
    expect(testNumber.card).toBeUndefined();
    const sameMark = await saveAll(reads, [...three.slice(0, 2), { child: KABIR.name, mark: "18" }], spoken("आरव 18, दीया 22"));
    expect(sameMark.card).toBeUndefined();
  });

  it("gives a card for the whole sheet when the teacher says each of the three marks in Hindi, with the test's name first or \"नंबर\" after each mark", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    const three = [
      { child: AARAV.name, mark: "18" },
      { child: DIYA.name, mark: "22" },
      { child: KABIR.name, mark: "20" },
    ];
    for (const words of ["यूनिट टेस्ट 2: आरव 18, दीया 22, कबीर 20", "आरव 18 नंबर, दीया 22 नंबर, कबीर 20 नंबर", "आरव १८, दीया २२, कबीर २०"]) {
      const done = await saveAll(reads, three, spoken(words));
      expect(done.card?.proposal, words).toMatchObject({ marks: [{ studentId: AARAV.id }, { studentId: DIYA.id }, { studentId: KABIR.id }] });
    }
  });

  it("counts only the teacher's last message for a sheet said in Hindi: Kabir's 20 from the last test does not put a mark on this one", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    const done = await saveAll(
      reads,
      [{ child: AARAV.name, mark: "18" }, { child: DIYA.name, mark: "22" }, { child: KABIR.name, mark: "20" }],
      chat([say("पिछले टेस्ट में कबीर के 20 थे"), say("इस बार आरव 18, दीया 22")], "What are this test's marks?"),
    );
    expect(done.card).toBeUndefined();
  });

  it("gives no attendance card for the whole Section when the teacher names its children in Hindi, as before", async () => {
    const reads = registerReads({ [SEC_4A.id]: [AARAV, DIYA], [SEC_4B.id]: [KABIR] });
    const done = await many(reads, [{ child: AARAV.name, status: "absent" }, { child: DIYA.name, status: "absent" }], spoken("आरव, दीया अनुपस्थित"));
    expect(done.card).toBeUndefined();
  });

  it("asks whether the teacher means Harshvardhan Singh when they say \"Harsh\", Kamaljeet Kaur for \"Kamal\" and Vijayalakshmi Iyer for \"Vijay\", and no other child fits", async () => {
    const reads = registerReads({ [SEC_4A.id]: [HARSHVARDHAN, KAMALJEET, VIJAYALAKSHMI], [SEC_4B.id]: [KABIR] });
    for (const [said, child] of [["Harsh", HARSHVARDHAN], ["Kamal", KAMALJEET], ["Vijay", VIJAYALAKSHMI]] as const) {
      const card = await markAbsent(reads, said, spoken(`Mark ${said} absent in 4-A today`));
      expect(card.card, said).toBeUndefined();
      expect(card.output).toMatchObject({ unclear: [{ asked: said, children: [`${child.name} (roll ${child.rollNo})`] }] });
    }
    const read = await tool(registerTools(context(), reads), "section_attendance").run({ section: "4-A", from: TODAY, to: TODAY, child: "Harsh" }, undefined, spoken("Was Harsh in 4-A today?"));
    expect(read.output).toMatchObject({ children: ["Harshvardhan Singh (roll 29)"] });
  });
});

// The third reading of #1636: a roll number with a dash after it, a sheet of marks said in Hindi the ways teachers say
// it, Rahat's question about something else, and four rules no test held. Each case is a sentence the review tried.
describe("a dash after a roll number, a sheet said in Hindi and Rahat's question about something else, on the Rahat bar's cards (the third reading of #1636)", () => {
  const PRIYA = kid(32, "Priya Singh", "7");
  const VINAY_RAO = kid(33, "Vinay Rao", "3");
  const AARAV = kid(34, "Aarav Mehta", "27");
  const DIYA = kid(35, "Diya Nair", "28");
  const many = (reads: RegisterReads, children: { child: string; status: "present" | "absent" }[], turn: ToolTurn) =>
    tool(registerTools(context(), reads), "mark_register").run({ section: "4-A", day: TODAY, children }, undefined, turn);
  const saveAll = (reads: MarksReads, marks: { child: string; mark: string }[], turn: ToolTurn) =>
    tool(marksTools(context(), reads), "save_marks").run({ testId: TEST, marks }, undefined, turn);

  it("takes Priya Singh (roll 7) when the teacher writes \"roll 7 - absent\", \"7-absent\", \"roll 7 - sick\", \"7 - A\" or \"roll no. 7-A\" with 4-A, typed or spoken, and Pooja Mehta for \"roll no. 14-A\", as the live site does", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN, KABIR, PRIYA], [SEC_4B.id]: [SWETA_RAO] });
    for (const words of ["Class 4-A: roll 7 - absent", "4-A 7-absent", "4-A roll 7 - sick", "4-A today\n7 - A", "4-A roll no. 7-A"]) {
      for (const turn of [typed(words), spoken(words)]) {
        const done = await markAbsent(reads, "roll 7", turn);
        expect(done.card?.proposal, words).toMatchObject({ marks: [{ studentId: PRIYA.id }] });
      }
    }
    const fourteen = await markAbsent(registerReads({ [SEC_4A.id]: [SHWETA, POOJA_MEHTA], [SEC_4B.id]: [SWETA_RAO] }), "roll 14", typed("4-A roll no. 14-A"));
    expect(fourteen.card?.proposal).toMatchObject({ marks: [{ studentId: POOJA_MEHTA.id }] });
    const both = await many(reads, [{ child: "roll 1", status: "absent" }, { child: "roll 2", status: "absent" }], typed("4-A: roll 1 - absent, roll 2 - absent"));
    expect(both.card?.proposal).toMatchObject({ marks: [{ studentId: SHWETA.id }, { studentId: ZUBIN.id }] });
  });

  it("puts Priya Singh (roll 7) on the marks card as absent when the teacher writes \"roll 7 - absent\"", async () => {
    const done = await saveAll(marksReads([SHWETA, ZUBIN, KABIR, PRIYA], [SWETA_RAO]), [{ child: "roll 7", mark: "absent" }], typed("Unit Test 2, 4-A: roll 7 - absent"));
    expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: PRIYA.id }] });
  });

  it("gives a card for the whole sheet said in Hindi when Diya was absent, and when a colon, dash, comma, bracket, \"=\", \"।\" or a new line stands between a name and its mark", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    const absent = await saveAll(
      reads,
      [{ child: AARAV.name, mark: "18" }, { child: DIYA.name, mark: "absent" }, { child: KABIR.name, mark: "20" }],
      chat([say("आरव 18, दीया अनुपस्थित, कबीर 20")]),
    );
    expect(absent.card?.proposal).toMatchObject({ marks: [{ studentId: AARAV.id }, { studentId: DIYA.id }, { studentId: KABIR.id }] });
    const three = [{ child: AARAV.name, mark: "18" }, { child: DIYA.name, mark: "22" }, { child: KABIR.name, mark: "20" }];
    for (const words of [
      "आरव: 18, दीया: 22, कबीर: 20",
      "आरव - 18, दीया - 22, कबीर - 20",
      "आरव, 18, दीया, 22, कबीर, 20",
      "आरव (18), दीया (22), कबीर (20)",
      "आरव = 18, दीया = 22, कबीर = 20",
      "आरव। 18। दीया। 22। कबीर। 20।",
      "आरव\n18\nदीया\n22\nकबीर\n20",
    ]) {
      const done = await saveAll(reads, three, chat([say(words)]));
      expect(done.card?.proposal, words).toMatchObject({ marks: [{ studentId: AARAV.id }, { studentId: DIYA.id }, { studentId: KABIR.id }] });
    }
  });

  it("gives a card for the whole sheet when the teacher says the three marks in Hindi and then \"हाँ\" to Rahat's question, and none when Kabir's absence was never said", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    const three = [{ child: AARAV.name, mark: "18" }, { child: DIYA.name, mark: "22" }, { child: KABIR.name, mark: "20" }];
    const yes = await saveAll(reads, three, chat([say("आरव 18, दीया 22, कबीर 20"), say("हाँ")], "क्या मैं ये अंक भर दूँ?"));
    expect(yes.card?.proposal).toMatchObject({ marks: [{ studentId: AARAV.id }, { studentId: DIYA.id }, { studentId: KABIR.id }] });
    const unsaid = await saveAll(reads, [...three.slice(0, 2), { child: KABIR.name, mark: "absent" }], chat([say("आरव 18, दीया 22")]));
    expect(unsaid.card).toBeUndefined();
    const nowNotAbsent = await saveAll(reads, [...three.slice(0, 2), { child: KABIR.name, mark: "absent" }], chat([say("ab आरव 18, दीया 22")]));
    expect(nowNotAbsent.card).toBeUndefined();
  });

  it("asks which Sweta when the teacher asked about 4-A, Rahat answered and offered something else, and the teacher then said \"Mark Sweta absent today\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const done = await markAbsent(
      reads,
      "Sweta",
      chat([say("Who was absent in 4-A yesterday?"), say("Mark Sweta absent today")], "Nobody. Would you like to see the rest of 4-A's week?"),
    );
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ unclear: [{ asked: "Sweta" }] });
  });

  it("puts no child on the card when the teacher says \"yes\" to Rahat's last question about something else, and takes Vinay Kumar when that question says \"him\" after \"Did you mean Vinay Kumar?\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    const other = await markAbsent(reads, VINAY.name, chat([say("Take 4-A's attendance"), say("yes")], "Was Vinay Kumar (roll 8) away yesterday? Shall I mark today's attendance for 4-A?"));
    expect(other.card).toBeUndefined();
    const him = await markAbsent(reads, VINAY.name, chat([say("Mark Vijay absent in 4-A today"), say("yes")], "Did you mean Vinay Kumar (roll 8)? Shall I mark him absent?"));
    expect(him.card?.proposal).toMatchObject({ marks: [{ studentId: VINAY.id }] });
  });

  it("puts no child on either card when the teacher says \"yes\" to \"Did you mean Vinay Kumar (roll 8)? Or Vinay Rao (roll 3) of 4-B?\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] });
    const turn = chat([say("Mark Vinay absent today"), say("yes")], "Did you mean Vinay Kumar (roll 8)? Or Vinay Rao (roll 3) of 4-B?");
    expect((await markIn(reads, "4-A", VINAY.name, turn)).card).toBeUndefined();
    expect((await markIn(reads, "4-B", VINAY_RAO.name, turn)).card).toBeUndefined();
  });

  it("asks which Sweta when the teacher asked \"Is roll 4 on leave?\" earlier and answers \"the first one\" to Rahat's question about Shweta Mehta (roll 1) and Sweta Rao (roll 4), though the model passes roll 4 in 4-B", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, NEHA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const done = await markIn(
      reads,
      "4-B",
      "roll 4",
      chat([say("Is roll 4 on leave?"), say("Mark Sweta absent today"), say("the first one")], "Which Sweta: Shweta Mehta (roll 1) of 4-A or Sweta Rao (roll 4) of 4-B?"),
    );
    expect(done.card).toBeUndefined();
  });

  it("puts no child on the card when the teacher answers \"thank you\" to \"Did you mean Vinay Kumar (roll 8)?\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] });
    const done = await markAbsent(reads, VINAY.name, chat([say("Mark Vijay absent in 4-A today"), say("thank you")], "Did you mean Vinay Kumar (roll 8)?"));
    expect(done.card).toBeUndefined();
  });

  it("asks which Sweta when Rahat's last message names 4-A in a sentence that asks nothing: \"Nobody was absent in 4-A yesterday.\" then \"Sweta is absent today\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const done = await markAbsent(reads, "Sweta", chat([say("Who was absent in 4-A yesterday?"), say("Sweta is absent today")], "Nobody was absent in 4-A yesterday."));
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ unclear: [{ asked: "Sweta" }] });
  });
});

// The fourth reading of #1636: a sheet said in Hindi, then the test's name, the Section or a total in a later message;
// one word for absent said for two children; a sheet said again with a mark changed; and "roll number 7-A". Each
// case is a sentence the review tried.
describe("a Hindi sheet followed by the test's name, the Section or a total, and the latest sheet, on the Rahat bar's cards (the fourth reading of #1636)", () => {
  const PRIYA = kid(36, "Priya Singh", "7");
  const AARAV = kid(37, "Aarav Mehta", "27");
  const DIYA = kid(38, "Diya Nair", "28");
  const saveAll = (reads: MarksReads, marks: { child: string; mark: string }[], turn: ToolTurn) =>
    tool(marksTools(context(), reads), "save_marks").run({ testId: TEST, marks }, undefined, turn);
  const three = (aarav: string) => [{ child: AARAV.name, mark: aarav }, { child: DIYA.name, mark: "22" }, { child: KABIR.name, mark: "20" }];

  it("gives a card for the whole sheet said in Hindi when the teacher then says \"यूनिट टेस्ट 2\", \"टेस्ट 2 का\", \"क्लास 4-A\", \"हाँ, 4-A\", \"हाँ, 4 A\" or \"कुल 25\"", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    for (const after of ["यूनिट टेस्ट 2", "टेस्ट 2 का", "क्लास 4-A", "हाँ, 4-A", "हाँ, 4 A", "कुल 25"]) {
      const done = await saveAll(reads, three("18"), chat([say("आरव 18, दीया 22, कबीर 20"), say(after)]));
      expect(done.card?.proposal, after).toMatchObject({ marks: [{ studentId: AARAV.id }, { studentId: DIYA.id }, { studentId: KABIR.id }] });
    }
  });

  it("gives no card for the whole sheet said in Hindi when the teacher says \"आरव 18, दीया अनुपस्थित\" and the model marks both Diya and Kabir absent: one word for absent is one child", async () => {
    const done = await saveAll(
      marksReads([AARAV, DIYA, KABIR], [ZUBIN]),
      [{ child: AARAV.name, mark: "18" }, { child: DIYA.name, mark: "absent" }, { child: KABIR.name, mark: "absent" }],
      chat([say("आरव 18, दीया अनुपस्थित")]),
    );
    expect(done.card).toBeUndefined();
  });

  it("gives a card with 19 for Aarav when the teacher says \"आरव 18, दीया 22, कबीर 20\" and then \"नहीं, आरव 19, दीया 22, कबीर 20\", and none with the first sheet's 18", async () => {
    const reads = marksReads([AARAV, DIYA, KABIR], [ZUBIN]);
    const turn = chat([say("आरव 18, दीया 22, कबीर 20"), say("नहीं, आरव 19, दीया 22, कबीर 20")]);
    const latest = await saveAll(reads, three("19"), turn);
    expect(latest.card?.proposal).toMatchObject({ marks: [{ studentId: AARAV.id, mark: "19" }, { studentId: DIYA.id }, { studentId: KABIR.id }] });
    const first = await saveAll(reads, three("18"), turn);
    expect(first.card).toBeUndefined();
  });

  it("puts no child on either card when the teacher said \"Vijay\" and then \"yes\" with no question of Rahat's before it", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    for (const [answer, asked] of [["yes", "Vinay Kumar"], ["yes", "roll 8"], ["roll 8", "Vinay Kumar"]] as const) {
      const attendance = await markAbsent(reads, asked, chat([say("Mark Vijay absent in 4-A today"), say(answer)]));
      expect(attendance.card, `${answer} / ${asked}`).toBeUndefined();
    }
    const marks = await saveMark(marksReads([VINAY, ZUBIN], [KABIR]), "Vinay Kumar", chat([say("Unit Test 2 for 4-A: Vijay 18"), say("yes")]));
    expect(marks.card).toBeUndefined();
  });

  it("takes Priya Singh (roll 7) when the teacher writes \"4-A roll number 7-A\", typed or spoken", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN, KABIR, PRIYA], [SEC_4B.id]: [SWETA_RAO] });
    for (const turn of [typed("4-A roll number 7-A"), spoken("4-A roll number 7-A")]) {
      const done = await markAbsent(reads, "roll 7", turn);
      expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: PRIYA.id }] });
    }
  });
});

// The fourth reading of #1636, on Rahat's own question: two children asked about one after the other, a question that
// points back to the child with "he" or "that", and a name said after a question about something else of 4-A's.
describe("answers to Rahat asking about two children one after the other, or pointing back, on the Rahat bar's cards (the fourth reading of #1636)", () => {
  const VINAY_RAO = kid(39, "Vinay Rao", "3");

  it("puts no child on either card when the teacher says \"yes\" after Rahat asked about Vinay Kumar (roll 8) and then Vinay Rao (roll 3) of 4-B, in English or Hindi", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] });
    for (const asked of [
      "Did you mean Vinay Kumar (roll 8)? Did you mean Vinay Rao (roll 3) of 4-B?",
      "Vinay Kumar (roll 8)? Vinay Rao (roll 3) of 4-B?",
      "Did you mean Vinay Kumar (roll 8)? Maybe Vinay Rao (roll 3) of 4-B?",
      "क्या आपका मतलब Vinay Kumar (roll 8) से है? या Vinay Rao (roll 3) से?",
    ]) {
      const turn = chat([say("Mark Vijay absent today"), say("yes")], asked);
      expect((await markIn(reads, "4-A", VINAY.name, turn)).card, asked).toBeUndefined();
      expect((await markIn(reads, "4-B", VINAY_RAO.name, turn)).card, asked).toBeUndefined();
    }
    const marks = await saveMark(
      marksReads([VINAY, ZUBIN], [VINAY_RAO, KABIR]),
      VINAY_RAO.name,
      chat([say("Unit Test 2: Vijay 18"), say("yes")], "Did you mean Vinay Kumar (roll 8)? Did you mean Vinay Rao (roll 3)?"),
    );
    expect(marks.card).toBeUndefined();
  });

  it("takes Vinay Kumar when the teacher says \"yes\" to \"Did you mean Vinay Kumar (roll 8)? Is he absent today?\" or \"... Is that right?\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] });
    for (const asked of ["Did you mean Vinay Kumar (roll 8)? Is he absent today?", "Did you mean Vinay Kumar (roll 8)? Is that right?"]) {
      const done = await markIn(reads, "4-A", VINAY.name, chat([say("Mark Vijay absent in 4-A today"), say("yes")], asked));
      expect(done.card?.proposal, asked).toMatchObject({ marks: [{ studentId: VINAY.id }] });
    }
  });

  it("asks which Sweta when the teacher asked about 4-A, Rahat asked something else of 4-A, and the teacher then said \"Sweta is absent today\" or \"Make Sweta absent today\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    for (const words of ["Sweta is absent today", "Make Sweta absent today"]) {
      const done = await markAbsent(
        reads,
        "Sweta",
        chat([say("How was 4-A yesterday?"), say(words)], "Nobody was absent. Would you like to see the rest of 4-A's week?"),
      );
      expect(done.card, words).toBeUndefined();
      expect(done.output, words).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    }
  });
});

// From #1733 (the fifth reading of #1636): a teacher who asked to enter 4-A's attendance or marks and then answers
// Rahat's question about 4-A with a roll number or a name means 4-A's child, though they keep 4-B too. With no such
// question Rahat asks which child, and #1733 stays open. A question about 4-A, a request to see it, or a new request in
// between says nothing of which child a later name is.
describe("a Section the teacher named when they asked to enter its attendance or marks, kept when they answer Rahat's question about it and asked about otherwise, on the Rahat bar's cards", () => {
  const ARJUN = kid(40, "Arjun Das", "5");
  const DIYA_NAIR = kid(41, "Diya Nair", "28");
  const DIYA_RAO = kid(42, "Diya Rao", "29");
  const saveMarks = (reads: MarksReads, marks: { child: string; mark: string }[], turn: ToolTurn) =>
    tool(marksTools(context(), reads), "save_marks").run({ testId: TEST, marks }, undefined, turn);

  it("takes Neha Joshi (roll 4) of 4-A when the teacher said \"Mark 4-A's attendance today\" and then \"roll 4 is absent\" to Rahat's \"Who is absent in 4-A?\", though Sweta Rao of 4-B is roll 4 too", async () => {
    const reads = registerReads({ [SEC_4A.id]: [NEHA, SHWETA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const done = await markIn(reads, "4-A", "roll 4", chat([say("Mark 4-A's attendance today"), say("roll 4 is absent")], "Who is absent in 4-A?"));
    expect(done.card?.proposal).toMatchObject({ section: "4-A", marks: [{ studentId: NEHA.id }] });
  });

  it("takes roll 4 of 4-A for each everyday answer to Rahat's \"Who is absent in 4-A?\" or \"What are the marks for 4-A?\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [NEHA, SHWETA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    for (const answer of ["only roll 4", "just roll 4", "roll 4 is on medical leave", "roll 4 is on approved leave", "roll 4 is sick", "roll 4 has not come", "roll 4 hasn't come", "roll 4 came late", "roll 4 is away", "all present except roll 4", "everyone is here except roll 4", "sorry, roll 4 is absent", "Rahat, roll 4 is absent, thank you", "then roll 4", "it is roll 4", "roll 4 nahi aaya", "roll 4 absent hai", "रोल 4 नहीं आया", "सिर्फ रोल 4"]) {
      const done = await markIn(reads, "4-A", "roll 4", chat([say("Mark 4-A's attendance today"), say(answer)], "Who is absent in 4-A?"));
      expect(done.card?.proposal, answer).toMatchObject({ section: "4-A", marks: [{ studentId: NEHA.id }] });
    }
    for (const answer of ["roll 4 has 18", "18 for roll 4", "roll 4 scored 18", "next roll 4 18", "roll 4 ko 18", "रोल 4 को 18"]) {
      const done = await saveMarks(marksReads([NEHA, SHWETA], [SWETA_RAO, KABIR]), [{ child: "roll 4", mark: "18" }], chat([say("Enter Unit Test 2 marks for 4-A"), say(answer)], "What are the marks for 4-A?"));
      expect(done.card?.proposal, answer).toMatchObject({ marks: [{ studentId: NEHA.id }] });
    }
  });

  it("asks which Sweta on the marks card when Rahat asked for the marks of 4-A and 4-B, and on both cards when Rahat's question about 4-A asks for no child", async () => {
    const two = [SHWETA, NEHA], other = [SWETA_RAO, KABIR];
    const both = await saveMarks(marksReads(two, other), [{ child: "Sweta", mark: "18" }], chat([say("Enter Unit Test 2 marks for 4-A"), say("Sweta 18")], "What are the marks for 4-A and 4-B?"));
    expect(both.card).toBeUndefined();
    const none = "Is 4-A's sports day on Friday?";
    const mark = await saveMarks(marksReads(two, other), [{ child: "Sweta", mark: "18" }], chat([say("Enter Unit Test 2 marks for 4-A"), say("Sweta 18")], none));
    expect(mark.card).toBeUndefined();
    const att = await markAbsent(registerReads({ [SEC_4A.id]: two, [SEC_4B.id]: other }), "Sweta", chat([say("Mark 4-A's attendance today"), say("Sweta is absent today")], none));
    expect(att.card).toBeUndefined();
  });

  it("takes Diya Nair of 4-A when the teacher said \"4-A में दीया अनुपस्थित\" and then \"हाँ\" to Rahat's question, with Diya Rao in 4-B", async () => {
    const reads = registerReads({ [SEC_4A.id]: [DIYA_NAIR, NEHA], [SEC_4B.id]: [DIYA_RAO, KABIR] });
    const done = await markIn(reads, "4-A", "Diya", chat([say("4-A में दीया अनुपस्थित"), say("हाँ")], "क्या मैं 4-A में दीया को अनुपस्थित लगा दूँ?"));
    expect(done.card?.proposal).toMatchObject({ marks: [{ studentId: DIYA_NAIR.id }] });
  });

  it("takes roll 4 or Diya of 4-A on the marks card when the teacher said \"Enter Unit Test 2 marks for 4-A\" and then \"roll 4 18\" or \"Diya 18\" to Rahat's \"What are the marks for 4-A?\", though their 4-B group has a roll 4 and a Diya too", async () => {
    const reads = marksReads([NEHA, ARJUN, DIYA_NAIR], [SWETA_RAO, KABIR, DIYA_RAO]);
    const first = await saveMarks(reads, [{ child: "roll 4", mark: "18" }], chat([say("Enter Unit Test 2 marks for 4-A"), say("roll 4 18")], "What are the marks for 4-A?"));
    expect(first.card?.proposal).toMatchObject({ marks: [{ studentId: NEHA.id }] });
    // The issue's own sentence, "Diya 18", given as the answer to Rahat's question, with a Diya in each Section.
    const diyaFirst = await saveMarks(reads, [{ child: "Diya", mark: "18" }], chat([say("Enter Unit Test 2 marks for 4-A"), say("Diya 18")], "What are the marks for 4-A?"));
    expect(diyaFirst.card?.proposal).toMatchObject({ marks: [{ studentId: DIYA_NAIR.id }] });
  });

  it("takes Shweta Mehta of 4-A when the teacher answers Rahat's \"Who is absent in 4-A?\" or \"What are the marks for 4-A?\" with another child of the class beside her, such as \"Sweta and Diya are absent\" or \"Sweta 18, Diya 20\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, DIYA_NAIR], [SEC_4B.id]: [SWETA_RAO, DIYA_RAO] });
    const done = await markAbsent(reads, "Sweta", chat([say("Mark 4-A's attendance today"), say("Sweta and Diya are absent")], "Who is absent in 4-A?"));
    expect(done.card?.proposal).toMatchObject({ section: "4-A", marks: [{ studentId: SHWETA.id }] });
    const marks = marksReads([SHWETA, DIYA_NAIR], [SWETA_RAO, DIYA_RAO]);
    const saved = await saveMarks(marks, [{ child: "Sweta", mark: "18" }], chat([say("Enter Unit Test 2 marks for 4-A"), say("Sweta 18, Diya 20")], "What are the marks for 4-A?"));
    expect(saved.card?.proposal).toMatchObject({ marks: [{ studentId: SHWETA.id }] });
  });

  it("asks which Sweta when she was named before Rahat's question about 4-A, not in the answer to it: \"Mark 4-A's attendance today\", \"Sweta is absent\", then \"nobody else\" to Rahat's \"Who else is absent in 4-A?\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, DIYA_NAIR], [SEC_4B.id]: [SWETA_RAO, DIYA_RAO] });
    const done = await markAbsent(reads, "Sweta", chat([say("Mark 4-A's attendance today"), say("Sweta is absent"), say("nobody else")], "Who else is absent in 4-A?"));
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ unclear: [{ asked: "Sweta" }] });
  });

  // Keeping the Section of an earlier request to enter its sheet for the names said after it, with no question of
  // Rahat's about it, was taken out of #1744 after part 56's fourth reading found more openings that put a wrong child
  // on the card ("4-A had all present today", "Didn't mark 4-A's attendance today"): Rahat asks which child, as before,
  // since asking once too often is fine and a wrong child on the card is not (the coordinator, 22 December 2026). #1733
  // stays open.
  it("asks which roll 4 or which Diya when the teacher asked to enter 4-A's attendance or marks and then says a roll or a name, while Rahat asked nothing about 4-A", async () => {
    const reads = registerReads({ [SEC_4A.id]: [NEHA, SHWETA, DIYA_NAIR], [SEC_4B.id]: [SWETA_RAO, KABIR, DIYA_RAO] });
    for (const messages of [
      ["Mark 4-A's attendance today", "roll 4 is absent"],
      ["4-A attendance", "roll 4 is absent"],
      ["4-A's attendance please", "roll 4 is absent"],
      ["Do 4-A's attendance", "roll 4 is absent"],
      ["Let's mark 4-A's attendance", "roll 4 is absent"],
      ["4-A की हाज़िरी लगाओ", "roll 4 is absent"],
      ["Mark 4-A's attendance today", "only roll 4"],
      ["Mark 4-A's attendance today", "mark roll 4 absent"],
      ["Mark 4-A's attendance today", "yes ma'am", "roll 4 is absent"],
      ["Mark 4-A's attendance today", "roll 4 nahi aaya"],
    ]) {
      const done = await markIn(reads, "4-A", "roll 4", chat(messages.map(say)));
      expect(done.card, messages.join(" | ")).toBeUndefined();
      expect(done.output, messages.join(" | ")).toMatchObject({ unclear: [{ asked: "roll 4" }] });
    }
    const diya = await markIn(reads, "4-A", "Diya", chat([say("Mark 4-A's attendance today"), say("दीया अनुपस्थित")]));
    expect(diya.card).toBeUndefined();
    expect(diya.output).toMatchObject({ unclear: [{ asked: "Diya" }] });
    const marks = marksReads([NEHA, ARJUN, DIYA_NAIR], [SWETA_RAO, KABIR, DIYA_RAO]);
    for (const [messages, child] of [
      [["Enter Unit Test 2 marks for 4-A", "roll 4 18"], "roll 4"],
      [["Can you enter Unit Test 2 marks for 4-A", "give roll 4 18"], "roll 4"],
      [["Fill 4-A's Maths test marks", "roll 4 18"], "roll 4"],
      [["Enter Unit Test 2 marks for 4-A", "roll 4 18", "roll 5 20"], "roll 5"],
      [["Enter Unit Test 2 marks for 4-A", "Diya 18"], "Diya"],
    ] as const) {
      const done = await saveMarks(marks, [{ child, mark: "18" }], chat(messages.map(say)));
      expect(done.card, messages.join(" | ")).toBeUndefined();
      expect(done.output, messages.join(" | ")).toMatchObject({ namesNotClear: [{ asked: child }] });
    }
  });

  it("still asks which child when the teacher's earlier message about 4-A was a question or a request to see it, named 4-B too, a new request came after it, or Rahat then spoke of 4-B", async () => {
    const reads = registerReads({ [SEC_4A.id]: [NEHA, SHWETA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    for (const [messages, asked] of [
      [["Who was absent in 4-A yesterday?", "roll 4 is absent"], null],
      [["who was absent in 4-A yesterday", "roll 4 is absent"], null],
      [["In 4-A who was absent yesterday", "roll 4 is absent"], null],
      [["4-A's register done?", "roll 4 is absent"], null],
      [["Mark 4-A's and 4-B's attendance today", "roll 4 is absent"], null],
      [["Show 4-A's attendance for yesterday", "roll 4 is absent"], null],
      [["Enter Unit Test 2 marks for 4-A", "roll 4 is absent"], null],
      [["Mark 4-A's attendance today", "tell the parents of roll 4 that the child is absent"], null],
      [["Mark 4-A's attendance today", "roll 4 is absent"], "4-A's register is on the card. 4-B's isn't taken yet either: shall I do it too?"],
    ] as const) {
      const done = await markIn(reads, "4-A", "roll 4", chat(messages.map(say), asked));
      expect(done.card, messages.join(" | ")).toBeUndefined();
      expect(done.output, messages.join(" | ")).toMatchObject({ unclear: [{ asked: "roll 4" }] });
    }
    const marks = await saveMarks(marksReads([NEHA, ARJUN], [SWETA_RAO, KABIR]), [{ child: "roll 4", mark: "18" }], chat([say("Mark 4-A's attendance today"), say("roll 4 18")]));
    expect(marks.card).toBeUndefined();
    expect(marks.output).toMatchObject({ namesNotClear: [{ asked: "roll 4" }] });
  });
});

// The builder's own check of #1744: an answer to Rahat takes a child only when it answers a question that
// offered that child alone. A new request after Rahat's question about 4-A, a "yes" to "this week's attendance", a "yes"
// while Rahat also offered a child of another Section, and a roll number the teacher turns down each still ask.
describe("a \"yes\", a roll number or a new request that does not answer Rahat's question about one child, on the Rahat bar's cards (the builder's check of #1744)", () => {
  const VINAY_RAO = kid(39, "Vinay Rao", "3");

  it("asks which Sweta when the teacher looked at 4-A, Rahat asked whether to show who was absent in 4-A or who did best, and the teacher made a new request for Sweta, on both cards", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const register = await markAbsent(reads, "Sweta", chat([say("Show 4-A's attendance this week"), say("Mark Sweta absent today")], "Would you like to see who was absent in 4-A last month?"));
    expect(register.card).toBeUndefined();
    expect(register.output).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    const marks = await saveMark(
      marksReads([SHWETA, ZUBIN], [SWETA_RAO, KABIR]),
      "Sweta",
      chat([say("Show 4-A's Unit Test 1 marks"), say("Unit Test 2 marks: Sweta 18")], "Would you like to see who got the most marks in 4-A?"),
    );
    expect(marks.card).toBeUndefined();
    expect(marks.output).toMatchObject({ namesNotClear: [{ asked: "Sweta" }] });
  });

  it("puts no child on the card when the teacher says \"yes\" to \"Was Vinay Kumar (roll 8) away yesterday?\" followed by a question about this week's attendance or about opening it", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    for (const asked of [
      "Was Vinay Kumar (roll 8) away yesterday? Would you like to see this week's attendance for 4-A?",
      "Was Vinay Kumar (roll 8) away yesterday? Shall I open it?",
      "Was Vinay Kumar (roll 8) away yesterday? Is that all for today?",
    ]) {
      const done = await markAbsent(reads, VINAY.name, chat([say("Take 4-A's attendance"), say("yes")], asked));
      expect(done.card, asked).toBeUndefined();
    }
  });

  it("puts no child on either card when the teacher named 4-A, or is on its page, and says \"yes\" to Rahat asking about Vinay Kumar of 4-A and Vinay Rao of 4-B", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] });
    const asked = "Did you mean Vinay Kumar (roll 8)? Or Vinay Rao (roll 3) of 4-B?";
    const named = await markIn(reads, "4-A", VINAY.name, chat([say("Mark Vijay absent in 4-A today"), say("yes")], asked));
    expect(named.card).toBeUndefined();
    const onItsPage = await markAbsent(reads, VINAY.name, chat([say("Mark Vijay absent today"), say("yes")], asked), `/dev-school/sections/${SEC_4A.id}/attendance`);
    expect(onItsPage.card).toBeUndefined();
    const marks = await saveMark(marksReads([VINAY, ZUBIN], [VINAY_RAO, KABIR]), VINAY.name, chat([say("Unit Test 2 marks for 4-A: Vijay 18"), say("yes")], asked));
    expect(marks.card).toBeUndefined();
    // Rahat offered Vinay Rao of 4-B by his roll alone, or by an "or" alone, while only 4-A's children are read on its page.
    for (const other of ["Which Vinay: Vinay Kumar (roll 8) of 4-A, Vinay Rao (roll 3) of 4-B?", "Did you mean Vinay Kumar or Vinay Rao?"]) {
      const done = await markAbsent(reads, VINAY.name, chat([say("Mark Vijay absent today"), say("yes")], other), `/dev-school/sections/${SEC_4A.id}/attendance`);
      expect(done.card, other).toBeUndefined();
    }
    // Two questions, each about one child, with no roll and no "or": 4-A, named by the teacher, leaves Vinay Kumar alone.
    const twoQuestions = "Did you mean Vinay Kumar? Did you mean Vinay Rao?";
    expect((await markIn(reads, "4-A", VINAY.name, chat([say("Mark Vijay absent in 4-A today"), say("yes")], twoQuestions))).card).toBeUndefined();
    const marksTwo = await saveMark(marksReads([VINAY, ZUBIN], [VINAY_RAO, KABIR]), VINAY.name, chat([say("Unit Test 2 marks for 4-A: Vijay 18"), say("yes")], twoQuestions));
    expect(marksTwo.card).toBeUndefined();
  });

  it("puts no child on the card when the teacher turns roll 4 down in their answer to Rahat's question about Shweta Mehta (roll 1) and Sweta Rao (roll 4), and takes Sweta Rao when they choose it", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, NEHA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const asked = "Which Sweta: Shweta Mehta (roll 1) of 4-A or Sweta Rao (roll 4) of 4-B?";
    for (const words of ["Not roll 4, the other one", "no, roll 4 is wrong", "roll 4 नहीं"]) {
      const done = await markIn(reads, "4-B", "roll 4", chat([say("Mark Sweta absent today"), say(words)], asked));
      expect(done.card, words).toBeUndefined();
    }
    for (const words of ["roll 4", "roll no. 4", "the one with roll 4", "yes, roll 4 is absent"]) {
      const done = await markIn(reads, "4-B", "roll 4", chat([say("Mark Sweta absent today"), say(words)], asked));
      expect(done.card?.proposal, words).toMatchObject({ section: "4-B", marks: [{ studentId: SWETA_RAO.id }] });
    }
  });
});

// Part 56's reading of #1744: a Section is kept only while the teacher asked to enter its sheet and nowhere to see,
// send or remind; Rahat's offer to show something asks for no child; a "yes" picks nobody when Rahat's question points
// at a whole list or Rahat also asked about someone it did not name as a child of the teacher's; a roll given as the
// answer takes the child Rahat offered with it whatever name the model passes; and a teacher goes on with a sheet in
// everyday words.
describe("a request to see or send, Rahat's offer to show something, a \"yes\" to a list and a roll answer, on the Rahat bar's cards (part 56's reading of #1744)", () => {
  const VINAY_RAO = kid(39, "Vinay Rao", "3");

  it("asks which Sweta when the teacher only asked to see, check, print, send, remind or write about 4-A's attendance or marks, in English or Hindi, and then said \"Sweta is absent today\" or \"Sweta 18\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    for (const opening of [
      "Please show 4-A's attendance",
      "4-A की हाज़िरी दिखाओ",
      "मुझे 4-A की उपस्थिति देखनी है",
      "4-A में कितने अनुपस्थित थे",
      "I want to see 4-A's attendance",
      "Give me 4-A's attendance",
      "Check 4-A's attendance",
      "Print 4-A's attendance",
      "Send 4-A's attendance",
      "Remind me to take 4-A's attendance at 9",
      "Write a notice to 4-A's parents about attendance",
    ]) {
      const done = await markAbsent(reads, "Sweta", chat([say(opening), say("Sweta is absent today")]));
      expect(done.card, opening).toBeUndefined();
      expect(done.output, opening).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    }
    const marks = marksReads([SHWETA, ZUBIN], [SWETA_RAO, KABIR]);
    for (const opening of ["4-A के अंक दिखाओ", "Please show 4-A's Unit Test 1 marks", "Remind me about 4-A's test on Friday", "Add a test for 4-A"]) {
      const done = await saveMark(marks, "Sweta", chat([say(opening), say("Sweta 18")]));
      expect(done.card, opening).toBeUndefined();
      expect(done.output, opening).toMatchObject({ namesNotClear: [{ asked: "Sweta" }] });
    }
  });

  it("asks which Sweta when Rahat offered to see, show or tell something about 4-A and the teacher said \"Sweta is absent today\" or \"Sweta 18\", and takes Shweta Mehta after \"Who is absent in 4-A?\" or \"Shall I mark 4-A's attendance?\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    for (const asked of [
      "Would you like to see who was absent in 4-A last month?",
      "Would you like to see 4-A's marks?",
      "Do you want to see who was on leave in 4-A?",
      "Shall I tell the parents who were absent in 4-A yesterday?",
    ]) {
      const done = await markAbsent(reads, "Sweta", chat([say("Show 4-A's attendance this week"), say("Sweta is absent today")], asked));
      expect(done.card, asked).toBeUndefined();
      expect(done.output, asked).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    }
    for (const asked of ["Who is absent in 4-A?", "Shall I mark 4-A's attendance?"]) {
      const done = await markAbsent(reads, "Sweta", chat([say("Show 4-A's attendance this week"), say("Sweta is absent today")], asked));
      expect(done.card?.proposal, asked).toMatchObject({ section: "4-A", marks: [{ studentId: SHWETA.id }] });
    }
    const marks = await saveMark(
      marksReads([SHWETA, ZUBIN], [SWETA_RAO, KABIR]),
      "Sweta",
      chat([say("Show 4-A's Unit Test 1 marks"), say("Sweta 18")], "Would you like to see who got the most marks in 4-A?"),
    );
    expect(marks.card).toBeUndefined();
    expect(marks.output).toMatchObject({ namesNotClear: [{ asked: "Sweta" }] });
  });

  it("puts no child on the card when the teacher says \"yes\" to \"Shall I mark them all present?\", \"Is that the whole list for today?\" or \"Is this the register you want?\" after Rahat asked about Vinay Kumar (roll 8), and takes him for \"Is that the right child?\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [KABIR] });
    for (const asked of [
      "Was Vinay Kumar (roll 8) away yesterday? Shall I mark them all present?",
      "Was Vinay Kumar (roll 8) away yesterday? Is that the whole list for today?",
      "Was Vinay Kumar (roll 8) away yesterday? Is this the register you want?",
    ]) {
      const done = await markAbsent(reads, VINAY.name, chat([say("Take 4-A's attendance"), say("yes")], asked));
      expect(done.card, asked).toBeUndefined();
    }
    const right = await markAbsent(reads, VINAY.name, chat([say("Mark Vinay absent today"), say("yes")], "Did you mean Vinay Kumar (roll 8)? Is that the right child?"));
    expect(right.card?.proposal).toMatchObject({ marks: [{ studentId: VINAY.id }] });
  });

  it("puts no child on the card when a teacher who keeps 4-A only, or is on its page, says \"yes\" to Rahat asking \"Did you mean Vinay Rao of 4-B? Did you mean Vinay Kumar?\"", async () => {
    const asked = "Did you mean Vinay Rao of 4-B? Did you mean Vinay Kumar?";
    const keepsOne = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] }, { takes: [SEC_4A.id] });
    expect((await markAbsent(keepsOne, VINAY.name, chat([say("Mark Vijay absent today"), say("yes")], asked))).card).toBeUndefined();
    const both = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] });
    const onItsPage = await markAbsent(both, VINAY.name, chat([say("Mark Vijay absent today"), say("yes")], asked), `/dev-school/sections/${SEC_4A.id}/attendance`);
    expect(onItsPage.card).toBeUndefined();
  });

  it("takes Sweta Rao when the teacher answers \"roll 4\" to Rahat's question about Shweta Mehta (roll 1) and Sweta Rao (roll 4), whether Rahat passes \"roll 4\", \"Sweta Rao\" or \"Sweta\", and Vinay Kumar for \"roll 8\" passed as his name; never Sweta Rao for a roll turned down or for Shweta Mehta's name", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, NEHA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const asked = "Which Sweta: Shweta Mehta (roll 1) of 4-A or Sweta Rao (roll 4) of 4-B?";
    for (const passed of ["roll 4", "Sweta Rao", "Sweta"]) {
      const done = await markIn(reads, "4-B", passed, chat([say("Mark Sweta absent today"), say("roll 4")], asked));
      expect(done.card?.proposal, passed).toMatchObject({ section: "4-B", marks: [{ studentId: SWETA_RAO.id }] });
    }
    for (const words of ["Not roll 4, the other one", "except roll 4"]) {
      const turnedDown = await markIn(reads, "4-B", "Sweta Rao", chat([say("Mark Sweta absent today"), say(words)], asked));
      expect(turnedDown.card, words).toBeUndefined();
    }
    // Both cards also check that the name passed fits the child, so the reading itself is tested here: "roll 4" stands
    // for Sweta Rao only when the name Rahat passes is hers or a slip of it, never Kabir Shah's or Shweta Mehta's.
    const rollAnswer = chat([say("Mark Sweta absent today"), say("roll 4")], asked);
    const offer = { children: [SHWETA, SWETA_RAO], others: false };
    for (const passed of ["Sweta Rao", "Sweta", "Swetha"]) expect(answerTo(rollAnswer, passed, offer), passed).toBe(SWETA_RAO);
    for (const passed of ["Kabir Shah", "Shweta Mehta", "Sweta Mehta"]) expect(answerTo(rollAnswer, passed, offer), passed).toBeNull();
    const otherName = await markIn(reads, "4-A", "Shweta Mehta", chat([say("Mark Sweta absent today"), say("roll 4")], asked));
    expect(otherName.card?.proposal).not.toMatchObject({ marks: [{ studentId: SWETA_RAO.id }] });
    const vinay = await markAbsent(
      registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] }),
      VINAY.name,
      chat([say("Mark Vijay absent today"), say("roll 8")], "Did you mean Vinay Kumar (roll 8)?"),
    );
    expect(vinay.card?.proposal).toMatchObject({ marks: [{ studentId: VINAY.id }] });
  });

  it("asks which Sweta or which roll 4 for each break part 56 planted: a question about 4-A and 4-B, a Section only Rahat named, a new request in between, and a list under a statement", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, NEHA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const bothSections = await markAbsent(reads, "Sweta", chat([say("Show 4-A's attendance"), say("Sweta is absent")], "Who is absent in 4-A and 4-B?"));
    expect(bothSections.card).toBeUndefined();
    expect(bothSections.output).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    const onlyRahat = await markAbsent(reads, "Sweta", chat([say("Take the attendance"), say("Sweta is absent")], "Who is absent in 4-A?"));
    expect(onlyRahat.card).toBeUndefined();
    expect(onlyRahat.output).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    for (const request of ["Remind me about the picnic", "मम्मी को बुलाओ"]) {
      const between = await markIn(reads, "4-A", "roll 4", chat([say("Mark 4-A's attendance today"), say(request), say("roll 4 is absent")]));
      expect(between.card, request).toBeUndefined();
      expect(between.output, request).toMatchObject({ unclear: [{ asked: "roll 4" }] });
    }
    // "Mark" goes on with a sheet the teacher asked to enter, never in an answer to Rahat's question about 4-A after a
    // request only to see it (the third reading of #1636).
    const markAfterSee = await markAbsent(reads, "Sweta", chat([say("Show 4-A's attendance this week"), say("Mark Sweta absent today")], "Who is absent in 4-A?"));
    expect(markAfterSee.card).toBeUndefined();
    expect(markAfterSee.output).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    const vinayReads = registerReads({ [SEC_4A.id]: [VINAY, ZUBIN], [SEC_4B.id]: [VINAY_RAO, KABIR] });
    const list = await markAbsent(vinayReads, VINAY.name, chat([say("Take 4-A's attendance"), say("yes")], "Would you like to see the list?\nAbsent yesterday:\n- Vinay Kumar (roll 8)"));
    expect(list.card).toBeUndefined();
    const ownName = await markAbsent(vinayReads, VINAY.name, chat([say("Mark Vijay absent today"), say("yes, Vinay")], "Did you mean Vinay Kumar (roll 8)?"));
    expect(ownName.card?.proposal).toMatchObject({ marks: [{ studentId: VINAY.id }] });
  });
});

// Part 56's second reading of #1744: an opening keeps its Section only when every word of it belongs to a request to
// enter that sheet (an entering verb first, then the Section, the sheet's words, numbers, a few small words, a status
// and children's names), so a message that merely mentions 4-A's attendance or test keeps nothing; a question or a new
// request said in Hindi in between keeps nothing either; and "isn't" or "wasn't" beside a roll turns it down.
describe("a message that only mentions 4-A's sheet, a question in Hindi in between and a roll turned down with \"isn't\", on the Rahat bar's cards (part 56's second reading of #1744)", () => {
  const DIYA_NAIR = kid(41, "Diya Nair", "28");
  const DIYA_RAO = kid(42, "Diya Rao", "29");

  it("asks which Sweta when the teacher's first message mentions 4-A's attendance or test without asking to enter it, such as \"Can you take me to 4-A's attendance?\", \"Don't mark 4-A's attendance yet\" or \"Put 4-A's test on the calendar\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    for (const opening of [
      // Part 56's sentences.
      "Can you take me to 4-A's attendance?",
      "Can you take a look at 4-A's attendance?",
      "Could you call the parents of 4-A's absent children?",
      "Name the absent children of 4-A",
      "Find the absent children of 4-A",
      "Count the absent children of 4-A",
      "4-A में अनुपस्थित बच्चों के नाम",
      "Don't mark 4-A's attendance yet",
      "4-A की हाज़िरी मत लो",
      "I could not take 4-A's attendance yesterday",
      "Nobody was absent in 4-A yesterday",
      "Mrs Rao will take 4-A's attendance today",
      // The builder's own.
      "I already marked 4-A's attendance",
      "Mrs Sharma took 4-A's attendance",
      "Who marked 4-A's attendance today",
      "Mark the 4-A attendance meeting in my calendar",
      "Note that 4-A's attendance was low this week",
      "4-A की हाज़िरी किसने ली",
      "Take 4-A's absent children to the office",
      "Mark 4-A's attendance later",
      "Start 4-A",
      "4-A attendance?",
      "Mark 4-A's attendance?",
    ]) {
      const done = await markAbsent(reads, "Sweta", chat([say(opening), say("Sweta is absent today")]));
      expect(done.card, opening).toBeUndefined();
      expect(done.output, opening).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    }
    const marks = marksReads([SHWETA, ZUBIN], [SWETA_RAO, KABIR]);
    for (const opening of [
      "Put 4-A's test on the calendar",
      "I will take 4-A's test on Friday",
      "Enter a new test for 4-A",
      "Can you start a new test for 4-A?",
      "Enter 4-A's test day in the calendar",
      "Move 4-A's test to Monday",
      "Don't enter 4-A's Maths test marks",
      "Enter which test marks for 4-A",
      "Enter and send test marks for 4-A",
    ]) {
      const done = await saveMark(marks, "Sweta", chat([say(opening), say("Sweta 18")]));
      expect(done.card, opening).toBeUndefined();
      expect(done.output, opening).toMatchObject({ namesNotClear: [{ asked: "Sweta" }] });
    }
  });

  it("asks which Sweta when the teacher, entering 4-A's attendance, says a question or a new request in Hindi in between, such as \"आज कौन अनुपस्थित है\" or \"टेस्ट 3 जोड़ो\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, DIYA_NAIR], [SEC_4B.id]: [SWETA_RAO, DIYA_RAO] });
    for (const between of ["आज कौन अनुपस्थित है", "टेस्ट 3 जोड़ो", "5 बजे मीटिंग", "मीटिंग आज 5 बजे", "कल छुट्टी है क्या"]) {
      const done = await markAbsent(reads, "Sweta", chat([say("Mark 4-A's attendance today"), say(between), say("Sweta is absent")]));
      expect(done.card, between).toBeUndefined();
      expect(done.output, between).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    }
  });

  it("puts no child on the card when the teacher answers Rahat's question about Shweta Mehta (roll 1) and Sweta Rao (roll 4) with \"It isn't roll 4\", \"That wasn't roll 4\" or \"Roll 4 isn't the one\", whatever name Rahat passes", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, NEHA], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    const asked = "Which Sweta: Shweta Mehta (roll 1) of 4-A or Sweta Rao (roll 4) of 4-B?";
    for (const words of ["It isn't roll 4", "That wasn't roll 4", "Roll 4 isn't the one"]) {
      for (const passed of ["roll 4", "Sweta", "Sweta Rao"]) {
        const done = await markIn(reads, "4-B", passed, chat([say("Mark Sweta absent today"), say(words)], asked));
        expect(done.card, `${words} / ${passed}`).toBeUndefined();
      }
    }
  });
});

describe("a first message that refuses, asks without a question mark or tells, on the Rahat bar's cards (part 56's third reading of #1744)", () => {
  it("asks which Sweta after \"Do not mark 4-A's attendance today\", \"Is everyone present in 4-A today\", \"Everyone was present in 4-A\", \"Give 4-A's attendance\" or \"Are 4-A's test marks out\", then \"Sweta is absent today\" or \"Sweta 18\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [SHWETA, ZUBIN], [SEC_4B.id]: [SWETA_RAO, KABIR] });
    for (const opening of [
      "Do not mark 4-A's attendance today",
      "Is everyone present in 4-A today",
      "Are all present in 4-A",
      "Is Sweta present in 4-A",
      "Was everyone present in 4-A today",
      "Take no attendance for 4-A today",
      "4-A की हाज़िरी आज नहीं लेनी है",
      "Everyone was present in 4-A",
      "Give 4-A's attendance",
      "Did you mark 4-A's attendance",
      "Has 4-A's attendance been marked",
      "Has everyone in 4-A come present",
      "Have all come present in 4-A today",
      "Were all present in 4-A today",
      "4-A attendance nahi today",
      "4-A's attendance isn't for today",
      "Everyone isn't present in 4-A",
      "Everyone wasn't present in 4-A",
      "4-A मत अनुपस्थित",
    ]) {
      const done = await markAbsent(reads, "Sweta", chat([say(opening), say("Sweta is absent today")]));
      expect(done.card, opening).toBeUndefined();
      expect(done.output, opening).toMatchObject({ unclear: [{ asked: "Sweta" }] });
    }
    const marks = marksReads([SHWETA, ZUBIN], [SWETA_RAO, KABIR]);
    for (const opening of ["Are 4-A's test marks out", "Get 4-A's test marks", "Has 4-A's test marks", "Have 4-A's test marks", "4-A test marks nahi", "4-A के टेस्ट के अंक मत भरो"]) {
      const done = await saveMark(marks, "Sweta", chat([say(opening), say("Sweta 18")]));
      expect(done.card, opening).toBeUndefined();
      expect(done.output, opening).toMatchObject({ namesNotClear: [{ asked: "Sweta" }] });
    }
  });

});

describe("Two children told apart by an initial (#1563)", () => {
  const KAVYA_A = kid(30, "Kavya A", "12");
  const KAVYA_B = kid(31, "Kavya B", "13");
  const BOTH = [KAVYA_A, KAVYA_B, ZUBIN];
  const says = (words: string, child: RosterChild) => saidBy(words, child.name, child, BOTH, words);

  it("\"Mark Kavya A absent\" names Kavya A and not Kavya B, typed or spoken", () => {
    for (const words of ["Mark Kavya A absent", "Kavya A. is absent", "mark kavya b and Kavya A absent"]) expect(says(words, KAVYA_A)).toBe(true);
    expect(says("Mark Kavya A absent", KAVYA_B)).toBe(false);
    expect(saidBy("Mark Kavya A absent", "Kavya A", KAVYA_A, BOTH)).toBe(true);
    expect(says("mark kavya b absent", KAVYA_B)).toBe(true);
  });

  it("a lone letter anywhere else names neither: the A of 4-A, the word a, the name alone", () => {
    for (const words of ["Mark everyone in 4-A present", "Kavya, 4-A, is absent", "give Kavya a warning", "Mark Kavya absent"]) {
      expect(says(words, KAVYA_A)).toBe(false);
      expect(says(words, KAVYA_B)).toBe(false);
    }
  });

  it("gives the attendance card for Kavya A when the teacher typed \"Mark Kavya A absent in 4-A today\"", async () => {
    const reads = registerReads({ [SEC_4A.id]: [KAVYA_A, KAVYA_B], [SEC_4B.id]: [KABIR] });
    const done = await markAbsent(reads, KAVYA_A.name, typed("Mark Kavya A absent in 4-A today"));
    expect(done.card).toBeDefined();
  });
});

describe("What an initial must not take for itself (#1563)", () => {
  const roster = (...names: string[]) => names.map((name, i) => kid(40 + i, name, String(20 + i)));
  const says = (words: string, children: RosterChild[], typed: string | null = words) => saidBy(words, children[0]!.name, children[0]!, children, typed);

  it("the A of the Section 4-A is not the initial of A Kumar", () => {
    for (const words of ["Mark 4-A Kumar absent", "Mark everyone present in 4-A. Kumar is absent", "In 4 A Kumar is absent"]) expect(says(words, roster("A Kumar", "Ravi Kumar"))).toBe(false);
    expect(says("Mark A Kumar absent", roster("A Kumar", "Ravi Kumar"))).toBe(true);
  });

  it("a longer name said is not the shorter name inside it", () => {
    expect(says("Mark Ravi A Kumar absent", roster("A Kumar", "Ravi A Kumar"))).toBe(false);
    expect(says("Mark Kavya D'Souza absent", roster("Kavya D", "Kavya D'Souza"))).toBe(false);
    expect(says("Mark S R Karthik absent", roster("R Karthik", "S R Karthik"))).toBe(false);
    expect(says("Mark A Kumar and Ravi A Kumar absent", roster("A Kumar", "Ravi A Kumar"))).toBe(true);
  });

  it("a spoken Riya A with a Ria A in the Section is asked about; typed, it is taken", () => {
    const both = roster("Riya A", "Ria A");
    expect(says("Mark Riya A absent", both, null)).toBe(false);
    expect(says("Mark Riya A absent", both)).toBe(true);
  });
});

describe("An initial typed small before the mark (#1563)", () => {
  const two = [kid(60, "Kavya A", "31"), kid(61, "Kavya B", "32")];
  const says = (words: string) => saidBy(words, "Kavya A", two[0]!, two, words);

  it("\"mark kavya a absent\" names Kavya A, and \"give Kavya a warning\" nobody", () => {
    expect(says("mark kavya a absent")).toBe(true);
    expect(says("kavya a present")).toBe(true);
    expect(says("give Kavya a warning")).toBe(false);
    expect(says("give Kavya a leave")).toBe(false);
  });
});

describe("An initial is read only where a name can begin and end (#1563, the review of #1810)", () => {
  const roster = (...names: string[]) => names.map((name, i) => kid(70 + i, name, String(50 + i)));
  const says = (words: string, children: RosterChild[], typed: string | null = words) => saidBy(words, children[0]!.name, children[0]!, children, typed);

  it("the A of UKG-A, IV-A, Nursery A or Section A is the Section's, not A Kumar's initial", () => {
    const two = roster("A Kumar", "Ravi Kumar");
    for (const words of ["Mark UKG-A Kumar absent", "Mark IV-A Kumar absent", "Mark Class IV A Kumar absent", "Nursery A Kumar absent", "In Section A Kumar is absent"]) {
      expect(says(words, two), words).toBe(false);
      expect(says(words, two, null), `spoken: ${words}`).toBe(false);
    }
    expect(says("Present today, A Kumar absent", two)).toBe(true);
    expect(says("Mark A Kumar's attendance, absent", two)).toBe(true);
  });

  it("the word \"I\" is not Kavya I's initial", () => {
    const two = roster("Kavya I", "Kavya B");
    expect(says("Mark Kavya I think she is absent", two)).toBe(false);
    expect(says("Kavya I forgot to mark, she is absent", two)).toBe(false);
    expect(says("Mark Kavya I also forgot", two)).toBe(false);
    expect(says("Mark Kavya I absent", two)).toBe(true);
    expect(says("Kavya I is present", two)).toBe(true);
    expect(says("Mark kavya i. absent", two)).toBe(true);
  });

  it("a longer name said is not the shorter one inside it, however it is spelled", () => {
    expect(says("Mark Ravee A Kumar absent", roster("A Kumar", "Ravi A Kumar"))).toBe(false);
    expect(says("Mark Ravee A Kumar absent", roster("A Kumar", "Ravi A Kumar"), null)).toBe(false);
    expect(says("Mark Ravi A Kumarr absent", roster("Ravi A", "Ravi A Kumar"))).toBe(false);
    expect(says("Mark Ravi A. Kumarr absent", roster("Ravi A", "Ravi A Kumar"))).toBe(false);
    expect(says("Mark Ravi A Kumar absent", roster("A Kumar", "Ravi Kumar"))).toBe(false);
  });

  it("an initial's dot keeps one name together, and a comma keeps two apart", () => {
    expect(says("Mark Kavya A. Sharma absent", roster("Kavya A Sharma", "Kavya B Sharma"))).toBe(true);
    expect(says("mark kavya a. today", roster("Kavya A", "Kavya B"))).toBe(true);
    expect(says("Mark Kavya A. She is absent", roster("Kavya A", "Kavya B"))).toBe(true);
    expect(says("kavya i will mark her", roster("Kavya I", "Kavya B"))).toBe(false);
    expect(says("Ravi, A Kumar", roster("Ravi A Kumar", "Ravi B Kumar"))).toBe(false);
  });
});

describe("The marks around a whole name with an initial (#1563, the second review of #1810)", () => {
  const roster = (...names: string[]) => names.map((name, i) => kid(80 + i, name, String(60 + i)));
  const says = (words: string, children: RosterChild[], typed: string | null = words) => saidBy(words, children[0]!.name, children[0]!, children, typed);

  it("a dash with a space beside it, and &, stand around a name as a teacher types a list", () => {
    const two = roster("Kavya A", "Kavya B");
    for (const words of ["Kavya A - absent", "Absent - Kavya A", "Kavya A & Zubin absent", "Zubin & Kavya A absent", "Kavya A, Zubin absent", "Mark everyone present in 4-A. Kavya A is absent"]) expect(says(words, two), words).toBe(true);
    expect(says("Mark UKG - A Kumar absent", roster("A Kumar", "Ravi Kumar"))).toBe(false);
    expect(says("Mark 4-A Kavya A absent", two)).toBe(true);
  });

  it("the dot of an initial or of a Section's name begins nothing", () => {
    for (const words of ["Mark S.R. Karthik absent", "Mark S. R. Karthik absent"]) {
      expect(says(words, roster("R Karthik", "S R Karthik")), words).toBe(false);
      expect(says(words, roster("R Karthik", "S R Karthik"), null), `spoken: ${words}`).toBe(false);
    }
    for (const words of ["Mark 4.A Kumar absent", "Mark UKG.A Kumar absent", "Mark 4:A Kumar absent"]) expect(says(words, roster("A Kumar", "Ravi Kumar")), words).toBe(false);
  });

  it("a comma after an initial never joins two children into one", () => {
    expect(says("Kavya A, Sharma absent", roster("Kavya A Sharma", "Kavya B Sharma"))).toBe(false);
  });
});

describe("A full stop after a short form of a name ends no sentence (#1563, the third review of #1810)", () => {
  const roster = (...names: string[]) => names.map((name, i) => kid(90 + i, name, String(70 + i)));
  const says = (words: string, children: RosterChild[], typed: string | null = words) => saidBy(words, children[0]!.name, children[0]!, children, typed);

  it("\"Mark Md. A Rahman absent\" asks, and so does any other shortened name before a full stop", () => {
    for (const [shortened, child] of [["Md", "A Rahman"], ["Mohd", "Rafi A"], ["Mhd", "Rafi A"], ["Mohmd", "Rafi A"], ["Kr", "A Singh"], ["Ku", "A Singh"], ["Smt", "A Devi"], ["Sk", "A Ali"], ["Sd", "A Ali"]] as const) {
      const two = roster(child, `${shortened} ${child}`);
      const words = `Mark ${shortened}. ${child} absent`;
      expect(says(words, two), words).toBe(false);
      expect(says(words, two, null), `spoken: ${words}`).toBe(false);
    }
  });

  it("a full stop after a word of an attendance sentence, a number or a numbered Section still ends one", () => {
    const two = roster("Kavya A", "Kavya B");
    for (const words of ["Mark everyone present. Kavya A is absent", "Roll 7. Kavya A absent", "Mark everyone present in 4-A. Kavya A is absent"]) expect(says(words, two), words).toBe(true);
  });

  it("a hyphen joined to the name, and three initials, keep a longer name from counting as a shorter one", () => {
    expect(says("Kavya A-Sharma absent", roster("Kavya A", "Kavya A Sharma"))).toBe(false);
    expect(says("Anne-Kavya A absent", roster("Kavya A", "Anne Kavya A"))).toBe(false);
    expect(says("Mark K.S. R Karthik absent", roster("R Karthik", "K S R Karthik"))).toBe(false);
    expect(says("Mark K.S: R Karthik absent", roster("R Karthik", "K S R Karthik"))).toBe(false);
  });
});
