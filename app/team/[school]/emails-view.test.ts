import { describe, expect, it } from "vitest";
import { EMAIL_COPY, emailsView } from "./emails-view";

// Who has questions to send by email this morning, and how their last email went (A9).

const person = (id: string, over = {}) => ({ id, full_name: `Person ${id}`, email: `${id}@school.test`, stopped_at: null, removed_at: null, ...over });
const q = (id: string, personId: string, over = {}) => ({
  id, person_id: personId, body: `Q ${id}?`, via: "email", approved_at: null, sent_at: null, withdrawn_at: null, answered_by_source_id: null, added_at: "2026-11-27T04:00:00Z", ...over,
});

describe("emailsView", () => {
  it("lists people with a question still to ask by email, or already written to, with what the next email holds and how the last went", () => {
    const view = emailsView({
      people: [person("a"), person("b"), person("c"), person("d", { removed_at: "x" }), person("e")],
      questions: [
        q("1", "a", { approved_at: "2026-11-28T02:00:00Z" }), q("2", "b"), q("3", "c", { via: "in_person" }), q("4", "d"),
        q("5", "c", { sent_at: "2026-11-27T05:00:00Z" }),
      ],
      emails: [
        { id: "e1", person_id: "a", first: true, asked_by: "Mrs Rao", sent_at: "2026-11-27T05:00:00Z", failed_at: null, added_at: "2026-11-27T05:00:00Z" },
        { id: "e2", person_id: "a", first: false, asked_by: null, sent_at: null, failed_at: "2026-11-28T05:00:00Z", added_at: "2026-11-28T05:00:00Z" },
        { id: "e3", person_id: "e", first: true, asked_by: "Mrs Rao", sent_at: "2026-11-28T06:00:00Z", failed_at: null, added_at: "2026-11-28T06:00:00Z" },
      ],
      links: [],
    });
    expect(view.map((v) => v.personId)).toEqual(["a", "b", "e"]);
    expect(view[0]).toMatchObject({ title: EMAIL_COPY.sendTitle("Person a"), next: { ok: true, first: false, askedBy: "Mrs Rao", questions: [{ id: "1" }] } });
    expect(view[0]!.last).toBe(EMAIL_COPY.failedOn("28 Nov 2026"));
    // Mr b's question is not approved yet: nothing to send, said plainly.
    expect(view[1]).toMatchObject({ next: { ok: false, reason: "nothing" }, last: null, waiting: true });
    // Ms e's only question has just gone: she stays, saying the email went, with nothing more to send.
    expect(view[2]).toMatchObject({ next: { ok: false, reason: "nothing" }, last: EMAIL_COPY.sentOn("28 Nov 2026"), waiting: false });
  });
});
