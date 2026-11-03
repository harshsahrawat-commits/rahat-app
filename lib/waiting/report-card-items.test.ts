import { describe, expect, it } from "vitest";
import { cardsSentBackItem, cardsToIssueItem, REPORT_CARD_ITEM_COPY } from "./report-card-items";

/**
 * Report cards in Waiting for you (pull request 11, part b): one card per
 * Section and term for whoever issues them, opening the Section's cards, and
 * one for the Class teacher when cards came back, opening the first of them.
 */

const SECTION = "bbbbbbbb-0000-4000-8000-000000000001";
const TERM = "11111111-0000-4000-8000-000000000001";
const CHILD = "22222222-0000-4000-8000-000000000001";

describe("cardsToIssueItem", () => {
  it("says how many of a class's cards wait, the term, who sent them and their note, and opens the class's cards", () => {
    const item = cardsToIssueItem("sunrise", {
      sectionId: SECTION,
      label: "4-A",
      termId: TERM,
      termName: "Term II",
      count: 3,
      note: "All checked",
      sentByName: "Meena Iyer",
      firstSentAt: "2026-11-02T20:00:00Z",
    });
    expect(item).toEqual({
      key: `report-cards:${SECTION}:${TERM}`,
      what: "Report cards for 4-A: 3 to issue",
      detail: "Term II · Sent by Meena Iyer · “All checked”",
      dueOn: null,
      // 2 November 20:00 UTC is 3 November in India.
      arrivedOn: "2026-11-03",
      arrived: "Sent",
      urgent: false,
      href: `/sunrise/report-cards/${SECTION}?term=${TERM}`,
      action: REPORT_CARD_ITEM_COPY.openAndIssue,
    });
  });

  it("leaves out an empty note and cuts a long one short", () => {
    const base = { sectionId: SECTION, label: "4-A", termId: TERM, termName: "Term II", count: 1, sentByName: "Meena Iyer", firstSentAt: "2026-11-03T09:00:00Z" };
    expect(cardsToIssueItem("sunrise", { ...base, note: null }).detail).toBe("Term II · Sent by Meena Iyer");
    const long = cardsToIssueItem("sunrise", { ...base, note: "x".repeat(300) }).detail!;
    expect(long.length).toBeLessThan(160);
    expect(long.endsWith("…”")).toBe(true);
  });
});

describe("cardsSentBackItem", () => {
  it("tells the Class teacher how many came back, with the principal's note, and opens the first of them", () => {
    const item = cardsSentBackItem("sunrise", {
      sectionId: SECTION,
      label: "4-A",
      termId: TERM,
      termName: "Term II",
      count: 1,
      reply: "Add the child's words",
      repliedByName: "Anita Rao",
      lastRepliedAt: "2026-11-03T10:00:00Z",
      firstChildId: CHILD,
    });
    expect(item).toEqual({
      key: `report-cards:${SECTION}:${TERM}:sent-back`,
      what: "Sent back: 1 report card for 4-A",
      detail: "Term II · Anita Rao: “Add the child's words”",
      dueOn: null,
      arrivedOn: "2026-11-03",
      arrived: "Sent back",
      urgent: false,
      href: `/sunrise/your-class/report-cards?section=${SECTION}&term=${TERM}&child=${CHILD}`,
      action: REPORT_CARD_ITEM_COPY.open,
    });
    expect(REPORT_CARD_ITEM_COPY.sentBack("4-A", 2)).toBe("Sent back: 2 report cards for 4-A");
  });
});
