import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import {
  CARD_JOURNEY_WORDS,
  mayType,
  maySend,
  readCardStates,
  sendBackCard,
  sendCards,
  typedFieldsIn,
  typeOnCard,
  withTyped,
  type CardState,
} from "./card-journey";
import type { CardRecords } from "./fill";
import { hpcLayoutBody } from "./hpc";

/**
 * Typing on a Section's report cards and sending them to the principal
 * (pull request 11, part b), with the database mocked: which places a layout
 * offers for typing, the typed words filling the card, where each child's
 * card stands, and each write going through its database function with a
 * refusal in words. Who may type and send is the database's, proven in the
 * tenant-isolation suite.
 */

type Db = Parameters<typeof readCardStates>[0];

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const TERM = "11111111-0000-4000-8000-000000000001";
const SECTION = "bbbbbbbb-0000-4000-8000-000000000001";
const AARAV = "22222222-0000-4000-8000-000000000001";
const DIYA = "22222222-0000-4000-8000-000000000002";
const ZOYA = "22222222-0000-4000-8000-000000000003";
const PRINCIPAL = "33333333-0000-4000-8000-000000000001";
const TEACHER = "33333333-0000-4000-8000-000000000002";
const e = CARD_JOURNEY_WORDS.errors;

const refused = (hint: string, code = "23514") => ({ data: null, error: { code, hint, message: "refused" } });
const db = (responses: MockResponses = {}) => createMockSupabase({ user: { id: "x" }, responses });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("typedFieldsIn and withTyped", () => {
  it("offers the typed places a layout has, once each, in page order", () => {
    expect(typedFieldsIn(hpcLayoutBody("middle"))).toEqual(["words.child", "words.parent", "words.result"]);
    const chip = (key: string) => ({ type: "field", attrs: { key, label: key } });
    const body = { type: "doc", content: [{ type: "paragraph", content: [chip("words.result"), chip("child.name"), chip("words.result"), chip("words.class_teacher")] }] };
    expect(typedFieldsIn(body)).toEqual(["words.result"]);
    expect(typedFieldsIn({ type: "doc", content: [] })).toEqual([]);
  });

  it("puts what was typed in its places, and leaves the rest of the card as it was", () => {
    const records: CardRecords = {
      values: { "child.name": "Aarav", "words.class_teacher": "Asks good questions.", "words.child": null, "words.parent": null, "words.result": null },
      lists: { subjects: [], assessments: [], areas: [] },
    };
    const filled = withTyped(records, { "words.child": "I like reading.", "words.result": "Promoted to Class 7" });
    expect(filled.values).toEqual({
      "child.name": "Aarav",
      "words.class_teacher": "Asks good questions.",
      "words.child": "I like reading.",
      "words.parent": null,
      "words.result": "Promoted to Class 7",
    });
    expect(records.values["words.child"]).toBeNull();
  });
});

