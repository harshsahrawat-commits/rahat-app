import { describe, expect, it, vi } from "vitest";
import type { Conversation, RequestPerson, RequestSummary } from "@/lib/requests/read";
import { CARD_WAITING } from "../cards";
import type { ServerSupabase } from "./context";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { FAMILY_MESSAGES_SHOWN, REAL_FAMILY_REQUEST_READS, parentMessageTools, type FamilyRequestReads } from "./parent-messages";
import type { ParentChild, ParentToolContext } from "./parents";
import type { AnyRahatTool } from "./shape";

/** Messages in a parent's Rahat (capability 3, R11): their conversations, one read through, and the message and reply cards, to someone the address book offers. */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = uid(1);
const TODAY = "2026-11-10";
const RITU = uid(2);
const MEERA = uid(4);
const AARAV: ParentChild = { id: uid(10), name: "Aarav Mehta", section: "4-A" };
const RIYA: ParentChild = { id: uid(11), name: "Riya Mehta", section: "2-B" };
const REQ = uid(20);

const context = (children: ParentChild[] = [AARAV]): ParentToolContext => ({ db: {} as ServerSupabase, schoolId: SCHOOL, today: TODAY, children: async () => children });

const person = (over: Partial<RequestPerson>): RequestPerson => ({ kind: "staff", staffId: null, studentId: null, departmentId: null, name: "", label: null, via: "person", sortOrder: 4, ...over });
const OFFICE = person({ kind: "office", name: "The office", via: "office", sortOrder: 3 });
const RITU_P = person({ staffId: RITU, name: "Ritu Sharma", label: "Class teacher of 4-A", via: "class_teacher", sortOrder: 1 });
const MEERA_P = person({ staffId: MEERA, name: "Meera Iyer", label: "Hindi teacher of 4-A", via: "subject_teacher", sortOrder: 2 });
const MEENA_P = person({ staffId: uid(6), name: "Meena Iyer", label: "Science teacher of 4-A", via: "subject_teacher", sortOrder: 2 });
const PRINCIPAL_P = person({ staffId: uid(5), name: "Priya Iyer", label: "Principal" });

/** The family wrote to Meera Iyer about Aarav, and she answered. */
const summary = (over: Partial<RequestSummary> = {}): RequestSummary =>
  ({
    id: REQ,
    schoolId: SCHOOL,
    kind: "question",
    title: "Hindi test chapters?",
    state: "open",
    side: "asker",
    askerKind: "family",
    askerName: "Neha Mehta",
    askerStaffId: null,
    askerStudentId: AARAV.id,
    recipient: { kind: "staff", staffId: MEERA, studentId: null, name: "Meera Iyer", label: "Hindi teacher of 4-A", departmentId: null, claimedBy: null, handedAt: null, accepted: false, acceptedBy: null, firstReplyAt: "2026-11-10T05:00:00Z", reachedAt: "2026-11-10T03:00:00Z" },
    aboutStudentId: AARAV.id,
    aboutSectionId: null,
    aboutOn: null,
    neededBy: null,
    closesBy: null,
    sentAt: "2026-11-10T03:00:00Z",
    sentOn: TODAY,
    lastMessageAt: "2026-11-10T05:00:00Z",
    lastMessageSide: "recipient",
    expiresOn: "2026-11-17",
    closedAt: null,
    closedSide: null,
    declineReason: null,
    declineWords: null,
    ...over,
  }) as RequestSummary;

const conversation = (over: Partial<RequestSummary> = {}): Conversation => ({
  request: summary(over),
  messages: [
    { id: uid(30), side: "asker", authorName: "Neha Mehta", authorUserId: "user-neha", body: "Which chapters are in next week's Hindi test?", choice: null, drafted: true, line: null, sentAt: "2026-11-10T03:00:00Z" },
    { id: uid(31), side: "recipient", authorName: "Meera Iyer", authorUserId: "user-meera", body: "Chapters 4 to 6.", choice: null, drafted: false, line: null, sentAt: "2026-11-10T05:00:00Z" },
  ],
});

function reads(over: Partial<FamilyRequestReads> = {}) {
  return {
    me: vi.fn(async () => ({ staffId: null, childIds: new Set([AARAV.id]) })),
    list: vi.fn(async () => [summary()]),
    conversation: vi.fn(async () => conversation()),
    people: vi.fn(async () => [RITU_P, MEERA_P, OFFICE, PRINCIPAL_P]),
    ...over,
  } satisfies FamilyRequestReads;
}

const tool = (name: string, r: FamilyRequestReads = reads(), ctx: ParentToolContext = context()): AnyRahatTool => parentMessageTools(ctx, r).find((t) => t.name === name)!;
const run = (t: AnyRahatTool, input: unknown) => t.run(t.input.parse(input), undefined);

