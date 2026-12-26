import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { authorOf, MESSAGES_WORDS, onStaffLists } from "./messages";
import {
  readConversation,
  readConfirmedParentUsers,
  readDepartmentPeopleToday,
  readHandToToday,
  readMyDepartments,
  readRequestDepartments,
  readRequestPeople,
  readRequests,
  readRequestsAbout,
  IDS_PER_READ,
  REQUEST_LIST_LIMIT,
  sideOf,
  staffMe,
  staffMeFrom,
  toSummary,
  withDepartments,
  type RequestPerson,
} from "./read";

/**
 * Reading a person's conversations through their own client: which side they
 * are on, the current recipient beside each, open ones first, and a failed
 * read thrown rather than shown as an empty list. Who reads what is the
 * database's, proven in the tenant-isolation suite.
 */

/** Whether a read of `requests` asked for the open ones only (as against the rest, `neq`). */
const openRead = (chain: CallRecord[]) => chain.some((c) => c.method === "eq" && c.args[0] === "state" && c.args[1] === "open");

const SCHOOL = "s1";
const ME = "staff-me";
const CHILD = "child-1";

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  school_id: SCHOOL,
  kind: "question",
  title: `Request ${id}`,
  state: "open",
  asker_kind: "staff",
  asker_name: "Meera Iyer",
  asker_staff_id: "staff-other",
  asker_student_id: null,
  about_student_id: null,
  about_section_id: null,
  about_on: null,
  needed_by: null,
  sent_at: "2026-11-09T04:00:00Z",
  sent_on: "2026-11-09",
  last_message_at: "2026-11-09T04:00:00Z",
  last_message_side: "asker",
  expires_on: "2026-11-16",
  closed_at: null,
  closed_side: null,
  decline_reason: null,
  decline_words: null,
  ...over,
});

const recipient = (requestId: string, over: Record<string, unknown> = {}) => ({
  request_id: requestId,
  kind: "staff",
  staff_id: ME,
  student_id: null,
  name: "Ritu Sharma",
  label: "Class teacher of 3-A",
  claimed_by: null,
  accepted_at: null,
  first_reply_at: null,
  reached_at: "2026-11-09T04:00:00Z",
  ...over,
});

describe("which side a person is on", () => {
  const staff = { staffId: ME, childIds: new Set<string>() };
  const family = { staffId: null, childIds: new Set([CHILD]) };

  it("is the asker for what they asked, as staff by their staff id and as a family by one of their children", () => {
    expect(sideOf({ asker_kind: "staff", asker_staff_id: ME, asker_student_id: null }, staff)).toBe("asker");
    expect(sideOf({ asker_kind: "family", asker_staff_id: null, asker_student_id: CHILD }, family)).toBe("asker");
  });

  it("is the recipient otherwise, the only other side they can read", () => {
    expect(sideOf({ asker_kind: "staff", asker_staff_id: "someone", asker_student_id: null }, staff)).toBe("recipient");
    expect(sideOf({ asker_kind: "staff", asker_staff_id: null, asker_student_id: null }, { staffId: null, childIds: new Set() })).toBe("recipient");
    expect(sideOf({ asker_kind: "family", asker_staff_id: null, asker_student_id: "another-child" }, family)).toBe("recipient");
  });
});

