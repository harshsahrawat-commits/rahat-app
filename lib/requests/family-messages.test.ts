import { describe, expect, it } from "vitest";
import {
  askLinks,
  chosenPerson,
  conversationHref,
  FAMILY_TITLE_MAX,
  familyActions,
  familyAuthor,
  familyWithWhom,
  isFamilyTurn,
  newMessageHref,
  quickReplies,
  requestChild,
  sentTo,
  titleFrom,
  type FamilyMessage,
} from "./family-messages";
import type { RequestPerson, RequestRecipient, RequestSummary } from "./read";

/** The parents' Messages pages: with whom, whose turn, the one-tap answers, the title from the first line, and the child's page's "Ask" buttons. */

const TODAY = "2026-11-10";
const CHILD = "child-aarav";

const recipient = (over: Partial<RequestRecipient> = {}): RequestRecipient => ({
  kind: "staff",
  staffId: "staff-ritu",
  studentId: null,
  name: "Ritu Sharma",
  label: "Class teacher of 3-A",
  departmentId: null,
  claimedBy: null,
  handedAt: null,
  accepted: false,
  acceptedBy: null,
  firstReplyAt: null,
  reachedAt: "2026-11-09T04:00:00Z",
  ...over,
});

/** A question the family asked Ritu Sharma about Aarav. */
const asked = (over: Partial<RequestSummary> = {}): RequestSummary => ({
  id: "r1",
  schoolId: "s1",
  kind: "question",
  title: "Hindi test chapters",
  state: "open",
  side: "asker",
  askerKind: "family",
  askerName: "Sunita Mehta",
  askerStaffId: null,
  askerStudentId: CHILD,
  recipient: recipient(),
  aboutStudentId: CHILD,
  aboutSectionId: null,
  aboutOn: null,
  closesBy: null,
  neededBy: null,
  sentAt: "2026-11-09T04:00:00Z",
  sentOn: "2026-11-09",
  lastMessageAt: "2026-11-09T04:00:00Z",
  lastMessageSide: "asker",
  expiresOn: "2026-11-16",
  closedAt: null,
  closedSide: null,
  closedBy: null,
  declineReason: null,
  declineWords: null,
  handedOnLine: null,
  ...over,
});

/** A question Ritu Sharma sent Aarav's family. */
const fromSchool = (over: Partial<RequestSummary> = {}): RequestSummary =>
  asked({
    side: "recipient",
    askerKind: "staff",
    askerName: "Ritu Sharma",
    askerStaffId: "staff-ritu",
    askerStudentId: null,
    recipient: recipient({ kind: "family", staffId: null, studentId: CHILD, name: "Aarav Mehta's parents", label: null }),
    ...over,
  });

const message = (over: Partial<FamilyMessage> = {}): FamilyMessage => ({
  id: "m1",
  side: "asker",
  authorName: "Sunita Mehta",
  authorUserId: "u-sunita",
  body: "What chapters are in the Hindi test?",
  choice: null,
  drafted: false,
  line: null,
  sentAt: "2026-11-09T04:00:00Z",
  mine: true,
  ...over,
});

const person = (over: Partial<RequestPerson>): RequestPerson => ({
  kind: "staff",
  staffId: null,
  studentId: null,
  departmentId: null,
  name: "Someone",
  label: null,
  via: "person",
  sortOrder: 5,
  ...over,
});

describe("with whom, from the family's side", () => {
  it("names whom the family wrote to, or the school's writer", () => {
    expect(familyWithWhom(asked())).toBe("To Ritu Sharma, Class teacher of 3-A");
    expect(familyWithWhom(asked({ recipient: recipient({ kind: "office", staffId: null, name: "The office", label: null }) }))).toBe("To the office");
    expect(familyWithWhom(fromSchool())).toBe("From Ritu Sharma");
  });

  it("says whom it was sent to, the office in lower case inside the sentence", () => {
    expect(sentTo(asked())).toBe("Ritu Sharma, Class teacher of 3-A");
    expect(sentTo(asked({ recipient: recipient({ kind: "office", staffId: null, name: "The office", label: null }) }))).toBe("the office");
    expect(sentTo(asked({ recipient: recipient({ label: null }) }))).toBe("Ritu Sharma");
  });

  it("finds the child a conversation is about, or the family's child", () => {
    expect(requestChild(asked())).toBe(CHILD);
    expect(requestChild(fromSchool({ aboutStudentId: null }))).toBe(CHILD);
  });
});

describe("whose turn it is", () => {
  it("is the family's when the school wrote last, and never once it closed", () => {
    expect(isFamilyTurn(fromSchool(), TODAY)).toBe(true);
    expect(isFamilyTurn(fromSchool({ lastMessageSide: "recipient" }), TODAY)).toBe(false);
    expect(isFamilyTurn(asked({ lastMessageSide: "recipient" }), TODAY)).toBe(true);
    expect(isFamilyTurn(asked(), TODAY)).toBe(false);
    expect(isFamilyTurn(asked({ lastMessageSide: "recipient", state: "done" }), TODAY)).toBe(false);
  });
});