describe("the parent's Messages tools", () => {
  it("are two reads and two cards, and their words never say agent, assistant, bot or AI", () => {
    const tools = parentMessageTools(context(), reads());
    expect(tools.map((t) => [t.name, t.does])).toEqual([
      ["family_conversation", "read"],
      ["family_messages", "read"],
      ["message_school", "draft"],
      ["reply_to_school", "draft"],
    ]);
    for (const t of tools) expect(t.description).not.toMatch(/\b(agent|assistant|bot|AI)\b/);
  });

  it("tell Rahat to look first in what the parent may read before proposing a message", () => {
    expect(tool("message_school").description).toMatch(/Look first: .+ When the answer is there, give it and propose nothing/);
  });
});

describe("family_messages", () => {
  it("lists the family's conversations at this school, as the parent's own Messages reads them, with the child, whom and whether it waits on them", async () => {
    const r = reads({
      list: vi.fn(async () => [
        summary(),
        summary({ id: uid(21), title: "Sports day form", side: "recipient", askerKind: "staff", askerName: "Ritu Sharma", askerStaffId: RITU, askerStudentId: null, recipient: { kind: "family", staffId: null, studentId: AARAV.id, name: "Aarav Mehta's parents", label: null, departmentId: null, claimedBy: null, handedAt: null, accepted: false, acceptedBy: null, firstReplyAt: null, reachedAt: "2026-11-09T03:00:00Z" }, lastMessageSide: "asker" }),
        summary({ id: uid(22), title: "Bus timing", state: "done", closedAt: "2026-11-08T03:00:00Z", closedSide: "asker" }),
      ]),
    });
    const done = await run(tool("family_messages", r), { open: false });
    expect(r.list).toHaveBeenCalledWith(expect.objectContaining({ schoolId: SCHOOL }), { staffId: null, childIds: new Set([AARAV.id]) });
    expect(done.output).toEqual({
      conversations: [
        { id: REQ, title: "Hindi test chapters?", child: "Aarav Mehta", withWhom: "To Meera Iyer, Hindi teacher of 4-A", state: "Open", waitsOnParent: true, lastMessageAt: "2026-11-10T05:00:00Z" },
        { id: uid(21), title: "Sports day form", child: "Aarav Mehta", withWhom: "From Ritu Sharma", state: "Open", waitsOnParent: true, lastMessageAt: "2026-11-10T05:00:00Z" },
        { id: uid(22), title: "Bus timing", child: "Aarav Mehta", withWhom: "To Meera Iyer, Hindi teacher of 4-A", state: expect.any(String), lastMessageAt: "2026-11-10T05:00:00Z" },
      ],
    });
    expect(done.line).toBe("3 conversations");
    expect(done.links?.[0]).toEqual({ href: `/parent/messages/${REQ}`, title: "Conversation: Hindi test chapters?" });
  });

  it("reads each as every child of the parent's does, one whose record was taken back too, as Messages does (#1593)", async () => {
    const own = [
      { student_id: AARAV.id, school_id: SCHOOL, on_parent_side: true },
      { student_id: uid(40), school_id: SCHOOL, on_parent_side: false },
    ];
    const db = createMockSupabase({ responses: { "rpc.my_own_children": { data: own } } });
    expect(await REAL_FAMILY_REQUEST_READS.me({ ...context(), db: db as never })).toEqual({ staffId: null, childIds: new Set([AARAV.id, uid(40)]) });
    const down = createMockSupabase({ responses: { "rpc.my_own_children": { error: { message: "down" } } } });
    await expect(REAL_FAMILY_REQUEST_READS.me({ ...context(), db: down as never })).rejects.toBeTruthy();
  });

  it("Ms Rao (teacher; Aarav's mother) asks on the parent side: only her family's conversations are listed or opened, never one she holds as a teacher (#1942)", async () => {
    const own = { staffId: null, childIds: new Set([AARAV.id]) };
    const row = (id: string, over: Record<string, unknown>) => ({ id, school_id: SCHOOL, kind: "question", title: "Homework", state: "open", asker_kind: "family", asker_name: "Ms Rao", asker_staff_id: null, asker_student_id: AARAV.id, about_student_id: AARAV.id, about_section_id: null, about_on: null, needed_by: null, sent_at: "2026-11-10T03:00:00Z", sent_on: TODAY, last_message_at: "2026-11-10T03:00:00Z", last_message_side: "asker", expires_on: "2026-11-17", closed_at: null, closed_side: null, decline_reason: null, decline_words: null, ...over });
    const recipientRow = (id: string) => ({ request_id: id, kind: "staff", staff_id: MEERA, student_id: null, name: "Meera Iyer", label: null, department_id: null, claimed_by: null, handed_at: null, accepted_at: null, accepted_by: null, first_reply_at: null, reached_at: "2026-11-10T03:00:00Z" });
    const hers = row(REQ, {});
    // Sanjay Shah wrote to her, as a teacher, about his daughter.
    const sanjays = row(uid(41), { asker_name: "Sanjay Shah", asker_student_id: uid(42), about_student_id: uid(42) });
    const list = createMockSupabase({ responses: { "requests.select": (chain) => ({ data: chain.some((c) => c.method === "eq" && c.args[0] === "state") ? [sanjays, hers] : [] }), "request_recipients.select": { data: [recipientRow(REQ), recipientRow(uid(41))] } } });
    expect((await REAL_FAMILY_REQUEST_READS.list({ ...context(), db: list as never }, own)).map((r) => r.id)).toEqual([REQ]);
    const open = (r: typeof hers) => createMockSupabase({ responses: { "requests.select": { data: r }, "request_recipients.select": { data: recipientRow(r.id) }, "request_messages.select": { data: [] } } });
    expect(await REAL_FAMILY_REQUEST_READS.conversation({ ...context(), db: open(sanjays) as never }, uid(41), own)).toBeNull();
    expect((await REAL_FAMILY_REQUEST_READS.conversation({ ...context(), db: open(hers) as never }, REQ, own))?.request.id).toBe(REQ);
  });

  it("tells the sides by the children Messages counts, not by the ones the parent's pages list (#1593)", async () => {
    // Riya's record was taken back: her parent's pages list Aarav alone.
    const own = { staffId: null, childIds: new Set([AARAV.id, RIYA.id]) };
    const r = reads({ me: vi.fn(async () => own) });
    await run(tool("family_messages", r), { open: false });
    await run(tool("family_conversation", r), { id: REQ });
    expect(r.list).toHaveBeenCalledWith(expect.anything(), own);
    expect(r.conversation).toHaveBeenCalledWith(expect.anything(), REQ, own);
  });

  it("keeps to the open ones when asked, says when there are none, and caps a long list", async () => {
    const closed = reads({ list: vi.fn(async () => [summary({ state: "done" })]) });
    expect((await run(tool("family_messages", closed), { open: true })).output).toEqual({ none: "No open conversations with the school." });
    expect((await run(tool("family_messages", reads({ list: vi.fn(async () => []) })), { open: false })).output).toEqual({ none: "No conversations with the school yet." });
    const many = reads({ list: vi.fn(async () => Array.from({ length: FAMILY_MESSAGES_SHOWN + 3 }, (_, n) => summary({ id: uid(100 + n) }))) });
    const out = (await run(tool("family_messages", many), { open: false })).output as { conversations: unknown[]; olderNotListed: number };
    expect(out.conversations).toHaveLength(FAMILY_MESSAGES_SHOWN);
    expect(out.olderNotListed).toBe(3);
  });
});

