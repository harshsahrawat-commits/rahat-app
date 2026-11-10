import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { keepStandingAnswer } from "./standing-keep";

/**
 * Keeping a typed answer as a standing answer (R13): what is read through
 * the person's own client, what is written with the secret key, and when
 * nothing is. Which answer qualifies is lib/requests/standing.test.ts's;
 * that only Rahat's server writes the rows and only their author reads them
 * is the tenant-isolation suite's.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-0000000000cc";
const AT = { schoolId: SCHOOL, requestId: REQUEST, messageId: "a" };

const REQUEST_ROW = { school_id: SCHOOL, asker_kind: "family", kind: "question" };
const CLASS_TEACHER = { kind: "staff", via: "class_teacher", via_section_id: "sec", via_teaching_group_id: null };
const MESSAGES = [
  { id: "q", side: "asker", body: "Which chapters are in Friday's Hindi test?", choice: null, drafted: false, sent_at: "2026-11-10T04:00:00Z", author_staff_id: null, author_name: "Aarav's family" },
  { id: "a", side: "recipient", body: "Chapters 4 to 7.", choice: null, drafted: false, sent_at: "2026-11-10T05:00:00Z", author_staff_id: "st", author_name: "Ritu Sharma" },
];

function clients(db: MockResponses = {}, admin: MockResponses = {}) {
  return {
    db: createMockSupabase({
      user: { id: "u" },
      responses: {
        "requests.select": { data: REQUEST_ROW },
        "request_recipients.select": { data: CLASS_TEACHER },
        "request_messages.select": { data: MESSAGES },
        "school_settings.select": { data: [] },
        ...db,
      },
    }),
    admin: createMockSupabase({ user: null, responses: { "request_standing_answers.select": { data: [] }, ...admin } }),
  };
}

describe("keeping a standing answer", () => {
  it("writes the question, the answer, its author and the Section's parents, for the school's 36 hours, with the secret key", async () => {
    const { db, admin } = clients();
    expect(await keepStandingAnswer(db as never, admin as never, AT)).toBe("kept");
    const insert = admin.callsFor("request_standing_answers").find((c) => c.method === "insert");
    expect(insert?.args[0]).toEqual({
      school_id: SCHOOL,
      request_id: REQUEST,
      message_id: "a",
      author_staff_id: "st",
      author_name: "Ritu Sharma",
      audience: "section",
      section_id: "sec",
      teaching_group_id: null,
      question: "Which chapters are in Friday's Hindi test?",
      answer: "Chapters 4 to 7.",
      answered_at: "2026-11-10T05:00:00Z",
      until_at: "2026-11-11T17:00:00.000Z",
    });
    // Nothing is written through the person's own client.
    expect(db.callsFor("request_standing_answers")).toEqual([]);
  });

  it("keeps a subject teacher's answer for the teaching group's parents, for the hours the school chose", async () => {
    const { db, admin } = clients({
      "request_recipients.select": { data: { kind: "staff", via: "subject_teacher", via_section_id: null, via_teaching_group_id: "grp" } },
      "school_settings.select": { data: [{ key: "standing_answer_hours", value: 12 }] },
    });
    expect(await keepStandingAnswer(db as never, admin as never, AT)).toBe("kept");
    const insert = admin.callsFor("request_standing_answers").find((c) => c.method === "insert");
    expect(insert?.args[0]).toMatchObject({ audience: "group", section_id: null, teaching_group_id: "grp", until_at: "2026-11-10T17:00:00.000Z" });
  });

  it("writes nothing for a question to the office, nor when the school keeps none, nor twice for one message", async () => {
    const office = clients({ "request_recipients.select": { data: { kind: "office", via: "office", via_section_id: null, via_teaching_group_id: null } } });
    expect(await keepStandingAnswer(office.db as never, office.admin as never, AT)).toBe("not_a_standing_answer");
    expect(office.admin.callsFor("request_standing_answers")).toEqual([]);

    const none = clients({ "school_settings.select": { data: [{ key: "standing_answer_hours", value: 0 }] } });
    expect(await keepStandingAnswer(none.db as never, none.admin as never, AT)).toBe("school_keeps_none");
    expect(none.admin.callsFor("request_standing_answers")).toEqual([]);

    const twice = clients({}, { "request_standing_answers.select": { data: [{ id: "kept" }] } });
    expect(await keepStandingAnswer(twice.db as never, twice.admin as never, AT)).toBe("already_kept");
    expect(twice.admin.callsFor("request_standing_answers").some((c) => c.method === "insert")).toBe(false);
  });

  it("writes nothing for another school's conversation, or one the person can't read", async () => {
    const other = clients({ "requests.select": { data: { ...REQUEST_ROW, school_id: "00000000-0000-4000-8000-000000000002" } } });
    expect(await keepStandingAnswer(other.db as never, other.admin as never, AT)).toBe("not_a_standing_answer");
    const hidden = clients({ "requests.select": { data: null } });
    expect(await keepStandingAnswer(hidden.db as never, hidden.admin as never, AT)).toBe("not_a_standing_answer");
    expect([...other.admin.callsFor("request_standing_answers"), ...hidden.admin.callsFor("request_standing_answers")]).toEqual([]);
  });

  it("throws when the row can't be written, for the reply action to log", async () => {
    const { db, admin } = clients({}, { "request_standing_answers.insert": { error: { message: "permission denied" } } });
    await expect(keepStandingAnswer(db as never, admin as never, AT)).rejects.toThrow("couldn't keep the standing answer: permission denied");
  });
});
