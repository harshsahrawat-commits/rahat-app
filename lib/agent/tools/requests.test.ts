import { describe, expect, it, vi } from "vitest";
import type { Conversation, RequestPerson, RequestSummary } from "@/lib/requests/read";
import { CARD_WAITING } from "../cards";
import type { ServerSupabase, StaffToolContext } from "./context";
import { pickPerson, requestTools, type RequestReads } from "./requests";
import type { AnyRahatTool } from "./shape";

/** Messages in the Rahat bar (capability 3, R11): the reads, the "Send this?" card, the reply card, and whom the words name. */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TODAY = "2026-11-10";
const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-tarun", schoolId: "school-dev", slug: "dev-school", today: TODAY, sections: async () => [], who: { admin: false, codes: [] } };

const ME = uid(1);
const RITU = uid(2);
const ANIL = uid(3);
const MEERA = uid(4);
const AARAV = uid(10);
const REQ = uid(20);

const person = (over: Partial<RequestPerson>): RequestPerson => ({ kind: "staff", staffId: null, studentId: null, departmentId: null, name: "", label: null, via: "person", sortOrder: 4, ...over });

const OFFICE = person({ kind: "office", name: "The office", via: "office", sortOrder: 3 });
const RITU_P = person({ staffId: RITU, name: "Ritu Sharma", label: "Class teacher of 4-A", via: "class_teacher", sortOrder: 1 });
const ANIL_P = person({ staffId: ANIL, name: "Anil Verma", label: "Co-Class teacher of 4-A", via: "class_teacher", sortOrder: 1 });
const MEERA_P = person({ staffId: MEERA, name: "Meera Iyer", label: "Hindi teacher of 4-A", via: "subject_teacher", sortOrder: 2 });
const FAMILY_P = person({ kind: "family", studentId: AARAV, name: "Aarav Mehta's parents", via: "family", sortOrder: 0 });
const PRINCIPAL_P = person({ staffId: uid(5), name: "Priya Iyer", label: "Principal" });
const FINANCE = uid(40);
const MEDICAL = uid(41);
const FINANCE_P = person({ kind: "department", departmentId: FINANCE, name: "Finance", label: "Salaries, fees and payslips", via: "department", sortOrder: 3 });
const MEDICAL_P = person({ kind: "department", departmentId: MEDICAL, name: "Medical", label: null, via: "department", sortOrder: 3 });

const summary = (over: Partial<RequestSummary> = {}): RequestSummary =>
  ({
    id: REQ,
    schoolId: "school-dev",
    kind: "question",
    title: "Take 4-A's register today?",
    state: "open",
    side: "recipient",
    askerKind: "staff",
    askerName: "Ritu Sharma",
    askerStaffId: RITU,
    askerStudentId: null,
    recipient: { kind: "staff", staffId: ME, studentId: null, name: "Tarun Rao", label: null, departmentId: null, claimedBy: null, handedAt: null, accepted: false, acceptedBy: null, firstReplyAt: null, reachedAt: "2026-11-10T02:20:00Z" },
    aboutStudentId: null,
    aboutSectionId: null,
    aboutOn: null,
    neededBy: null,
    sentAt: "2026-11-10T02:20:00Z",
    sentOn: TODAY,
    lastMessageAt: "2026-11-10T02:20:00Z",
    lastMessageSide: "asker",
    expiresOn: "2026-11-17",
    closedAt: null,
    closedSide: null,
    closedBy: null,
    declineReason: null,
    declineWords: null,
    ...over,
  }) as RequestSummary;

const conversation = (over: Partial<RequestSummary> = {}): Conversation => ({
  request: summary(over),
  messages: [
    { id: uid(30), side: "asker", authorName: "Ritu Sharma", authorUserId: "user-ritu", body: "I'm unwell. Could you take 4-A's register today?", choice: null, drafted: false, line: null, sentAt: "2026-11-10T02:20:00Z" },
  ],
});

function reads(over: Partial<RequestReads> = {}) {
  return {
    me: vi.fn(async () => ME),
    list: vi.fn(async () => [summary()]),
    conversation: vi.fn(async () => conversation()),
    people: vi.fn(async (_ctx: StaffToolContext, studentId: string | null) => (studentId ? [FAMILY_P, RITU_P, ANIL_P, MEERA_P, OFFICE, PRINCIPAL_P] : [OFFICE, RITU_P, ANIL_P, MEERA_P, PRINCIPAL_P])),
    children: vi.fn(async () => [{ id: AARAV, name: "Aarav Mehta" }]),
    names: vi.fn(async () => new Map([[AARAV, "Aarav Mehta"]])),
    ...over,
  } satisfies RequestReads;
}