describe("a member of staff who is also a parent (#934)", () => {
  const familyQuestion = { asker_kind: "family", asker_staff_id: null, asker_student_id: CHILD };

  it("counts the children they confirmed as a parent, so their family's question to the office is theirs on the staff side too", async () => {
    const db = createMockSupabase({ responses: { "rpc.my_own_children": { data: [{ student_id: CHILD, on_parent_side: true }] } } });
    const me = await staffMe(db as never, ME);
    expect(me).toEqual({ staffId: ME, childIds: new Set([CHILD]), noParentSide: false });
    expect(sideOf(familyQuestion, me)).toBe("asker");
    expect(sideOf({ asker_kind: "staff", asker_staff_id: ME, asker_student_id: null }, me)).toBe("asker");
  });

  it("opens their family's question to the office as its asker, not as the office answering it", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "rpc.my_own_children": { data: [{ student_id: CHILD, on_parent_side: true }] },
        "requests.select": { data: row("r1", { asker_kind: "family", asker_staff_id: null, asker_student_id: CHILD }) },
        "request_recipients.select": { data: recipient("r1", { kind: "office", staff_id: null }) },
        "request_messages.select": { data: [] },
      },
    });
    const conversation = await readConversation(db as never, "r1", await staffMe(db as never, ME));
    expect(conversation?.request.side).toBe("asker");
  });

  it("Mrs Gupta (office), also Kabir's aunt, has not agreed on the consent page, so his family pages are closed to her: the question she asked as his family is still hers, never the office's to answer", async () => {
    const db = createMockSupabase({ responses: { "rpc.my_own_children": { data: [] }, "rpc.parent_consents": { data: [{ student_id: CHILD }] } } });
    const me = await staffMe(db as never, ME);
    expect(sideOf(familyQuestion, me)).toBe("asker");
    // His family pages are closed to her, so the question stays where she can read it, on her staff lists.
    expect(me.noParentSide).toBe(true);
    const down = createMockSupabase({ responses: { "rpc.my_own_children": { data: [] }, "rpc.parent_consents": { data: null, error: { message: "boom" } } } });
    await expect(staffMe(down as never, ME)).rejects.toThrow();
  });

  it("Mrs Gupta (office) did not agree for Kabir and agreed for Riya: what she asked about Kabir stays on her staff lists, since his family pages are closed to her, and what she asked about Riya waits on her parent side", async () => {
    const RIYA = "riya";
    const db = createMockSupabase({
      responses: { "rpc.my_own_children": { data: [{ student_id: RIYA, on_parent_side: true }] }, "rpc.parent_consents": { data: [{ student_id: CHILD }, { student_id: RIYA }] } },
    });
    const me = await staffMe(db as never, ME);
    const asked = (child: string) => toSummary(row("r1", { asker_kind: "family", asker_staff_id: null, asker_student_id: child }) as never, recipient("r1", { kind: "office", staff_id: null }) as never, me);
    expect(asked(CHILD).side).toBe("asker");
    expect(onStaffLists(asked(CHILD), ME)).toBe(true);
    expect(asked(RIYA).side).toBe("asker");
    expect(onStaffLists(asked(RIYA), ME)).toBe(false);
  });

  it("is a recipient of every other family's question, as before", () => {
    expect(sideOf({ ...familyQuestion, asker_student_id: "another-child" }, staffMeFrom(ME, [{ student_id: CHILD, on_parent_side: true }]))).toBe("recipient");
    expect(sideOf(familyQuestion, staffMeFrom(ME, []))).toBe("recipient");
  });

  it("throws when their children could not be read, rather than showing their family's question as one to answer", async () => {
    const db = createMockSupabase({ responses: { "rpc.my_own_children": { data: null, error: { message: "boom" } } } });
    await expect(staffMe(db as never, ME)).rejects.toThrow();
  });
});

