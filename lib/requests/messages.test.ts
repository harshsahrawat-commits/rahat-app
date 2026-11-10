import { describe, expect, it } from "vitest";
import {
  acceptedLine,
  actionsFor,
  authorOf,
  closingLine,
  inView,
  isYourTurn,
  notTakenCount,
  officeLine,
  officeView,
  personValue,
  pickerMatches,
  PICKER_FIRST,
  withWhom,
  type PickerPerson,
} from "./messages";
import type { RequestMessage, RequestRecipient, RequestSummary } from "./read";

/** The staff Messages pages: the office's views, each row's words, what each side may press, and the picker. */

const TODAY = "2026-11-10";
const ME = "staff-me";

const recipient = (over: Partial<RequestRecipient> = {}): RequestRecipient => ({
  kind: "staff",
  staffId: ME,
  studentId: null,
  name: "Ritu Sharma",
  label: "Class teacher of 3-A",
  claimedBy: null,
  accepted: false,
  firstReplyAt: null,
  reachedAt: "2026-11-09T04:00:00Z",
  ...over,
});

const request = (over: Partial<RequestSummary> = {}): RequestSummary => ({
  id: "r1",
  schoolId: "s1",
  kind: "question",
  title: "Hindi test chapters",
  state: "open",
  side: "recipient",
  askerKind: "staff",
  askerName: "Meera Iyer",
  askerStaffId: "staff-meera",
  askerStudentId: null,
  recipient: recipient(),
  aboutStudentId: null,
  aboutSectionId: null,
  aboutOn: null,
  neededBy: null,
  closesBy: null,
  sentAt: "2026-11-09T04:00:00Z",
  sentOn: "2026-11-09",
  lastMessageAt: "2026-11-09T04:00:00Z",
  lastMessageSide: "asker",
  expiresOn: "2026-11-16",
  closedAt: null,
  closedSide: null,
  declineReason: null,
  declineWords: null,
  ...over,
});

const office = (claimedBy: string | null, over: Partial<RequestSummary> = {}) =>
  request({ askerKind: "family", askerName: "Anita Mehta", askerStaffId: null, askerStudentId: "child-1", recipient: recipient({ kind: "office", staffId: null, name: "The office", label: null, claimedBy }), ...over });

describe("the office's views", () => {
  it("reads the view from the address, and anything else is the whole list", () => {
    expect(officeView("not-taken")).toBe("not-taken");
    expect(officeView("mine")).toBe("mine");
    expect(officeView("all")).toBe("all");
    expect(officeView(["mine"])).toBe("all");
    expect(officeView("everything")).toBe("all");
    expect(officeView(undefined)).toBe("all");
  });

  it("shows the open office requests nobody took under Not taken, and the ones the clerk took under Mine", () => {
    const free = office(null, { id: "free" });
    const closedFree = office(null, { id: "closed", state: "expired" });
    const mine = office(ME, { id: "mine" });
    const theirs = office("staff-other", { id: "theirs" });
    const own = request({ id: "own" });
    const list = [free, closedFree, mine, theirs, own];
    expect(inView(list, "all", ME).map((r) => r.id)).toEqual(["free", "closed", "mine", "theirs", "own"]);
    expect(inView(list, "not-taken", ME).map((r) => r.id)).toEqual(["free"]);
    expect(inView(list, "mine", ME).map((r) => r.id)).toEqual(["mine"]);
    expect(notTakenCount(list)).toBe(1);
  });

  it("never counts the clerk's own request to the office as the office's", () => {
    const asked = office(null, { side: "asker", askerKind: "staff", askerStaffId: ME, askerStudentId: null });
    expect(inView([asked], "not-taken", ME)).toEqual([]);
    expect(officeLine(asked, ME, new Map())).toBeNull();
  });

  it("says who has an office request: nobody yet, you, or a colleague by name", () => {
    const names = new Map([["staff-other", "Sunita Rao"]]);
    expect(officeLine(office(null), ME, names)).toBe("Not taken yet");
    expect(officeLine(office(ME), ME, names)).toBe("Taken by you");
    expect(officeLine(office("staff-other"), ME, names)).toBe("Taken by Sunita Rao");
    expect(officeLine(office("staff-gone"), ME, names)).toBe("Taken by a colleague");
    expect(officeLine(office(null, { state: "expired" }), ME, names)).toBeNull();
    expect(officeLine(request(), ME, names)).toBeNull();
  });
});

