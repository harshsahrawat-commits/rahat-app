import { describe, expect, it } from "vitest";
import { marksChange, marksSummary } from "./marks";
import { ParentNote } from "./parent-diary";
import { ParentMessage, parentMessageSummary } from "./parent-messages";
import { registerChange, registerSummary } from "./register";
import { MessageDraft, ReplyDraft, messageSummary, messageTitle, replyTitle } from "./requests";
import { TellParent } from "./tell-parent";

/**
 * A child's name reaches a card as the school recorded it (students.full_name,
 * which has no length limit), so no card refuses a long one (#1413): a card
 * that can't be approved means the family is never told, or a register or
 * marks sheet can't be saved for a whole Section.
 */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LONG = `Aarav ${"Mehta".repeat(49)}`;

describe("a child whose recorded name is over 200 characters", () => {
  it("has a name over 200 characters", () => {
    expect(LONG.length).toBeGreaterThan(200);
  });

  it("can be told about on Mrs Sharma's Tell the parent card", () => {
    const card = { telling: uid(1), child: { id: uid(2), name: LONG }, note: "Aarav finds fractions hard.", words: "Aarav finds fractions hard." };
    expect(TellParent.safeParse(card).success).toBe(true);
  });

  it("can be marked on the register card for 3-A", () => {
    const card = { sectionId: uid(40), section: "3-A", day: "2026-11-04", marks: [{ studentId: uid(2), name: LONG, rollNo: "1", status: "absent", was: null }] };
    expect(registerChange.schema.safeParse(card).success).toBe(true);
  });

  it("can be given a mark on the marks card for Unit Test 2", () => {
    const card = { testId: uid(3), test: "Unit Test 2", group: "Mathematics, 3-A", outOf: 25, marks: [{ studentId: uid(2), name: LONG, rollNo: "1", mark: "18", was: null }] };
    expect(marksChange.schema.safeParse(card).success).toBe(true);
  });

  it("can be named on a parent's diary note and a parent's message to the school", () => {
    expect(ParentNote.safeParse({ words: "Fees are due on Friday", kind: "note", child: { id: uid(2), name: LONG } }).success).toBe(true);
    const message = { toKind: "staff", toStaffId: uid(4), to: "Meera Iyer", toLabel: "Hindi teacher of 4-A", child: { id: uid(2), name: LONG }, body: "Which chapters are in next week's Hindi test?" };
    expect(ParentMessage.safeParse(message).success).toBe(true);
  });

  it("can be written to as a family on Mrs Sharma's message card, and replied to in that family's conversation", () => {
    const message = {
      toKind: "family", toStaffId: null, to: `${LONG}'s parents`, toLabel: null, kind: "task", title: "Water bottle",
      body: "Aarav left his water bottle in class.", aboutStudentId: uid(2), aboutName: LONG, neededBy: null,
    };
    expect(MessageDraft.safeParse(message).success).toBe(true);
    expect(ReplyDraft.safeParse({ requestId: uid(5), to: `${LONG}'s parents`, title: "Water bottle", body: "Thank you." }).success).toBe(true);
  });

  it("keeps a card's title within the 200 characters a card holds", () => {
    expect(messageTitle({ toKind: "family", to: `${LONG}'s parents` }).length).toBeLessThanOrEqual(200);
    expect(replyTitle(`${LONG}'s parents`).length).toBeLessThanOrEqual(200);
    expect(messageTitle({ toKind: "staff", to: "Ritu Sharma" })).toBe("Send this to Ritu Sharma?");
  });

  it("still keeps each line of What Rahat did for you within 300 characters", () => {
    expect(registerSummary("3-A", "2026-11-04", [{ name: LONG, status: "absent" }]).length).toBeLessThanOrEqual(300);
    expect(marksSummary("Unit Test 2", "Mathematics, 3-A", [{ name: LONG, mark: "18" }]).length).toBeLessThanOrEqual(300);
    expect(parentMessageSummary({ toKind: "staff", to: "Meera Iyer", child: { id: uid(2), name: LONG } }).length).toBeLessThanOrEqual(300);
    expect(messageSummary({ toKind: "family", to: `${LONG}'s parents`, title: "Water bottle" }).length).toBeLessThanOrEqual(300);
  });
});
