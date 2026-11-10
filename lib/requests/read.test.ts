import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readConversation, readRequestPeople, readRequests, sideOf } from "./read";

/**
 * Reading a person's conversations through their own client: which side they
 * are on, the current recipient beside each, open ones first, and a failed
 * read thrown rather than shown as an empty list. Who reads what is the
 * database's, proven in the tenant-isolation suite.
 */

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

describe("reading the list", () => {
  it("puts the current recipient beside each, open ones first, then the newest", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": { data: [row("r1", { state: "done" }), row("r2", { asker_staff_id: ME }), row("r3")] },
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
    expect(recipients).toContainEqual(expect.objectContaining({ method: "in", args: ["request_id", ["r1", "r2", "r3"]] }));
    expect(recipients).toContainEqual(expect.objectContaining({ method: "eq", args: ["current", true] }));
  });

  it("reads nothing for no schools, and only open ones when asked", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: [] } } });
    expect(await readRequests(db as never, [], { staffId: ME, childIds: new Set() })).toEqual([]);
    expect(db.calls).toEqual([]);
    await readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() }, { openOnly: true });
    expect(db.callsFor("requests")).toContainEqual(expect.objectContaining({ method: "eq", args: ["state", "open"] }));
    expect(db.callsFor("request_recipients")).toEqual([]);
  });

  it("throws on a failed read, never an empty list", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: null, error: { message: "boom" } } } });
    await expect(readRequests(db as never, [SCHOOL], { staffId: ME, childIds: new Set() })).rejects.toThrow(/boom/);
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

  it("answers null for a conversation the person may not read", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "requests.select": { data: null } } });
    expect(await readConversation(db as never, "r1", { staffId: ME, childIds: new Set() })).toBeNull();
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