describe("each row's words", () => {
  it("names the other side from where the person stands", () => {
    expect(withWhom(request())).toBe("From Meera Iyer");
    expect(withWhom(request({ side: "asker" }))).toBe("To Ritu Sharma, Class teacher of 3-A");
    expect(withWhom(request({ side: "asker", recipient: recipient({ label: null, name: "Arjun Nair" }) }))).toBe("To Arjun Nair");
    expect(withWhom(request({ side: "asker", recipient: recipient({ kind: "office", name: "The office", label: null }) }))).toBe("To the office");
    expect(withWhom(request({ side: "asker", recipient: recipient({ kind: "family", staffId: null, studentId: "c1", name: "Aarav Mehta's parents", label: null }) }))).toBe(
      "To Aarav Mehta's parents",
    );
    expect(withWhom(office(null))).toBe("From Anita Mehta, to the office");
  });

  it("marks a conversation that waits on the person, by the rule of Waiting for you", () => {
    expect(isYourTurn(request(), ME, TODAY)).toBe(true);
    expect(isYourTurn(request({ lastMessageSide: "recipient" }), ME, TODAY)).toBe(false);
    expect(isYourTurn(request({ side: "asker", lastMessageSide: "recipient" }), ME, TODAY)).toBe(true);
    expect(isYourTurn(request({ state: "done" }), ME, TODAY)).toBe(false);
    expect(isYourTurn(office("staff-other"), ME, TODAY)).toBe(false);
    expect(isYourTurn(office(null), ME, TODAY)).toBe(true);
  });
});

describe("what each side may press", () => {
  it("lets the asker write again, mark it done or take it back", () => {
    expect(actionsFor(request({ side: "asker" }))).toEqual({ reply: true, accept: false, done: true, decline: false, withdraw: true });
  });

  it("lets the recipient write again, mark it done or decline, and take on something to do once", () => {
    expect(actionsFor(request())).toEqual({ reply: true, accept: false, done: true, decline: true, withdraw: false });
    expect(actionsFor(request({ kind: "task" })).accept).toBe(true);
    expect(actionsFor(request({ kind: "task", recipient: recipient({ accepted: true }) })).accept).toBe(false);
  });

  it("offers nothing once the conversation has closed", () => {
    for (const state of ["done", "declined", "expired", "withdrawn"] as const) {
      expect(actionsFor(request({ state })), state).toEqual({ reply: false, accept: false, done: false, decline: false, withdraw: false });
      expect(actionsFor(request({ state, side: "asker" })), state).toEqual({ reply: false, accept: false, done: false, decline: false, withdraw: false });
    }
  });
});