describe("family_conversation", () => {
  it("reads one conversation through, with who wrote each message", async () => {
    const r = reads();
    const done = await run(tool("family_conversation", r), { id: REQ });
    expect(r.conversation).toHaveBeenCalledWith(expect.anything(), REQ, { staffId: null, childIds: new Set([AARAV.id]) });
    expect(done.output).toMatchObject({
      title: "Hindi test chapters?",
      child: "Aarav Mehta",
      withWhom: "To Meera Iyer, Hindi teacher of 4-A",
      waitsOnParent: true,
      messages: [
        { from: "Neha Mehta", words: "Which chapters are in next week's Hindi test?", at: "2026-11-10T03:00:00Z" },
        { from: "Meera Iyer", words: "Chapters 4 to 6.", at: "2026-11-10T05:00:00Z" },
      ],
    });
    expect(done.links).toEqual([{ href: `/parent/messages/${REQ}`, title: "Conversation: Hindi test chapters?" }]);
  });

  it("finds nothing the parent may not read, nor one at another school", async () => {
    expect((await run(tool("family_conversation", reads({ conversation: vi.fn(async () => null) })), { id: REQ })).line).toBe("No such conversation");
    expect((await run(tool("family_conversation", reads({ conversation: vi.fn(async () => conversation({ schoolId: uid(2) })) })), { id: REQ })).line).toBe("No such conversation");
  });
});

