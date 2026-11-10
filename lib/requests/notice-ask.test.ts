import { describe, expect, it } from "vitest";
import { REQUEST_LIMITS } from "./compose";
import { noticeAskHref, packNoticeAsk, unpackNoticeAsk } from "./notice-ask";

/** "Ask in Messages" on a notice to one child's parents (requests, R10's second part). */

const CHILD = "0b7c2e9a-2f0e-4c3a-9a51-6a2f1d3c4b5e";
const NOW = Date.UTC(2026, 10, 11, 4, 30);
const TODAY = "2026-11-11";
const ask = { childId: CHILD, title: "Sign the diary", body: "Please sign Aarav's diary tonight.", dueOn: "2026-11-13" };

describe("Ask in Messages from a notice", () => {
  it("opens New message about the child, marked as coming from a notice", () => {
    expect(noticeAskHref("dev-school", CHILD)).toBe(`/dev-school/messages/new?child=${CHILD}&from=notice`);
  });

  it("carries the words typed on the notice to New message, with the deadline as the needed-by day", () => {
    const raw = packNoticeAsk(ask, NOW);
    expect(unpackNoticeAsk(raw, CHILD, NOW + 2000, TODAY)).toEqual({
      title: "Sign the diary",
      body: "Please sign Aarav's diary tonight.",
      neededBy: "2026-11-13",
    });
    expect(unpackNoticeAsk(raw, CHILD.toUpperCase(), NOW, TODAY)?.title).toBe("Sign the diary");
  });

  it("carries nothing for another child, a stale or broken handover, or nothing typed", () => {
    const raw = packNoticeAsk(ask, NOW);
    expect(unpackNoticeAsk(raw, "11111111-2222-4333-8444-555555555555", NOW, TODAY)).toBeNull();
    expect(unpackNoticeAsk(raw, CHILD, NOW + 11 * 60 * 1000, TODAY)).toBeNull();
    expect(unpackNoticeAsk(raw, CHILD, NOW - 1000, TODAY)).toBeNull();
    expect(unpackNoticeAsk(null, CHILD, NOW, TODAY)).toBeNull();
    expect(unpackNoticeAsk("{not json", CHILD, NOW, TODAY)).toBeNull();
    expect(unpackNoticeAsk("null", CHILD, NOW, TODAY)).toBeNull();
    expect(unpackNoticeAsk(packNoticeAsk({ childId: CHILD, title: " ", body: "", dueOn: "" }, NOW), CHILD, NOW, TODAY)).toBeNull();
  });

  it("keeps the words within a request's limits, the title on one line, and drops a deadline that has passed", () => {
    const raw = packNoticeAsk({ childId: CHILD, title: `Trip\n  ${"x".repeat(200)}`, body: "y".repeat(6000), dueOn: "2026-11-10" }, NOW);
    const carried = unpackNoticeAsk(raw, CHILD, NOW, TODAY)!;
    expect(carried.title.length).toBe(REQUEST_LIMITS.title);
    expect(carried.title.startsWith("Trip x")).toBe(true);
    expect(carried.title.endsWith("…")).toBe(true);
    expect(carried.body.length).toBe(REQUEST_LIMITS.body);
    expect(carried.neededBy).toBe("");
    expect(unpackNoticeAsk(packNoticeAsk({ ...ask, dueOn: "2026-02-30" }, NOW), CHILD, NOW, TODAY)?.neededBy).toBe("");
  });
});