const tool = (name: string, r: RequestReads = reads()): AnyRahatTool => requestTools(ctx, r).find((t) => t.name === name)!;

const ASK = { to: "the office", about: null, kind: "question" as const, title: "Aarav's TC form", body: "Has Aarav Mehta's TC form come in?", neededBy: null };

describe("whom the words name", () => {
  const all = [FAMILY_P, RITU_P, ANIL_P, MEERA_P, OFFICE, PRINCIPAL_P];

  it("finds the office and a child's parents by their words, in English and Hindi", () => {
    expect(pickPerson(all, "the office", null)).toEqual({ kind: "one", person: OFFICE });
    expect(pickPerson(all, "ऑफिस", null)).toEqual({ kind: "one", person: OFFICE });
    expect(pickPerson(all, "Aarav's mother", "Aarav Mehta")).toEqual({ kind: "one", person: FAMILY_P });
    expect(pickPerson([OFFICE, RITU_P], "Aarav's parents", null)).toEqual({ kind: "none" });
  });

  it("finds a colleague by any of their names, with or without Mr or Ms", () => {
    expect(pickPerson(all, "Mr Verma", null)).toEqual({ kind: "one", person: ANIL_P });
    expect(pickPerson(all, "meera", null)).toEqual({ kind: "one", person: MEERA_P });
    expect(pickPerson(all, "Ritu Sharma, Class teacher of 4-A", null)).toEqual({ kind: "one", person: RITU_P });
    // "ma'am" splits at its apostrophe; its "am" is not part of a name (#734).
    expect(pickPerson(all, "Meera ma'am", null)).toEqual({ kind: "one", person: MEERA_P });
    expect(pickPerson(all, "Meera Ma’am", null)).toEqual({ kind: "one", person: MEERA_P });
    expect(pickPerson(all, "Verma sir", null)).toEqual({ kind: "one", person: ANIL_P });
  });

  it("finds a child's teacher by their role, leaving the child's name out, and the Class teacher before a co-Class teacher", () => {
    expect(pickPerson(all, "Aarav's Hindi teacher", "Aarav Mehta")).toEqual({ kind: "one", person: MEERA_P });
    expect(pickPerson(all, "class teacher", "Aarav Mehta")).toEqual({ kind: "one", person: RITU_P });
    expect(pickPerson(all, "the principal", null)).toEqual({ kind: "one", person: PRINCIPAL_P });
  });

  it("finds a department by its name, a renamed one before the office, and never by what it is for (D8)", () => {
    const book = [OFFICE, FINANCE_P, MEDICAL_P, RITU_P, MEERA_P];
    expect(pickPerson(book, "Finance", null)).toEqual({ kind: "one", person: FINANCE_P });
    expect(pickPerson(book, "the finance department", null)).toEqual({ kind: "one", person: FINANCE_P });
    expect(pickPerson(book, "medical team", null)).toEqual({ kind: "one", person: MEDICAL_P });
    const accounts = { ...FINANCE_P, name: "Accounts office" };
    expect(pickPerson([OFFICE, accounts], "the accounts office", null)).toEqual({ kind: "one", person: accounts });
    expect(pickPerson([OFFICE, accounts], "the office", null)).toEqual({ kind: "one", person: OFFICE });
    expect(pickPerson(book, "payslips", null)).toEqual({ kind: "none" });
    expect(pickPerson(book, "Me", null)).toEqual({ kind: "several", people: [MEDICAL_P, MEERA_P] });
  });

  it("answers several or none rather than guess", () => {
    expect(pickPerson(all, "Iyer", null)).toEqual({ kind: "several", people: [MEERA_P, PRINCIPAL_P] });
    expect(pickPerson(all, "Mr Kapoor", null)).toEqual({ kind: "none" });
    expect(pickPerson(all, "Mr", null)).toEqual({ kind: "none" });
  });
});