describe("reading the list", () => {
  it("puts the current recipient beside each, open ones first, then the newest", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": (chain) =>
          openRead(chain) ? { data: [row("r2", { asker_staff_id: ME }), row("r3")] } : { data: [row("r1", { state: "done" })] },
        "request_recipients.select": { data: [recipient("r1"), recipient("r2", { staff_id: "staff-other", name: "Anil Rao", label: null }), recipient("r3")] },
      },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() });
    expect(list.map((r) => [r.id, r.state, r.side, r.recipient?.name])).toEqual([
      ["r2", "open", "asker", "Anil Rao"],
      ["r3", "open", "recipient", "Ritu Sharma"],
      ["r1", "done", "recipient", "Ritu Sharma"],
    ]);
    const recipients = db.callsFor("request_recipients");
    expect(recipients).toContainEqual(expect.objectContaining({ method: "in", args: ["request_id", ["r2", "r3", "r1"]] }));
    expect(recipients).toContainEqual(expect.objectContaining({ method: "eq", args: ["current", true] }));
  });

  it("reads nothing for no schools, and only open ones when asked", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: [] } } });
    expect(await readRequests(db as never, [], { staffId: ME, childIds: new Set() })).toEqual([]);
    expect(db.calls).toEqual([]);
    await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() }, { openOnly: true });
    expect(db.callsFor("requests")).toContainEqual(expect.objectContaining({ method: "eq", args: ["state", "open"] }));
    expect(db.callsFor("requests").some((c) => c.method === "neq")).toBe(false);
    expect(db.callsFor("request_recipients")).toEqual([]);
  });

  it("reads the open ones apart from the closed ones, so a busy school's closed ones never push an old open one out (#949)", async () => {
    // A busy office: 3 open conversations older than 200 closed ones. Read newest first in one go, the 3
    // would fall outside the 200; read apart, they are all there, and so are the 200 newest closed ones.
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": (chain) =>
          openRead(chain)
            ? { data: ["o1", "o2", "o3"].map((id) => row(id, { last_message_at: "2026-10-01T04:00:00Z" })) }
            : { data: Array.from({ length: REQUEST_LIST_LIMIT }, (_, i) => row(`c${i}`, { state: "done" })) },
        "request_recipients.select": { data: [] },
      },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() });
    expect(list.slice(0, 3).map((r) => [r.id, r.state])).toEqual([
      ["o1", "open"],
      ["o2", "open"],
      ["o3", "open"],
    ]);
    expect(list).toHaveLength(REQUEST_LIST_LIMIT + 3);
    const requests = db.callsFor("requests");
    expect(requests.filter((c) => c.method === "limit").map((c) => c.args[0])).toEqual([REQUEST_LIST_LIMIT, REQUEST_LIST_LIMIT]);
    expect(requests).toContainEqual(expect.objectContaining({ method: "neq", args: ["state", "open"] }));
    // 203 conversations: their recipients are asked for in batches, never more than IDS_PER_READ ids in one address.
    const batches = db.callsFor("request_recipients").filter((c) => c.method === "in").map((c) => (c.args[1] as string[]).length);
    expect(batches).toEqual([IDS_PER_READ, IDS_PER_READ, IDS_PER_READ, IDS_PER_READ, 3]);
  });

  it("reads every open conversation, however many, a page at a time by id, and lists them newest first (#960)", async () => {
    // A school that let 450 messages pile up: o000 is the oldest, o449 the newest.
    const open = Array.from({ length: 450 }, (_, i) => {
      const n = String(i).padStart(3, "0");
      return row(`o${n}`, { last_message_at: new Date(Date.UTC(2026, 9, 1) + i * 60_000).toISOString() });
    });
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        // As the database pages them: by id, after the last id of the page before, at most `limit` rows.
        "requests.select": (chain) => {
          if (!openRead(chain)) return { data: [] };
          const after = chain.find((c) => c.method === "gt")?.args[1] as string | undefined;
          const limit = chain.find((c) => c.method === "limit")!.args[0] as number;
          return { data: open.filter((r) => after === undefined || r.id > after).slice(0, limit) };
        },
        "request_recipients.select": { data: [] },
      },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() }, { openOnly: true });
    expect(list).toHaveLength(450);
    expect(list[0]!.id).toBe("o449");
    expect(list[449]!.id).toBe("o000");
    const reads = db.callsFor("requests");
    expect(reads.filter((c) => c.method === "order").map((c) => c.args[0])).toEqual(["id", "id", "id"]);
    expect(reads.filter((c) => c.method === "gt").map((c) => c.args)).toEqual([
      ["id", "o199"],
      ["id", "o399"],
    ]);
  });

  it("throws when a later page of the open ones fails, never a list cut short", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": (chain) =>
          chain.some((c) => c.method === "gt")
            ? { data: null, error: { message: "page two failed" } }
            : { data: openRead(chain) ? Array.from({ length: REQUEST_LIST_LIMIT }, (_, i) => row(`o${String(i).padStart(3, "0")}`)) : [] },
        "request_recipients.select": { data: [] },
      },
    });
    await expect(readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() })).rejects.toThrow(/page two failed/);
  });

  it("shows once, closed, a conversation that closed between the two reads", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": (chain) => (openRead(chain) ? { data: [row("r1"), row("r2")] } : { data: [row("r2", { state: "done" })] }),
        "request_recipients.select": { data: [] },
      },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() });
    expect(list.map((r) => [r.id, r.state])).toEqual([
      ["r1", "open"],
      ["r2", "done"],
    ]);
  });

  // 20261223150000: Anita Rao's account was handed on to Kavita Rao at 10:30 on 22 December 2026 (held_since); Anita had
  // asked Finance "November 2026 salary not received" about her own pay on 21 December.
  it("lists the salary question the account asked before it was handed on to Kavita as the recipient's, the admin reading it where Finance does, and her own of 23 December as hers", async () => {
    const db = createMockSupabase({
      user: { id: "u-admin" },
      responses: {
        "requests.select": (chain) =>
          openRead(chain)
            ? {
                data: [
                  row("anitas", { asker_staff_id: ME, about_pay: true, title: "November 2026 salary not received", sent_at: "2026-12-21T04:00:00Z" }),
                  row("kavitas", { asker_staff_id: ME, about_pay: true, title: "December 2026 salary not received", sent_at: "2026-12-23T04:00:00Z" }),
                ],
              }
            : { data: [] },
        "request_recipients.select": { data: [recipient("anitas", { kind: "department", staff_id: null, name: "Finance" }), recipient("kavitas", { kind: "department", staff_id: null, name: "Finance" })] },
        "staff.select": { data: { held_since: "2026-12-22T05:00:00Z" } },
      },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() });
    expect(list.map((r) => [r.id, r.side])).toEqual([
      ["anitas", "recipient"],
      ["kavitas", "asker"],
    ]);
    expect(db.callsFor("staff")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", ME] }));
  });

  // 20261223150000: the hand-over of 9 November closed Tarun Sen's open one-to-one with Anita Rao; seven quiet days
  // closed another on 17 November, the day after its last day, with Rahat's other line.
  it("reads Rahat's line on a conversation the admin account's hand-over closed, so the news can say so, and none for seven quiet days", async () => {
    const line = "Anita Rao no longer looks after the admin account, so Rahat closed this. Kavita Rao looks after it from today: write to them if this still needs the admin.";
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": (chain) =>
          openRead(chain)
            ? { data: [] }
            : {
                data: [
                  row("r1", { state: "expired", closed_side: "rahat", closed_at: "2026-11-09T06:00:00Z" }),
                  row("r2", { state: "expired", closed_side: "rahat", closed_at: "2026-11-16T19:00:00Z" }),
                ],
              },
        "request_recipients.select": { data: [recipient("r1"), recipient("r2")] },
        "request_messages.select": { data: [{ request_id: "r1", body: line }] },
      },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() });
    expect(list.map((r) => [r.id, r.handedOnLine])).toEqual([
      ["r1", line],
      ["r2", null],
    ]);
    // Asked about both: the day a conversation closed cannot tell the hand-over from seven quiet days, as late work
    // stays open past its last day (part 64's second review of #1571), so only the line read answers, and r2 has none.
    const messages = db.callsFor("request_messages");
    expect(messages).toContainEqual(expect.objectContaining({ method: "in", args: ["request_id", ["r1", "r2"]] }));
    expect(messages).toContainEqual(expect.objectContaining({ method: "eq", args: ["line", "handed_on"] }));
  });

  // Part 64's second review of #1571: late work stays open past its last day (requests_upkeep() never closes it), so
  // the day it closed cannot tell the hand-over from seven quiet days; only Rahat's line can.
  it("reads Rahat's line on Tarun Sen's late request the hand-over closed after its last day: he asked Anita Rao on 1 December for the sports day lists by 7 December, its last day was 12 December, and the account was handed on to Kavita Rao on 26 December", async () => {
    const line = "Anita Rao no longer looks after the admin account, so Rahat closed this. Kavita Rao looks after it from today: write to them if this still needs the admin.";
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": (chain) =>
          openRead(chain)
            ? { data: [] }
            : {
                data: [
                  row("r3", {
                    title: "Sports day lists",
                    sent_at: "2026-12-01T04:00:00Z",
                    sent_on: "2026-12-01",
                    needed_by: "2026-12-07",
                    expires_on: "2026-12-12",
                    state: "expired",
                    closed_side: "rahat",
                    closed_at: "2026-12-26T06:00:00Z",
                  }),
                ],
              },
        "request_recipients.select": { data: [recipient("r3")] },
        "request_messages.select": { data: [{ request_id: "r3", body: line }] },
      },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() });
    expect(list.map((r) => [r.id, r.handedOnLine])).toEqual([["r3", line]]);
    expect(db.callsFor("request_messages")).toContainEqual(expect.objectContaining({ method: "in", args: ["request_id", ["r3"]] }));
  });

  it("reads no line when nothing Rahat closed could be the hand-over's", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": (chain) => (openRead(chain) ? { data: [row("r2")] } : { data: [row("r1", { state: "done", closed_side: "rahat", closed_at: "2026-11-09T06:00:00Z" })] }),
        "request_recipients.select": { data: [recipient("r1"), recipient("r2")] },
      },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() });
    expect(list.map((r) => r.handedOnLine)).toEqual([null, null]);
    expect(db.callsFor("request_messages")).toEqual([]);
  });

  it("throws on a failed read, never an empty list", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: null, error: { message: "boom" } } } });
    await expect(readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() })).rejects.toThrow(/boom/);
  });
});