describe("the one-tap answers", () => {
  it("offers Yes, No and Thank you on the school's question while it is the family's turn", () => {
    expect(quickReplies(fromSchool()).map((q) => [q.code, q.label, q.body])).toEqual([
      ["yes", "Yes", "Yes."],
      ["no", "No", "No."],
      ["thanks", "Thank you", "Thank you."],
    ]);
    expect(quickReplies(fromSchool({ lastMessageSide: "recipient" }))).toEqual([]);
  });

  it("offers \"Thanks & close\", which also closes it, once the school answered the family's question", () => {
    expect(quickReplies(asked())).toEqual([]);
    expect(quickReplies(asked({ lastMessageSide: "recipient" }))).toEqual([{ code: "thanks_done", label: "Thanks & close", body: "Thank you.", closes: true }]);
  });

  it("offers none on something to do, which has its own buttons, nor on a closed conversation", () => {
    expect(quickReplies(fromSchool({ kind: "task" }))).toEqual([]);
    expect(quickReplies(fromSchool({ state: "expired" }))).toEqual([]);
  });

  it("writes codes the database takes", () => {
    for (const q of [...quickReplies(fromSchool()), ...quickReplies(asked({ lastMessageSide: "recipient" }))]) {
      expect(q.code).toMatch(/^[a-z][a-z_]{0,39}$/);
    }
  });
});

describe("what the family may press", () => {
  it("lets the family decline only something to do; a question they answer", () => {
    expect(familyActions(fromSchool())).toEqual({ reply: true, accept: false, done: true, decline: false, withdraw: false });
    expect(familyActions(fromSchool({ kind: "task" }))).toEqual({ reply: true, accept: true, done: true, decline: true, withdraw: false });
    expect(familyActions(asked())).toEqual({ reply: true, accept: false, done: true, decline: false, withdraw: true });
    expect(familyActions(asked({ state: "done" }))).toEqual({ reply: false, accept: false, done: false, decline: false, withdraw: false });
  });

  it("names this parent You, the other parent and the school by name, and Rahat's lines Rahat", () => {
    const r = asked();
    expect(familyAuthor(message(), r)).toBe("You");
    expect(familyAuthor(message({ mine: false, authorName: "Rakesh Mehta" }), r)).toBe("Rakesh Mehta");
    expect(familyAuthor(message({ side: "recipient", mine: false, authorName: null }), r)).toBe("Ritu Sharma");
    expect(familyAuthor(message({ side: "rahat", mine: false, authorName: null, line: "expired" }), r)).toBe("Rahat");
  });
});

describe("the title from the first line", () => {
  it("takes the first line with words, with single spaces", () => {
    expect(titleFrom("\n  What chapters   are in the test?\nThanks")).toBe("What chapters are in the test?");
  });

  it("cuts a long first line at a word, with an ellipsis, within the limit", () => {
    const long = "Could you please tell me which chapters of the Hindi textbook will come in next week's unit test for 3-A";
    const title = titleFrom(long);
    expect(title.endsWith("…")).toBe(true);
    expect(title.length).toBeLessThanOrEqual(FAMILY_TITLE_MAX);
    expect(long.startsWith(title.slice(0, -1))).toBe(true);
    expect(title.slice(0, -1).endsWith(" ")).toBe(false);
  });

  it("cuts a line with no spaces where it must", () => {
    expect(titleFrom("a".repeat(200))).toBe(`${"a".repeat(FAMILY_TITLE_MAX - 1)}…`);
  });

  it("is empty for an empty message", () => {
    expect(titleFrom("  \n ")).toBe("");
  });
});

describe("the child's page's Ask buttons", () => {
  const people = [
    person({ staffId: "co", name: "Anil Rao", label: "Co-Class teacher of 3-A", via: "class_teacher", sortOrder: 1 }),
    person({ staffId: "ct", name: "Ritu Sharma", label: "Class teacher of 3-A", via: "class_teacher", sortOrder: 1 }),
    person({ staffId: "hi", name: "Meena Nair", label: "Hindi teacher", via: "subject_teacher", sortOrder: 2 }),
    person({ kind: "office", name: "The office", via: "office", sortOrder: 3 }),
    person({ staffId: "pr", name: "Kavita Iyer", label: "Principal", sortOrder: 4 }),
  ];

  it("asks the Class teacher, not the co-Class teacher, and the office", () => {
    expect(askLinks(people)).toEqual([
      { label: "Ask Ritu Sharma", to: "staff:ct" },
      { label: "Ask office", to: "office" },
    ]);
  });

  it("falls back to a co-Class teacher, and leaves out whoever the school does not have", () => {
    expect(askLinks(people.filter((p) => p.staffId !== "ct"))).toEqual([
      { label: "Ask Anil Rao", to: "staff:co" },
      { label: "Ask office", to: "office" },
    ]);
    expect(askLinks(people.filter((p) => p.via !== "class_teacher" && p.kind !== "office"))).toEqual([]);
  });

  it("chooses the person an address names only when the address book offers them", () => {
    expect(chosenPerson(people, "staff:hi")?.name).toBe("Meena Nair");
    expect(chosenPerson(people, "office")?.kind).toBe("office");
    expect(chosenPerson(people, "staff:someone-else")).toBeNull();
    expect(chosenPerson(people, "family:" + CHILD)).toBeNull();
    expect(chosenPerson(people, null)).toBeNull();
  });

  it("builds the addresses it links to", () => {
    expect(newMessageHref(CHILD, "staff:ct")).toBe(`/parent/messages/new?child=${CHILD}&to=staff%3Act`);
    expect(newMessageHref(null)).toBe("/parent/messages/new");
    expect(conversationHref("r 1", true)).toBe("/parent/messages/r%201?sent=1");
  });
});
