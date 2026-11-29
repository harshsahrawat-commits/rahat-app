import { describe, expect, it } from "vitest";
import { cleanAskedBy, nextEmail, providerId, replyAddress, replyDomain } from "./case-email";

// What the next email of questions to one person holds (A9), from the case's rows.

const P = "p-1";
const person = (over = {}) => ({ id: P, email: "verma@school.test", stopped_at: null, removed_at: null, ...over });
const q = (id: string, over = {}) => ({
  id, person_id: P, body: `Question ${id}?`, via: "email", approved_at: "2026-11-28T02:00:00Z", sent_at: null, withdrawn_at: null, answered_by_source_id: null, added_at: `2026-11-27T0${id.length}:00:00Z`, ...over,
});
const email = (id: string, over = {}) => ({ id, person_id: P, first: true, asked_by: "Mrs Rao, the principal", sent_at: "2026-11-27T03:00:00Z", failed_at: null, added_at: "2026-11-27T03:00:00Z", ...over });

describe("nextEmail", () => {
  it("carries the person's approved questions still to ask by email, oldest first, three at most", () => {
    const questions = [
      q("aaaa"), q("a"), q("aa"), q("aaa"),
      q("x1", { approved_at: null }), q("x2", { via: "in_person" }), q("x3", { sent_at: "2026-11-27T03:00:00Z" }),
      q("x4", { withdrawn_at: "2026-11-27T03:00:00Z" }), q("x5", { answered_by_source_id: "s" }), q("x6", { person_id: "other" }),
    ];
    const out = nextEmail({ personId: P, people: [person()], questions, emails: [], links: [] });
    expect(out).toEqual({ ok: true, first: true, askedBy: "", questions: [{ id: "a", body: "Question a?" }, { id: "aa", body: "Question aa?" }, { id: "aaa", body: "Question aaa?" }] });
  });

  it("leaves out a question waiting in an email not yet sent, and is first until a first email did not fail", () => {
    const base = { personId: P, people: [person()], questions: [q("a"), q("aa")] };
    const waiting = nextEmail({ ...base, emails: [email("e1", { sent_at: null })], links: [{ email_id: "e1", question_id: "a" }] });
    expect(waiting).toMatchObject({ ok: true, first: false, questions: [{ id: "aa" }] });
    const afterFailed = nextEmail({ ...base, emails: [email("e1", { sent_at: null, failed_at: "2026-11-27T03:00:00Z" })], links: [{ email_id: "e1", question_id: "a" }] });
    expect(afterFailed).toMatchObject({ ok: true, first: true, askedBy: "Mrs Rao, the principal", questions: [{ id: "a" }, { id: "aa" }] });
  });

  it("says why there is nothing to send", () => {
    const rows = { questions: [q("a")], emails: [], links: [] };
    expect(nextEmail({ personId: "nobody", people: [person()], ...rows })).toEqual({ ok: false, reason: "gone" });
    expect(nextEmail({ personId: P, people: [person({ removed_at: "x" })], ...rows })).toEqual({ ok: false, reason: "gone" });
    expect(nextEmail({ personId: P, people: [person({ stopped_at: "x" })], ...rows })).toEqual({ ok: false, reason: "stopped" });
    expect(nextEmail({ personId: P, people: [person({ email: null })], ...rows })).toEqual({ ok: false, reason: "no_address" });
    expect(nextEmail({ personId: P, people: [person()], questions: [], emails: [], links: [] })).toEqual({ ok: false, reason: "nothing" });
  });
});

describe("the reply address and what is kept", () => {
  it("takes a plain receiving domain only", () => {
    expect(replyDomain({ RAHAT_REPLY_DOMAIN: " Reply.Userahat.com " })).toBe("reply.userahat.com");
    for (const bad of [undefined, "", "userahat", "a@b.com", "https://reply.userahat.com", "reply.userahat.com/x", "-a.com"]) {
      expect(replyDomain({ RAHAT_REPLY_DOMAIN: bad }), String(bad)).toBeNull();
    }
    expect(replyAddress("ab12", "reply.userahat.com")).toBe("reply+ab12@reply.userahat.com");
  });

  it("keeps who asked on one line, and a provider id only in the shape the database takes", () => {
    expect(cleanAskedBy("  Mrs  Kapoor,\nthe principal ")).toBe("Mrs Kapoor, the principal");
    expect(cleanAskedBy("   ")).toBeNull();
    expect(cleanAskedBy("x".repeat(301))).toBeNull();
    expect(cleanAskedBy(3)).toBeNull();
    expect(providerId("49a3999c-0ce1-4ea6-ab68-afcd6dc2e794")).toBe("49a3999c-0ce1-4ea6-ab68-afcd6dc2e794");
    expect(providerId("has space")).toBeNull();
    expect(providerId(null)).toBeNull();
  });
});