describe("reading the conversations about one record (R6)", () => {
  const me = { staffId: ME, childIds: new Set<string>() };

  it("finds a child's by the child the request is about, with the current recipient beside each, open ones first", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": { data: [row("r1", { state: "declined", about_student_id: CHILD }), row("r2", { about_student_id: CHILD })] },
        "request_recipients.select": { data: [recipient("r1"), recipient("r2")] },
      },
    });
    const list = await readRequestsAbout(db as never, SCHOOL, me, { studentId: CHILD });
    expect(list.map((r) => [r.id, r.state])).toEqual([
      ["r2", "open"],
      ["r1", "declined"],
    ]);
    const requests = db.callsFor("requests");
    expect(requests).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(requests).toContainEqual(expect.objectContaining({ method: "eq", args: ["about_student_id", CHILD] }));
    expect(requests).toContainEqual(expect.objectContaining({ method: "order", args: ["last_message_at", { ascending: false }] }));
  });

  it("finds a register day's by the Section and the day, or by one of its children that day", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: [] } } });
    expect(await readRequestsAbout(db as never, SCHOOL, me, { sectionId: "sec-1", on: "2026-11-09", studentIds: ["c1", "c2"] })).toEqual([]);
    const requests = db.callsFor("requests");
    expect(requests).toContainEqual(expect.objectContaining({ method: "eq", args: ["about_on", "2026-11-09"] }));
    expect(requests).toContainEqual(expect.objectContaining({ method: "or", args: ["about_section_id.eq.sec-1,about_student_id.in.(c1,c2)"] }));
    // Nothing found reads no recipients.
    expect(db.callsFor("request_recipients")).toEqual([]);
  });

  it("asks only for the Section when nobody is on the register that day", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: [] } } });
    await readRequestsAbout(db as never, SCHOOL, me, { sectionId: "sec-1", on: "2026-11-09", studentIds: [] });
    const requests = db.callsFor("requests");
    expect(requests).toContainEqual(expect.objectContaining({ method: "eq", args: ["about_section_id", "sec-1"] }));
    expect(requests.some((c) => c.method === "or")).toBe(false);
  });

  it("throws on a failed read, never an empty list", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: null, error: { message: "boom" } } } });
    await expect(readRequestsAbout(db as never, SCHOOL, me, { studentId: CHILD })).rejects.toThrow(/boom/);
  });
});