describe("a conversation's lines", () => {
  const message = (over: Partial<RequestMessage> = {}): RequestMessage => ({
    id: "m1",
    side: "asker",
    authorName: "Meera Iyer",
    authorUserId: "user-meera",
    body: "Which chapters?",
    choice: null,
    drafted: false,
    line: null,
    sentAt: "2026-11-09T04:00:00Z",
    ...over,
  });

  it("calls the person's own messages You, Rahat's lines Rahat, and anyone else by name", () => {
    const r = request();
    expect(authorOf(message(), "user-me", r)).toBe("Meera Iyer");
    expect(authorOf(message({ side: "recipient", authorName: "Ritu Sharma", authorUserId: "user-me" }), "user-me", r)).toBe("You");
    expect(authorOf(message({ side: "rahat", authorName: null, authorUserId: null, line: "moved" }), "user-me", r)).toBe("Rahat");
    expect(authorOf(message({ authorName: null }), "user-me", r)).toBe("Meera Iyer");
  });

  it("says how it closed, from where the person stands", () => {
    const at = { closedAt: "2026-11-10T05:00:00Z" };
    expect(closingLine(request())).toBeNull();
    expect(closingLine(request({ ...at, state: "done", closedSide: "recipient" }))).toBe("You marked this done.");
    expect(closingLine(request({ ...at, state: "done", closedSide: "asker" }))).toBe("Meera Iyer marked this done.");
    expect(closingLine(request({ ...at, side: "asker", state: "done", closedSide: "recipient" }))).toBe("Ritu Sharma marked this done.");
    expect(closingLine(request({ ...at, state: "withdrawn", closedSide: "asker" }))).toBe("Meera Iyer took this back.");
    expect(closingLine(request({ ...at, side: "asker", state: "withdrawn", closedSide: "asker" }))).toBe("You took this back.");
    expect(closingLine(request({ ...at, side: "asker", state: "declined", closedSide: "recipient", declineReason: "not_mine" }))).toBe(
      "Ritu Sharma declined it: Not mine to answer.",
    );
    expect(closingLine(request({ ...at, state: "declined", closedSide: "recipient", declineReason: "cant_today", declineWords: "Sports day" }))).toBe(
      "You declined it: Can't do it today: Sports day.",
    );
    expect(closingLine(request({ ...at, state: "declined", closedSide: "recipient", declineReason: "other", declineWords: "Ask Mr Rao" }))).toBe(
      "You declined it: Ask Mr Rao.",
    );
    expect(closingLine(office(ME, { ...at, side: "recipient", state: "done", closedSide: "asker" }))).toBe("Anita Mehta marked this done.");
    expect(closingLine(request({ ...at, side: "asker", recipient: recipient({ kind: "office", name: "The office" }), state: "declined", declineReason: "ask_office" }))).toBe(
      "The office declined it: Ask the office.",
    );
  });

  it("leaves Rahat's own closing to Rahat's line", () => {
    expect(closingLine(request({ state: "done", closedSide: "rahat", closedAt: "2026-11-10T05:00:00Z" }))).toBeNull();
    expect(closingLine(request({ state: "expired", closedSide: "rahat", closedAt: "2026-11-10T05:00:00Z" }))).toBeNull();
  });

  it("says who said they'd do it", () => {
    expect(acceptedLine(request({ kind: "task", recipient: recipient({ accepted: true }) }))).toBe("You said you'll do it.");
    expect(acceptedLine(request({ kind: "task", side: "asker", recipient: recipient({ accepted: true }) }))).toBe("Ritu Sharma said they'll do it.");
    expect(acceptedLine(request({ kind: "task" }))).toBeNull();
    expect(acceptedLine(request())).toBeNull();
  });
});

describe("the New message picker", () => {
  const person = (over: Partial<PickerPerson>): PickerPerson => ({ kind: "staff", staffId: "s", studentId: null, name: "x", label: null, sortOrder: 4, ...over });
  const family = person({ kind: "family", staffId: null, studentId: "c1", name: "Aarav Mehta's parents", sortOrder: 0 });
  const teacher = person({ staffId: "t1", name: "Ritu Sharma", label: "Class teacher of 3-A", sortOrder: 1 });
  const theOffice = person({ kind: "office", staffId: null, name: "The office", sortOrder: 3 });
  const colleagues = Array.from({ length: 12 }, (_, i) => person({ staffId: `c${i}`, name: `Colleague ${i}`, label: i === 3 ? "Principal" : null }));

  it("names each choice by what it reaches", () => {
    expect(personValue(family)).toBe("family:c1");
    expect(personValue(teacher)).toBe("staff:t1");
    expect(personValue(theOffice)).toBe("office");
  });

  it("shows the child's people and the office first, then a few colleagues, until a name is typed", () => {
    const all = [family, teacher, theOffice, ...colleagues];
    const { shown, more } = pickerMatches(all, "");
    expect(shown.slice(0, 3)).toEqual([family, teacher, theOffice]);
    expect(shown).toHaveLength(PICKER_FIRST);
    expect(more).toBe(all.length - PICKER_FIRST);
  });

  it("finds anyone by every word of their name or role, keeping the address book's order", () => {
    const all = [family, teacher, theOffice, ...colleagues];
    expect(pickerMatches(all, "colleague 1").shown.map((p) => p.name)).toEqual(["Colleague 1", "Colleague 10", "Colleague 11"]);
    expect(pickerMatches(all, "PRINCIPAL").shown.map((p) => p.name)).toEqual(["Colleague 3"]);
    expect(pickerMatches(all, "ritu 3-a").shown).toEqual([teacher]);
    expect(pickerMatches(all, "nobody").shown).toEqual([]);
  });
});