describe("readCardStates", () => {
  it("gives each child what is typed on their card and where it stands, and the rest nothing", async () => {
    const mock = db({
      "report_card_entries.select": {
        data: [
          { id: "e1", student_id: AARAV, field: "words.child", body: "I like reading." },
          { id: "e2", student_id: AARAV, field: "words.parent", body: "Thank you." },
          { id: "e3", student_id: DIYA, field: "words.result", body: "Promoted" },
        ],
      },
      "report_card_requests.select": {
        data: [
          { id: "q1", student_id: AARAV, status: "waiting", note: "All checked", sent_by: TEACHER, sent_at: "2026-11-03T09:00:00Z", reply: null, replied_by: null, replied_at: null },
          {
            id: "q2",
            student_id: DIYA,
            status: "sent_back",
            note: null,
            sent_by: null,
            sent_at: "2026-11-02T09:00:00Z",
            reply: "Add the child's words",
            replied_by: PRINCIPAL,
            replied_at: "2026-11-03T10:00:00Z",
          },
        ],
      },
      "staff.select": {
        data: [
          { user_id: PRINCIPAL, full_name: "Anita Rao", email: null },
          { user_id: TEACHER, full_name: "Meena Iyer", email: null },
        ],
      },
    });
    const states = await readCardStates(mock as unknown as Db, SCHOOL, TERM, [AARAV, DIYA, ZOYA, AARAV]);
    expect(states.get(AARAV)).toEqual({
      typed: { "words.child": "I like reading.", "words.parent": "Thank you." },
      request: { id: "q1", status: "waiting", note: "All checked", sentByName: "Meena Iyer", reply: null, repliedByName: null, at: "2026-11-03T09:00:00Z" },
    });
    expect(states.get(DIYA)).toEqual({
      typed: { "words.result": "Promoted" },
      request: {
        id: "q2",
        status: "sent_back",
        note: null,
        sentByName: "The Class teacher",
        reply: "Add the child's words",
        repliedByName: "Anita Rao",
        at: "2026-11-03T10:00:00Z",
      },
    });
    expect(states.get(ZOYA)).toEqual({ typed: {}, request: null });
    for (const table of ["report_card_entries", "report_card_requests"]) {
      const calls = mock.callsFor(table);
      expect(calls.some((c) => c.method === "eq" && c.args[0] === "term_id" && c.args[1] === TERM), table).toBe(true);
      expect(calls.some((c) => c.method === "in" && c.args[0] === "student_id"), table).toBe(true);
      expect(calls.some((c) => c.method === "range" && c.args[0] === 0 && c.args[1] === 999), table).toBe(true);
    }
  });

  it("reads nothing for no children, and throws when a read fails", async () => {
    const mock = db();
    expect((await readCardStates(mock as unknown as Db, SCHOOL, TERM, [])).size).toBe(0);
    expect(mock.callsFor("report_card_entries")).toHaveLength(0);
    await expect(
      readCardStates(db({ "report_card_requests.select": { data: null, error: { message: "boom" } } }) as unknown as Db, SCHOOL, TERM, [AARAV]),
    ).rejects.toThrow();
  });

  it("lets a card be sent and typed on only while it is not with the principal or issued", () => {
    const at = (status: "waiting" | "sent_back" | "issued"): CardState => ({
      typed: {},
      request: { id: "q", status, note: null, sentByName: "Meena Iyer", reply: null, repliedByName: null, at: "2026-11-03T09:00:00Z" },
    });
    for (const fn of [maySend, mayType]) {
      expect(fn(undefined)).toBe(true);
      expect(fn({ typed: {}, request: null })).toBe(true);
      expect(fn(at("sent_back"))).toBe(true);
      expect(fn(at("waiting"))).toBe(false);
      expect(fn(at("issued"))).toBe(false);
    }
  });
});

describe("typeOnCard", () => {
  it("saves only the places given, each trimmed, an empty one sent to be cleared", async () => {
    const mock = db();
    expect(await typeOnCard(mock as unknown as Db, { studentId: AARAV, termId: TERM, typed: { "words.result": " Promoted ", "words.child": "   " } })).toEqual({
      ok: true,
      value: undefined,
    });
    expect(mock.callsFor("rpc.write_report_card_entry").map((c) => c.args[0])).toEqual([
      { p_student: AARAV, p_term: TERM, p_field: "words.child", p_body: "" },
      { p_student: AARAV, p_term: TERM, p_field: "words.result", p_body: "Promoted" },
    ]);
  });

  it("refuses too long a place before asking the database, and puts the database's refusals into words", async () => {
    const mock = db();
    expect(await typeOnCard(mock as unknown as Db, { studentId: AARAV, termId: TERM, typed: { "words.child": "x".repeat(2001) } })).toEqual({
      ok: false,
      error: e.body,
    });
    expect(mock.callsFor("rpc.write_report_card_entry")).toHaveLength(0);
    for (const [hint, words] of [
      ["report_card_waiting", e.waiting],
      ["report_card_not_yours", e.notYours],
      ["report_card_term", e.term],
      ["report_card_field", e.field],
      ["something_new", e.tryAgain],
    ] as const) {
      const refusing = db({ "rpc.write_report_card_entry": refused(hint) });
      expect(await typeOnCard(refusing as unknown as Db, { studentId: AARAV, termId: TERM, typed: { "words.child": "Hi" } }), hint).toEqual({
        ok: false,
        error: words,
      });
    }
  });
});