describe("reading one conversation", () => {
  it("gives its messages in order, Rahat's lines among them", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": { data: row("r1") },
        "request_recipients.select": { data: recipient("r1", { accepted_at: "2026-11-09T05:00:00Z" }) },
        "request_messages.select": {
          data: [
            { id: "m1", side: "asker", author_name: "Meera Iyer", author_user_id: "u-meera", body: "Can you take 3-A's register?", choice: null, drafted: false, line: null, sent_at: "2026-11-09T04:00:00Z" },
            { id: "m2", side: "rahat", author_name: null, author_user_id: null, body: "The register for that day was taken, so Rahat closed this.", choice: null, drafted: false, line: "closed_by_record", sent_at: "2026-11-09T06:00:00Z" },
          ],
        },
      },
    });
    const conversation = await readConversation(db as never, "r1", { staffId: ME, childIds: new Set() });
    expect(conversation?.request.recipient).toMatchObject({ accepted: true, name: "Ritu Sharma" });
    expect(conversation?.messages.map((m) => [m.side, m.line])).toEqual([
      ["asker", null],
      ["rahat", "closed_by_record"],
    ]);
    expect(db.callsFor("request_messages")).toContainEqual(expect.objectContaining({ method: "order", args: ["sent_at", { ascending: true }] }));
  });

  // 20261223150000: Anita's account was handed on to Kavita at 10:30 on 22 December 2026; it keeps its sign-in.
  it("never labels the person before's messages as Kavita's own: on an admin account handed on to her, a message written before the hand-over keeps its writer's name, one after it is hers", async () => {
    const db = createMockSupabase({
      user: { id: "u-admin" },
      responses: {
        "requests.select": { data: row("r1") },
        "request_recipients.select": { data: recipient("r1") },
        "staff.select": { data: { held_since: "2026-12-22T05:00:00Z" } },
        "request_messages.select": {
          data: [
            { id: "m1", side: "asker", author_name: "Anita Rao", author_user_id: "u-admin", body: "My November salary has not reached my account.", choice: null, drafted: false, line: null, sent_at: "2026-12-21T04:00:00Z" },
            { id: "m2", side: "asker", author_name: "Kavita Rao", author_user_id: "u-admin", body: "Following up on this.", choice: null, drafted: false, line: null, sent_at: "2026-12-22T06:00:00Z" },
          ],
        },
      },
    });
    const conversation = await readConversation(db as never, "r1", { staffId: ME, childIds: new Set() });
    expect(conversation?.messages.map((m) => authorOf(m, "u-admin", conversation.request))).toEqual(["Anita Rao", MESSAGES_WORDS.conversation.you]);
  });

  it("opens the salary question the account asked before it was handed on to Kavita as the recipient's, so she gets no asker's buttons on Anita's own pay", async () => {
    const db = createMockSupabase({
      user: { id: "u-admin" },
      responses: {
        "requests.select": { data: row("anitas", { asker_staff_id: ME, about_pay: true, title: "November 2026 salary not received", sent_at: "2026-12-21T04:00:00Z" }) },
        "request_recipients.select": { data: recipient("anitas", { kind: "department", staff_id: null, name: "Finance" }) },
        "staff.select": { data: { held_since: "2026-12-22T05:00:00Z" } },
        "request_messages.select": { data: [] },
      },
    });
    expect((await readConversation(db as never, "anitas", { staffId: ME, childIds: new Set() }))?.request.side).toBe("recipient");
  });

  it("gives the hand-over's line, when the hand-over closed it, for the news about it", async () => {
    const line = "Anita Rao no longer looks after the admin account, so Rahat closed this. Kavita Rao looks after it from today: write to them if this still needs the admin.";
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": { data: row("r1", { state: "expired", closed_side: "rahat", closed_at: "2026-11-09T06:00:00Z" }) },
        "request_recipients.select": { data: recipient("r1") },
        "request_messages.select": {
          data: [
            { id: "m1", side: "asker", author_name: "Meera Iyer", author_user_id: "u-meera", body: "Can you take 3-A's register?", choice: null, drafted: false, line: null, sent_at: "2026-11-09T04:00:00Z" },
            { id: "m2", side: "rahat", author_name: null, author_user_id: null, body: line, choice: null, drafted: false, line: "handed_on", sent_at: "2026-11-09T06:00:00Z" },
          ],
        },
      },
    });
    expect((await readConversation(db as never, "r1", { staffId: ME, childIds: new Set() }))?.request.handedOnLine).toBe(line);
  });

  it("answers null for a conversation the person may not read", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: null } } });
    expect(await readConversation(db as never, "r1", { staffId: ME, childIds: new Set() })).toBeNull();
  });
});

