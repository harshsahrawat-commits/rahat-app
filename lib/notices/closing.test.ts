// Closing a family's overdue deadline item (should-have a46; docs/communication.md,
// decision 11: "after the deadline it shows Overdue until done or closed by the
// sender"). Who may close and when is the database's (notice_may_close(),
// supabase/rls.integration.test.ts); these are the page's words and its one rule
// of its own: Close shows only while a family is still waiting.
import { describe, expect, it } from "vitest";
import { CLOSE_REFUSALS, CLOSE_WORDS, offersClose, replyState, showsTheirReply } from "./closing";

describe("Close on the sender's page of an overdue family deadline item", () => {
  it("shows when the database says Mrs Rao may close it and 4 families haven't done it", () => {
    expect(offersClose(true, 4)).toBe(true);
  });

  it("doesn't show once every family has done it, or when the database says she may not", () => {
    expect(offersClose(true, 0)).toBe(false);
    expect(offersClose(false, 4)).toBe(false);
  });

  it("asks first, naming how many families will no longer be asked", () => {
    expect(CLOSE_WORDS.ask(4)).toMatch(/^Close it now\? The 4 families who haven't done it will no longer see it in "Waiting for you"/);
    expect(CLOSE_WORDS.ask(1)).toMatch(/^Close it now\? The family who hasn't done it will no longer see it/);
  });

  it("says who closed it and when, on the sender's page and on the family's", () => {
    expect(CLOSE_WORDS.closedByYou("20 Dec 2026")).toBe("You closed it on 20 Dec 2026. The families who hadn't done it are no longer asked.");
    expect(CLOSE_WORDS.closed("Mrs Rao", "20 Dec 2026")).toBe("Closed by Mrs Rao on 20 Dec 2026. The families who hadn't done it are no longer asked.");
    expect(CLOSE_WORDS.family("Mrs Rao", "20 Dec 2026")).toBe("Closed by Mrs Rao on 20 Dec 2026. It no longer needs anything from you.");
  });

  it("keeps its buttons to one or two words", () => {
    for (const label of [CLOSE_WORDS.button, CLOSE_WORDS.confirm, CLOSE_WORDS.keep]) {
      expect(label.split(/\s+/).length).toBeLessThanOrEqual(2);
    }
  });

  it("Mrs Rao closed her notice asking Aarav's parents to reply, with no reply in: her page and her Notices list no longer say a reply is awaited, as for a withdrawn notice", () => {
    // Sent on Monday 14 December, due the 15th: replies would stay open until the 21st. Closed on the 16th.
    const asked = { asksReply: true, replies: 0, reply: null, sentAt: "2026-12-14T05:00:00Z", dueOn: "2026-12-15", withdrawnAt: null, closedAt: null };
    expect(showsTheirReply(asked)).toBe(true);
    expect(replyState(asked, "2026-12-16")).toBe("noReplyYet");
    // The last day to reply, as reply_to_notice() takes it, is still open.
    expect(replyState(asked, "2026-12-21")).toBe("noReplyYet");
    expect(replyState(asked, "2026-12-22")).toBe("noReply");

    const closed = { ...asked, closedAt: "2026-12-16T05:00:00Z" };
    expect(showsTheirReply(closed)).toBe(false);
    expect(replyState(closed, "2026-12-16")).toBeNull();
    expect(replyState(closed, "2026-12-22")).toBeNull();
    const withdrawn = { ...asked, withdrawnAt: "2026-12-16T05:00:00Z" };
    expect(showsTheirReply(withdrawn)).toBe(false);
    expect(replyState(withdrawn, "2026-12-16")).toBeNull();
  });

  it("a reply that came before Mrs Rao closed the notice stays shown on her page and her Notices list", () => {
    const replied = {
      asksReply: true,
      replies: 1,
      reply: { text: "Aarav will come.", at: "2026-12-15T05:00:00Z" },
      sentAt: "2026-12-14T05:00:00Z",
      dueOn: "2026-12-15",
      withdrawnAt: null,
      closedAt: "2026-12-16T05:00:00Z",
    };
    expect(showsTheirReply(replied)).toBe(true);
    expect(replyState(replied, "2026-12-16")).toBe("replied");
  });

  it("asks nothing about replies of a notice that never asked for one", () => {
    const plain = { asksReply: false, replies: 0, reply: null, sentAt: "2026-12-14T05:00:00Z", dueOn: "2026-12-15", withdrawnAt: null, closedAt: null };
    expect(showsTheirReply(plain)).toBe(false);
    expect(replyState(plain, "2026-12-16")).toBeNull();
  });

  it("puts each of the database's refusals into words", () => {
    expect(CLOSE_REFUSALS.notice_not_yours).toBe(CLOSE_WORDS.errors.notYours);
    expect(CLOSE_REFUSALS.notice_withdrawn).toBe(CLOSE_WORDS.errors.withdrawn);
    expect(CLOSE_REFUSALS.notice_closed).toBe(CLOSE_WORDS.errors.already);
    expect(CLOSE_REFUSALS.notice_no_deadline).toBe(CLOSE_WORDS.errors.noDeadline);
    expect(CLOSE_REFUSALS.notice_not_overdue).toBe(CLOSE_WORDS.errors.notOverdue);
  });
});
