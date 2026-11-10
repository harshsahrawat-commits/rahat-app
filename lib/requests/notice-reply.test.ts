import { describe, expect, it } from "vitest";
import { REQUEST_LIMITS } from "./compose";
import { noticeReplyHref, offersReply, replyTitle } from "./notice-reply";

/** "Reply to <sender>" on a notice to staff (requests, R10; docs/communication-plan.md, decision 19). */

const reached = { for_me: true, sent_by_me: false, withdrawn_at: null, sender_staff_id: "staff-iyer" };

describe("Reply to the sender of a notice", () => {
  it("is offered on a notice that reached the person from another member of staff, while it stands", () => {
    expect(offersReply(reached)).toBe(true);
    expect(offersReply({ ...reached, for_me: false })).toBe(false);
    expect(offersReply({ ...reached, sent_by_me: true })).toBe(false);
    expect(offersReply({ ...reached, withdrawn_at: "2026-11-10T05:00:00Z" })).toBe(false);
    expect(offersReply({ ...reached, sender_staff_id: null })).toBe(false);
  });

  it("opens New message for that notice, titled after it, within a title's length", () => {
    expect(noticeReplyHref("dev-school", "n-1")).toBe("/dev-school/messages/new?notice=n-1");
    expect(replyTitle(" PT-2 marks in by Friday ")).toBe("Re: PT-2 marks in by Friday");
    const long = replyTitle("x".repeat(200));
    expect(long.length).toBe(REQUEST_LIMITS.title);
    expect(long.endsWith("…")).toBe(true);
  });
});