describe("message_school", () => {
  const ASK = { child: null, to: "the Hindi teacher", body: "Which chapters are in next week's Hindi test?" };

  it("proposes the message as a card that cannot be undone, to the person the address book offers for the child, and sends nothing", async () => {
    const r = reads();
    const done = await run(tool("message_school", r), ASK);
    expect(r.people).toHaveBeenCalledWith(expect.objectContaining({ schoolId: SCHOOL }), AARAV.id);
    expect(done.card).toEqual({
      tool: "message_school",
      title: "Send this to Meera Iyer?",
      cannotUndo: true,
      proposal: { toKind: "staff", toStaffId: MEERA, to: "Meera Iyer", toLabel: "Hindi teacher of 4-A", child: { id: AARAV.id, name: "Aarav Mehta" }, body: "Which chapters are in next week's Hindi test?" },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING, to: "Meera Iyer, Hindi teacher of 4-A" });
  });

  it("finds the office, the Class teacher and the principal by the parent's words", async () => {
    expect((await run(tool("message_school"), { ...ASK, to: "the office" })).card?.proposal).toMatchObject({ toKind: "office", toStaffId: null, to: "The office" });
    expect((await run(tool("message_school"), { ...ASK, to: "Aarav's class teacher" })).card?.proposal).toMatchObject({ toStaffId: RITU });
    expect((await run(tool("message_school"), { ...ASK, to: "principal" })).card?.proposal).toMatchObject({ to: "Priya Iyer" });
  });

  it("asks which person when several fit, and names whom the parent may write to when nobody fits", async () => {
    const several = await run(tool("message_school", reads({ people: vi.fn(async () => [MEERA_P, MEENA_P, OFFICE]) })), { ...ASK, to: "Mrs Iyer" });
    expect(several.card).toBeUndefined();
    expect(several.output).toEqual({ notProposed: 'More than one person fits "Mrs Iyer". Ask the parent which.', people: ["Meera Iyer, Hindi teacher of 4-A", "Meena Iyer, Science teacher of 4-A"] });
    const none = await run(tool("message_school"), { ...ASK, to: "the bus driver" });
    expect(none.card).toBeUndefined();
    expect(none.line).toBe("Nobody fits");
    expect((none.output as { people: string[] }).people).toEqual(["Ritu Sharma, Class teacher of 4-A", "Meera Iyer, Hindi teacher of 4-A", "The office", "Priya Iyer, Principal"]);
    expect((await run(tool("message_school", reads({ people: vi.fn(async () => []) })), ASK)).line).toBe("Nobody to write to");
  });

  it("asks which child when the parent has two here, and never writes to another family", async () => {
    const two = context([AARAV, RIYA]);
    const r = reads();
    expect((await run(tool("message_school", r, two), ASK)).line).toBe("Which child?");
    expect(r.people).not.toHaveBeenCalled();
    expect((await run(tool("message_school", r, two), { ...ASK, child: "Riya" })).card).toBeDefined();
    expect(r.people).toHaveBeenCalledWith(expect.anything(), RIYA.id);
    const family = person({ kind: "family", studentId: AARAV.id, name: "Aarav Mehta's parents", via: "family", sortOrder: 0 });
    const toFamily = await run(tool("message_school", reads({ people: vi.fn(async () => [family]) })), { ...ASK, to: "Aarav's parents" });
    expect(toFamily.card).toBeUndefined();
  });
});

describe("reply_to_school", () => {
  it("proposes the reply on an open conversation as a card to the school's side, and sends nothing", async () => {
    const done = await run(tool("reply_to_school"), { id: REQ, body: "Thank you, that helps." });
    expect(done.card).toEqual({
      tool: "reply_to_school",
      title: "Reply to Meera Iyer",
      cannotUndo: true,
      proposal: { requestId: REQ, to: "Meera Iyer", title: "Hindi test chapters?", body: "Thank you, that helps." },
    });
    const fromSchool = await run(tool("reply_to_school", reads({ conversation: vi.fn(async () => conversation({ side: "recipient", askerName: "Ritu Sharma" })) })), { id: REQ, body: "Yes, she will." });
    expect(fromSchool.card?.proposal).toMatchObject({ to: "Ritu Sharma" });
    const toOffice = await run(tool("reply_to_school", reads({ conversation: vi.fn(async () => conversation({ recipient: null })) })), { id: REQ, body: "Thank you." });
    expect(toOffice.card?.proposal).toMatchObject({ to: "the office" });
  });

  it("proposes nothing on a closed conversation, one the parent may not read, or one at another school", async () => {
    const closed = await run(tool("reply_to_school", reads({ conversation: vi.fn(async () => conversation({ state: "done" })) })), { id: REQ, body: "Thanks." });
    expect(closed.card).toBeUndefined();
    expect(closed.line).toBe("Closed");
    expect((await run(tool("reply_to_school", reads({ conversation: vi.fn(async () => null) })), { id: REQ, body: "Thanks." })).card).toBeUndefined();
    expect((await run(tool("reply_to_school", reads({ conversation: vi.fn(async () => conversation({ schoolId: uid(2) })) })), { id: REQ, body: "Thanks." })).card).toBeUndefined();
  });
});