describe("draft_message", () => {
  it("proposes the message Rahat wrote as a card that cannot be undone, to the person the address book names, and sends nothing", async () => {
    const r = reads();
    const done = await tool("draft_message", r).run(ASK, undefined);
    expect(done.card).toEqual({
      tool: "draft_message",
      title: "Send this to the office?",
      cannotUndo: true,
      proposal: { toKind: "office", toStaffId: null, to: "The office", toLabel: null, kind: "question", title: "Aarav's TC form", body: "Has Aarav Mehta's TC form come in?", aboutStudentId: null, aboutName: null, neededBy: null },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING, to: "The office" });
    expect(r.people).toHaveBeenCalledWith(ctx, null);
    expect(r.children).not.toHaveBeenCalled();
  });

  it("writes about a child to their parents or their teacher by role, with the child's id and name", async () => {
    const r = reads();
    const parents = await tool("draft_message", r).run({ ...ASK, to: "Aarav's parents", about: "Aarav's", kind: "task", neededBy: "2026-11-13" }, undefined);
    expect(r.children).toHaveBeenCalledWith(ctx, "Aarav");
    expect(r.people).toHaveBeenCalledWith(ctx, AARAV);
    expect(parents.card?.proposal).toMatchObject({ toKind: "family", toStaffId: null, to: "Aarav Mehta's parents", kind: "task", aboutStudentId: AARAV, aboutName: "Aarav Mehta", neededBy: "2026-11-13" });
    expect(parents.card?.title).toBe("Send this to Aarav Mehta's parents?");
    const teacher = await tool("draft_message").run({ ...ASK, to: "Hindi teacher", about: "Aarav Mehta" }, undefined);
    expect(teacher.card?.proposal).toMatchObject({ toKind: "staff", toStaffId: MEERA, to: "Meera Iyer", toLabel: "Hindi teacher of 4-A" });
  });

  it("answers with the people who fit, or all it may write to, for Rahat to ask which", async () => {
    const several = await tool("draft_message").run({ ...ASK, to: "Iyer" }, undefined);
    expect(several.card).toBeUndefined();
    expect(several.output).toEqual({ notProposed: 'More than one person fits "Iyer". Ask the person which.', people: ["Meera Iyer, Hindi teacher of 4-A", "Priya Iyer, Principal"] });
    const none = await tool("draft_message").run({ ...ASK, to: "Aarav's parents" }, undefined);
    expect((none.output as { notProposed: string }).notProposed).toContain("name the child in about");
    expect((none.output as { people: string[] }).people).toContain("The office");
  });

  it("asks which child when a name fits several, and says when it fits none", async () => {
    const two = reads({ children: vi.fn(async () => [{ id: AARAV, name: "Aarav Mehta" }, { id: uid(11), name: "Aarav Singh" }]) });
    const which = await tool("draft_message", two).run({ ...ASK, to: "parents", about: "Aarav" }, undefined);
    expect(which.output).toEqual({ notProposed: 'More than one child matches "Aarav". Ask the person which.', children: ["Aarav Mehta", "Aarav Singh"] });
    expect(two.people).not.toHaveBeenCalled();
    // The whole name picks one of them.
    const named = await tool("draft_message", two).run({ ...ASK, to: "parents", about: "Aarav Singh" }, undefined);
    expect(named.card?.proposal).toMatchObject({ aboutStudentId: uid(11) });
    const nobody = await tool("draft_message", reads({ children: vi.fn(async () => []) })).run({ ...ASK, about: "Zoya" }, undefined);
    expect(nobody.output).toEqual({ notProposed: `No child within this person's reach matches "Zoya".` });
  });

  it("writes to one of the school's departments by its id, as the New message picker offers them (D8)", async () => {
    const r = reads({ writeToDepartments: vi.fn(async () => [FINANCE_P, MEDICAL_P]) });
    const done = await tool("draft_message", r).run({ ...ASK, to: "Finance", title: "October salary", body: "My October salary hasn't come in. Could you check?" }, undefined);
    expect(r.writeToDepartments).toHaveBeenCalledWith(ctx);
    expect(done.card).toEqual({
      tool: "draft_message",
      title: "Send this to Finance?",
      cannotUndo: true,
      proposal: { toKind: "department", toStaffId: null, toDepartmentId: FINANCE, to: "Finance", toLabel: null, kind: "question", title: "October salary", body: "My October salary hasn't come in. Could you check?", aboutStudentId: null, aboutName: null, neededBy: null },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING, to: "Finance (a department: Salaries, fees and payslips)" });
    // Whom it may write to lists the departments right after the office.
    const none = await tool("draft_message", r).run({ ...ASK, to: "Mr Kapoor" }, undefined);
    expect((none.output as { people: string[] }).people.slice(0, 3)).toEqual(["The office", "Finance (a department: Salaries, fees and payslips)", "Medical (a department)"]);
  });

  it("refuses a day that has passed, and says when there's nobody to write to", async () => {
    expect((await tool("draft_message").run({ ...ASK, neededBy: "2026-11-09" }, undefined)).card).toBeUndefined();
    const empty = await tool("draft_message", reads({ people: vi.fn(async () => []) })).run(ASK, undefined);
    expect(empty.output).toEqual({ notProposed: "There's nobody this person can write to at the school on Rahat yet." });
  });
});