describe("a substitution request read after its day (#753)", () => {
  afterEach(() => vi.useRealTimers());

  // Mrs Rao (teacher; Class teacher of 4-A) asked Mr Khan on 9 November to take 4-A's attendance that day; nobody took it.
  const asked = row("r1", { kind: "task", title: "Take 4-A's attendance today", about_on: "2026-11-09", needed_by: "2026-11-09", closes_by: "register" });

  it("reads by its day on 10 November, in the list and opened, so it is not mistaken for today's", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T04:30:00Z"));
    const db = createMockSupabase({
      user: { id: "u" },
      responses: { "requests.select": { data: [asked] }, "request_recipients.select": { data: [recipient("r1")] }, "request_messages.select": { data: [] } },
    });
    const list = await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() });
    expect(list.length).toBeGreaterThan(0);
    expect(new Set(list.map((r) => r.title))).toEqual(new Set(["Take 4-A's attendance on Monday, 9 November 2026"]));
    const one = createMockSupabase({
      user: { id: "u" },
      responses: { "requests.select": { data: asked }, "request_recipients.select": { data: recipient("r1") }, "request_messages.select": { data: [] } },
    });
    expect((await readConversation(one as never, "r1", { staffId: ME, childIds: new Set() }))?.request.title).toBe("Take 4-A's attendance on Monday, 9 November 2026");
  });

  it("still says today on 9 November itself", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-09T10:00:00Z"));
    const db = createMockSupabase({
      user: { id: "u" },
      responses: { "requests.select": { data: asked }, "request_recipients.select": { data: recipient("r1") }, "request_messages.select": { data: [] } },
    });
    expect((await readConversation(db as never, "r1", { staffId: ME, childIds: new Set() }))?.request.title).toBe("Take 4-A's attendance today");
  });
});