describe("sendCards", () => {
  it("sends each child once with the note, and answers how many went", async () => {
    const mock = db({ "rpc.send_report_cards": { data: 2 } });
    expect(await sendCards(mock as unknown as Db, { sectionId: SECTION, termId: TERM, studentIds: [AARAV, DIYA, AARAV], note: " All checked " })).toEqual({
      ok: true,
      value: 2,
    });
    expect(mock.callsFor("rpc.send_report_cards")[0]!.args[0]).toEqual({ p_section: SECTION, p_term: TERM, p_students: [AARAV, DIYA], p_note: "All checked" });
  });

  it("leaves an empty note out, sends nothing for no cards, and refuses a long note itself", async () => {
    const mock = db({ "rpc.send_report_cards": { data: 1 } });
    await sendCards(mock as unknown as Db, { sectionId: SECTION, termId: TERM, studentIds: [AARAV], note: "  " });
    expect(mock.callsFor("rpc.send_report_cards")[0]!.args[0]).toEqual({ p_section: SECTION, p_term: TERM, p_students: [AARAV] });
    const none = db();
    expect(await sendCards(none as unknown as Db, { sectionId: SECTION, termId: TERM, studentIds: [], note: null })).toEqual({ ok: false, error: e.nothing });
    expect(await sendCards(none as unknown as Db, { sectionId: SECTION, termId: TERM, studentIds: [AARAV], note: "n".repeat(1001) })).toEqual({
      ok: false,
      error: e.note,
    });
    expect(none.callsFor("rpc.send_report_cards")).toHaveLength(0);
  });

  it("puts the database's refusals into words", async () => {
    for (const [hint, words] of [
      ["documents_not_class_teacher", e.notClassTeacher],
      ["report_card_not_in_section", e.notInSection],
      ["report_card_term", e.term],
      ["report_card_note", e.note],
    ] as const) {
      const refusing = db({ "rpc.send_report_cards": refused(hint, "42501") });
      expect(await sendCards(refusing as unknown as Db, { sectionId: SECTION, termId: TERM, studentIds: [AARAV], note: null }), hint).toEqual({
        ok: false,
        error: words,
      });
    }
  });
});

describe("sendBackCard", () => {
  const REQUEST = "44444444-0000-4000-8000-000000000001";

  it("sends the card back with the note, trimmed", async () => {
    const mock = db();
    expect(await sendBackCard(mock as unknown as Db, { requestId: REQUEST, reply: " Add the child's words " })).toEqual({ ok: true, value: undefined });
    expect(mock.callsFor("rpc.send_back_report_card")[0]!.args[0]).toEqual({ p_request: REQUEST, p_reply: "Add the child's words" });
  });

  it("needs a note no longer than a note may be, before asking the database", async () => {
    const mock = db();
    for (const reply of ["", "   ", "n".repeat(1001), 7]) {
      expect(await sendBackCard(mock as unknown as Db, { requestId: REQUEST, reply }), String(reply)).toEqual({ ok: false, error: e.reply });
    }
    expect(mock.callsFor("rpc.send_back_report_card")).toHaveLength(0);
  });

  it("puts the database's refusals into words", async () => {
    for (const [hint, words] of [
      ["report_card_gone", e.gone],
      ["report_card_reply", e.reply],
      ["something_new", e.tryAgain],
    ] as const) {
      const refusing = db({ "rpc.send_back_report_card": refused(hint) });
      expect(await sendBackCard(refusing as unknown as Db, { requestId: REQUEST, reply: "Fix it" }), hint).toEqual({ ok: false, error: words });
    }
  });
});
