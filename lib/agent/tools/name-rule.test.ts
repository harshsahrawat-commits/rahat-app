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
import { registerTools, saidBy, type RegisterReads, type RosterChild } from "./register";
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
  rows: children.map((c) => ({ studentId: c.id, name: c.name, rollNo: c.rollNo, mark: { kind: "none" }, note: null })),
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