describe("the address book", () => {
  it("asks request_people() for the side and the child, in its order", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "rpc.request_people": {
          data: [
            { kind: "staff", staff_id: "t1", student_id: null, name: "Ritu Sharma", label: "Class teacher of 3-A", via: "class_teacher", via_section_id: "sec", via_teaching_group_id: null, sort_order: 1 },
            { kind: "office", staff_id: null, student_id: null, name: "The office", label: null, via: "office", via_section_id: null, via_teaching_group_id: null, sort_order: 3 },
          ],
        },
      },
    });
    const people = await readRequestPeople(db as never, SCHOOL, "parent", CHILD);
    expect(people.map((p) => [p.kind, p.name, p.label])).toEqual([
      ["staff", "Ritu Sharma", "Class teacher of 3-A"],
      ["office", "The office", null],
    ]);
    expect(db.callsFor("rpc.request_people")[0]?.args[0]).toEqual({ s: SCHOOL, p_side: "parent", p_student: CHILD });
    await readRequestPeople(db as never, SCHOOL, "staff", null);
    expect(db.callsFor("rpc.request_people")[1]?.args[0]).toEqual({ s: SCHOOL, p_side: "staff" });
  });
});

describe("the departments in the address book", () => {
  it("asks request_departments() for the school and offers each as one to write to, with what it is for", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "rpc.request_departments": {
          data: [
            { department_id: "d-fin", name: "Finance", purpose: "Fees, payslips and accounts", sort_order: 20 },
            { department_id: "d-med", name: "Medical", purpose: null, sort_order: 30 },
          ],
        },
      },
    });
    const departments = await readRequestDepartments(db as never, SCHOOL);
    expect(departments.map((d) => [d.kind, d.departmentId, d.name, d.label, d.staffId])).toEqual([
      ["department", "d-fin", "Finance", "Fees, payslips and accounts", null],
      ["department", "d-med", "Medical", null, null],
    ]);
    expect(db.callsFor("rpc.request_departments")[0]?.args[0]).toEqual({ s: SCHOOL });
  });

  it("puts the departments right after the office, or before the first plain colleague when no office is offered", () => {
    const p = (kind: RequestPerson["kind"], name: string, sortOrder: number): RequestPerson => ({
      kind,
      staffId: kind === "staff" ? name : null,
      studentId: null,
      departmentId: kind === "department" ? name : null,
      name,
      label: null,
      via: kind,
      sortOrder,
    });
    const teacher = p("staff", "Ritu", 1);
    const office = p("office", "The office", 3);
    const colleague = p("staff", "Arjun", 4);
    const finance = p("department", "Finance", 3);
    expect(withDepartments([teacher, office, colleague], [finance]).map((x) => x.name)).toEqual(["Ritu", "The office", "Finance", "Arjun"]);
    expect(withDepartments([teacher, colleague], [finance]).map((x) => x.name)).toEqual(["Ritu", "Finance", "Arjun"]);
    expect(withDepartments([teacher], [finance]).map((x) => x.name)).toEqual(["Ritu", "Finance"]);
    expect(withDepartments([teacher, office], []).map((x) => x.name)).toEqual(["Ritu", "The office"]);
  });

  it("reads the departments a member of staff is in today, by their place's days, naming the Office the office", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "department_members.select": {
          data: [
            // Head from 1 November, with no end.
            { department_id: "d-fin", valid_to: null, is_head: true, head_from: "2026-11-01", head_to: null, departments: { name: "Finance", built_in_key: null, sort_order: 20, is_on: true }, staff: { joined_on: "2026-04-01", left_on: null } },
            // A headship that ended yesterday.
            { department_id: "d-off", valid_to: null, is_head: true, head_from: "2026-04-01", head_to: "2026-11-20", departments: { name: "Front desk", built_in_key: "office", sort_order: 10, is_on: true }, staff: { joined_on: null, left_on: null } },
            // Switched off: kept, for what reached it before, but not switched on.
            { department_id: "d-med", valid_to: null, is_head: false, head_from: null, head_to: null, departments: { name: "Medical", built_in_key: null, sort_order: 30, is_on: false }, staff: { joined_on: null, left_on: "2026-11-21" } },
          ],
        },
      },
    });
    const mine = await readMyDepartments(db as never, SCHOOL, ME, "2026-11-21");
    expect([...mine.entries()]).toEqual([
      ["d-off", { name: "the office", on: true, head: false }],
      ["d-fin", { name: "Finance", on: true, head: true }],
      ["d-med", { name: "Medical", on: false, head: false }],
    ]);
    const asked = db.callsFor("department_members").map((c) => [c.method, ...c.args]);
    expect(asked).toContainEqual(["eq", "staff_id", ME]);
    expect(asked).toContainEqual(["lte", "valid_from", "2026-11-21"]);
    expect(asked).toContainEqual(["or", "valid_to.is.null,valid_to.gte.2026-11-21"]);
  });

  it("counts no department for someone who hasn't joined yet or has left, as the database doesn't", async () => {
    const place = (staff: { joined_on: string | null; left_on: string | null }) => ({
      department_id: "d-fin",
      valid_to: null,
      is_head: false,
      head_from: null,
      head_to: null,
      departments: { name: "Finance", built_in_key: null, sort_order: 20, is_on: true },
      staff,
    });
    for (const staff of [
      { joined_on: "2026-11-28", left_on: null },
      { joined_on: null, left_on: "2026-11-20" },
    ]) {
      const db = createMockSupabase({ user: { id: "u" }, responses: { "department_members.select": { data: [place(staff)] } } });
      expect((await readMyDepartments(db as never, SCHOOL, ME, "2026-11-21")).size).toBe(0);
    }
  });

  it("reads who is in a department today and on Rahat, for Hand to, by name", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "department_members.select": {
          data: [
            { staff_id: "s-rao", staff: { full_name: "Sunita Rao", user_id: "u-rao", joined_on: null, left_on: null } },
            { staff_id: "s-arun", staff: { full_name: " Arun Verma ", user_id: "u-arun", joined_on: "2026-04-01", left_on: "2026-11-21" } },
            { staff_id: "s-driver", staff: { full_name: "Ramesh", user_id: null, joined_on: null, left_on: null } },
            { staff_id: "s-new", staff: { full_name: "Neha Joshi", user_id: "u-new", joined_on: "2026-11-28", left_on: null } },
            { staff_id: "s-gone", staff: { full_name: "Kiran Das", user_id: "u-gone", joined_on: null, left_on: "2026-11-20" } },
          ],
        },
      },
    });
    expect(await readDepartmentPeopleToday(db as never, SCHOOL, "d-fin", "2026-11-21")).toEqual([
      { staffId: "s-arun", userId: "u-arun", name: "Arun Verma" },
      { staffId: "s-rao", userId: "u-rao", name: "Sunita Rao" },
    ]);
    const asked = db.callsFor("department_members").map((c) => [c.method, ...c.args]);
    expect(asked).toContainEqual(["eq", "department_id", "d-fin"]);
    expect(asked).toContainEqual(["lte", "valid_from", "2026-11-21"]);
    expect(asked).toContainEqual(["or", "valid_to.is.null,valid_to.gte.2026-11-21"]);
  });

  it("asks the database whom Hand to may offer on a request, so a salary question offers only those who look after salaries (audit F-129)", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "rpc.request_hand_to_today": { data: ["s-kapoor", "s-iyer"] } } });
    expect([...(await readHandToToday(db as never, "r-pay"))]).toEqual(["s-kapoor", "s-iyer"]);
    expect(db.callsFor("rpc.request_hand_to_today")[0]?.args[0]).toEqual({ p_request_id: "r-pay" });
    const failed = createMockSupabase({ user: { id: "u" }, responses: { "rpc.request_hand_to_today": { data: null, error: { message: "boom" } } } });
    await expect(readHandToToday(failed as never, "r-pay")).rejects.toThrow();
  });

  it("finds the sign-ins of a child's parents who said the child is theirs, as hand_request() does", async () => {
    const link = (user: string | null, over: Record<string, string | null> = {}) => ({
      confirmed_at: "2026-07-05T10:00:00Z",
      confirmed_by: user,
      denied_at: null,
      denied_by: null,
      guardians: { user_id: user },
      ...over,
    });
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "student_guardians.select": {
          data: [
            link("u-mother"),
            link("u-father", { confirmed_at: null, confirmed_by: null }),
            link("u-aunt", { confirmed_by: "u-office" }),
            link("u-uncle", { denied_at: "2026-07-06T10:00:00Z", denied_by: "u-uncle" }),
            link(null),
          ],
        },
      },
    });
    expect([...(await readConfirmedParentUsers(db as never, SCHOOL, "child-1"))]).toEqual(["u-mother"]);
    const asked = db.callsFor("student_guardians").map((c) => [c.method, ...c.args]);
    expect(asked).toContainEqual(["eq", "student_id", "child-1"]);
    expect(asked).toContainEqual(["eq", "school_id", SCHOOL]);
  });
});