describe("draft_reply", () => {
  it("proposes a reply to the other side of an open conversation, and sends nothing", async () => {
    const r = reads();
    const done = await tool("draft_reply", r).run({ id: REQ, body: "Yes, I'll take it." }, undefined);
    expect(r.conversation).toHaveBeenCalledWith(ctx, REQ, ME);
    expect(done.card).toEqual({
      tool: "draft_reply",
      title: "Reply to Ritu Sharma",
      cannotUndo: true,
      proposal: { requestId: REQ, to: "Ritu Sharma", title: "Take 4-A's register today?", body: "Yes, I'll take it." },
    });
  });

  it("keeps Rahat's note on a reply drafted around a blank (#727)", async () => {
    const done = await tool("draft_reply", reads()).run(
      { id: REQ, body: "[Yes, I can / Sorry, I can't] take 4-A's register today.", needs: "Only you can say whether you're free in period 3." },
      undefined,
    );
    expect(done.card?.proposal).toEqual({
      requestId: REQ,
      to: "Ritu Sharma",
      title: "Take 4-A's register today?",
      body: "[Yes, I can / Sorry, I can't] take 4-A's register today.",
      needs: "Only you can say whether you're free in period 3.",
    });
  });

  it("replies to the office on a request the person sent it, and to nobody on a closed one", async () => {
    const toOffice = reads({
      conversation: vi.fn(async () => conversation({ side: "asker", askerStaffId: ME, askerName: "Tarun Rao", recipient: { kind: "office", staffId: null, studentId: null, name: "The office", label: null, departmentId: null, claimedBy: null, handedAt: null, accepted: false, acceptedBy: null, firstReplyAt: null, reachedAt: "2026-11-10T02:20:00Z" } })),
    });
    expect((await tool("draft_reply", toOffice).run({ id: REQ, body: "Thanks." }, undefined)).card?.title).toBe("Reply to the office");
    const closed = reads({ conversation: vi.fn(async () => conversation({ state: "done" })) });
    const refused = await tool("draft_reply", closed).run({ id: REQ, body: "Thanks." }, undefined);
    expect(refused.card).toBeUndefined();
    expect(refused.output).toEqual({ notProposed: "That conversation is closed (done), so nobody can write on it again." });
    const gone = await tool("draft_reply", reads({ conversation: vi.fn(async () => null) })).run({ id: REQ, body: "Thanks." }, undefined);
    expect(gone.output).toEqual({ notProposed: "No conversation of this person's has that id." });
  });
});

describe("my_messages and read_message", () => {
  it("tell the admin that a parent's \"was at school\" a clerk has opened still waits for them (#953)", async () => {
    const taken = summary({
      askerKind: "family",
      askerName: "Sunita Mehta",
      askerStaffId: null,
      askerStudentId: AARAV,
      aboutStudentId: AARAV,
      aboutOn: "2026-11-08",
      neededBy: "2026-11-15",
      title: "Aarav was present on 8 November",
      recipient: { ...summary().recipient!, kind: "office", staffId: null, name: "The office", departmentId: "dept-office", claimedBy: ANIL },
    });
    const r = reads({ list: vi.fn(async () => [taken]), conversation: vi.fn(async () => ({ ...conversation(), request: taken })) });
    const as = (name: string) => requestTools({ ...ctx, who: { admin: true, codes: [] } }, r).find((t) => t.name === name)!;
    const listed = (await as("my_messages").run({ open: true }, undefined)).output as { conversations: { yourTurn?: boolean }[] };
    expect(listed.conversations[0]?.yourTurn).toBe(true);
    expect((await as("read_message").run({ id: REQ }, undefined)).output).toMatchObject({ yourTurn: true, askedBy: "a child's parent" });
  });

  it("lists the person's conversations with whom, the child, whose turn it is, and buttons to open them", async () => {
    const r = reads({ list: vi.fn(async () => [summary({ aboutStudentId: AARAV }), summary({ id: uid(21), state: "done", title: "Old one" })]) });
    const done = await tool("my_messages", r).run({ open: false }, undefined);
    expect(done.output).toEqual({
      conversations: [
        { id: REQ, title: "Take 4-A's register today?", kind: "a question", withWhom: "From Ritu Sharma", about: "Aarav Mehta", state: "Open", yourTurn: true, lastMessageAt: "2026-11-10T02:20:00Z" },
        { id: uid(21), title: "Old one", kind: "a question", withWhom: "From Ritu Sharma", state: "Done", lastMessageAt: "2026-11-10T02:20:00Z" },
      ],
    });
    expect(done.links).toEqual([
      { href: `/dev-school/messages/${REQ}`, title: "Conversation: Take 4-A's register today?" },
      { href: `/dev-school/messages/${uid(21)}`, title: "Conversation: Old one" },
    ]);
    expect(r.names).toHaveBeenCalledWith(ctx, [AARAV]);
    const open = await tool("my_messages", r).run({ open: true }, undefined);
    expect((open.output as { conversations: unknown[] }).conversations).toHaveLength(1);
  });

  it("leaves out of the list a question the person's own family wrote from the parent side, which lives there (#934)", async () => {
    const theirs = summary({ id: uid(22), side: "asker", askerKind: "family", askerName: "Lata Iyer", askerStaffId: null, askerStudentId: AARAV, title: "Aarav's bus pass" });
    const r = reads({ list: vi.fn(async () => [summary(), theirs]) });
    const done = await tool("my_messages", r).run({ open: false }, undefined);
    expect((done.output as { conversations: { id: string }[] }).conversations.map((c) => c.id)).toEqual([REQ]);
  });

  it("reads one conversation through, with what the person may still do", async () => {
    const done = await tool("read_message").run({ id: REQ }, undefined);
    expect(done.output).toEqual({
      title: "Take 4-A's register today?",
      kind: "a question",
      withWhom: "From Ritu Sharma",
      askedBy: "a colleague",
      state: "Open",
      yourTurn: true,
      messages: [{ from: "Ritu Sharma", words: "I'm unwell. Could you take 4-A's register today?", at: "2026-11-10T02:20:00Z" }],
      mayStill: ["write again", "mark it done", "decline"],
    });
  });

  it("says whose Done or Take back it was on a note the person's own family sent them as Class teacher (#934)", async () => {
    // Mr Tarun Rao (teacher; Class teacher of 4-A) is Aarav's father: Aarav's mother wrote to him by name, so he reads
    // the note as its asker, and his own Done and her Take back are the same asking side.
    const fromAsha = (over: Partial<RequestSummary>): Conversation => ({
      request: summary({ side: "asker", askerKind: "family", askerName: "Asha Rao", askerStaffId: null, askerStudentId: AARAV, aboutOn: "2026-11-09", neededBy: "2026-11-12", closedAt: "2026-11-10T05:00:00Z", ...over }),
      messages: [{ id: uid(31), side: "asker", authorName: "Asha Rao", authorUserId: "user-asha", body: "Aarav was at school on 9 November", choice: null, drafted: false, line: null, sentAt: "2026-11-10T02:20:00Z" }],
    });
    const ended = async (c: Conversation) => ((await tool("read_message", reads({ conversation: vi.fn(async () => c) })).run({ id: REQ }, undefined)).output as { ended?: string }).ended;
    expect(await ended(fromAsha({ state: "done", closedSide: "asker", closedBy: "user-tarun" }))).toBe("You marked this done.");
    expect(await ended(fromAsha({ state: "withdrawn", closedSide: "asker", closedBy: "user-asha" }))).toBe("Asha Rao took this back.");
  });

  it("says so when the person has no staff record at the school", async () => {
    const none = reads({ me: vi.fn(async () => null) });
    expect((await tool("my_messages", none).run({ open: false }, undefined)).line).toBe("No staff record");
    expect(none.list).not.toHaveBeenCalled();
  });
});
