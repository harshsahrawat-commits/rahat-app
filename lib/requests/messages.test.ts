import { describe, expect, it } from "vitest";
import {
  acceptedLine,
  actionsFor,
  authorOf,
  byDepartment,
  closingLine,
  handlingLine,
  inboxView,
  inView,
  isYourTurn,
  mayHand,
  mayRelease,
  MESSAGES_WORDS,
  onStaffLists,
  personValue,
  pickerHint,
  pickerMatches,
  PICKER_FIRST,
  waitingCount,
  withWhom,
  type PickerPerson,
} from "./messages";
import type { RequestMessage, RequestRecipient, RequestSummary } from "./read";

/** The staff Messages pages: the departments' views, each row's words, what each side may press, and the picker. */

const TODAY = "2026-11-10";
const ME = "staff-me";

const recipient = (over: Partial<RequestRecipient> = {}): RequestRecipient => ({
  kind: "staff",
  staffId: ME,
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
  closedBy: null,
  declineReason: null,
  declineWords: null,
  handedOnLine: null,
  ...over,
});

const OFFICE = "dept-office";
const FINANCE = "dept-finance";

const office = (claimedBy: string | null, over: Partial<RequestSummary> = {}) =>
  request({
    askerKind: "family",
    askerName: "Anita Mehta",
    askerStaffId: null,
    askerStudentId: "child-1",
    recipient: recipient({ kind: "office", staffId: null, name: "The office", label: null, departmentId: OFFICE, claimedBy }),
    ...over,
  });

const finance = (claimedBy: string | null, over: Partial<RequestSummary> = {}) =>
  request({ recipient: recipient({ kind: "department", staffId: null, name: "Finance", label: "Payslips", departmentId: FINANCE, claimedBy }), ...over });

const IN_OFFICE = new Map([[OFFICE, "the office"]]);
const IN_BOTH = new Map([
  [OFFICE, "the office"],
  [FINANCE, "Finance"],
]);
const IN_NONE = new Map<string, string>();

describe("the departments' views", () => {
  it("reads the view from the address, and anything else, an old Not taken address too, is the whole list", () => {
    expect(inboxView("waiting")).toBe("waiting");
    expect(inboxView("mine")).toBe("mine");
    expect(inboxView("open")).toBe("open");
    expect(inboxView("all")).toBe("all");
    expect(inboxView("not-taken")).toBe("all");
    expect(inboxView(["mine"])).toBe("all");
    expect(inboxView("everything")).toBe("all");
    expect(inboxView(undefined)).toBe("all");
  });

  it("shows the open department messages nobody is handling under Nobody handling yet, and the person's own under You're handling, for every department", () => {
    const free = office(null, { id: "free" });
    const closedFree = office(null, { id: "closed", state: "expired" });
    const mine = office(ME, { id: "mine" });
    const theirs = office("staff-other", { id: "theirs" });
    const freeFinance = finance(null, { id: "free-finance" });
    const mineFinance = finance(ME, { id: "mine-finance" });
    const own = request({ id: "own" });
    const list = [free, closedFree, mine, theirs, freeFinance, mineFinance, own];
    expect(inView(list, "all", ME).map((r) => r.id)).toEqual(["free", "closed", "mine", "theirs", "free-finance", "mine-finance", "own"]);
    expect(inView(list, "waiting", ME).map((r) => r.id)).toEqual(["free", "free-finance"]);
    expect(inView(list, "mine", ME).map((r) => r.id)).toEqual(["mine", "mine-finance"]);
    expect(waitingCount(list)).toBe(2);
  });

  it("groups Nobody handling yet by department, each once, in the list's order", () => {
    const list = [finance(null, { id: "f1" }), office(null, { id: "o1" }), finance(null, { id: "f2" })];
    expect(byDepartment(list).map((g) => [g.heading, g.items.map((r) => r.id)])).toEqual([
      ["Finance", ["f1", "f2"]],
      ["The office", ["o1"]],
    ]);
  });

  it("never counts the person's own request to a department as one waiting for them", () => {
    const asked = office(null, { side: "asker", askerKind: "staff", askerStaffId: ME, askerStudentId: null });
    const askedFinance = finance(null, { side: "asker", askerStaffId: ME });
    expect(inView([asked, askedFinance], "waiting", ME)).toEqual([]);
    expect(handlingLine(asked, ME, new Map())).toBeNull();
    expect(handlingLine(askedFinance, ME, new Map())).toBeNull();
  });

  it("says who is handling a department's message: nobody yet, you, or a colleague by name, never taken", () => {
    const names = new Map([["staff-other", "Sunita Rao"]]);
    expect(handlingLine(office(null), ME, names)).toBe("Nobody handling yet");
    expect(handlingLine(office(ME), ME, names)).toBe("You're handling this");
    expect(handlingLine(office("staff-other"), ME, names)).toBe("Sunita Rao is handling this");
    expect(handlingLine(office("staff-gone"), ME, names)).toBe("A colleague is handling this");
    expect(handlingLine(finance("staff-other"), ME, names)).toBe("Sunita Rao is handling this");
    expect(handlingLine(office(null, { state: "expired" }), ME, names)).toBeNull();
    expect(handlingLine(office("staff-other", { state: "done" }), ME, names)).toBe("Handled by Sunita Rao");
    expect(handlingLine(finance(ME, { state: "done" }), ME, names)).toBe("Handled by you");
    expect(handlingLine(office("staff-gone", { state: "done" }), ME, names)).toBe("Handled by a colleague");
    expect(handlingLine(request(), ME, names)).toBeNull();
    for (const r of [office(null), office(ME), office("staff-other"), finance(ME, { state: "done" })]) {
      expect(handlingLine(r, ME, names)).not.toMatch(/taken|take/i);
    }
  });

  it("tells a member of staff who asked a department who is handling it, once someone is", () => {
    const names = new Map([["staff-kapoor", "Neha Kapoor"]]);
    expect(handlingLine(finance("staff-kapoor", { side: "asker", askerStaffId: ME }), ME, names)).toBe("Neha Kapoor is handling this");
    expect(handlingLine(finance(null, { side: "asker", askerStaffId: ME }), ME, names)).toBeNull();
  });

  it("names the departments that reach the person in one line", () => {
    expect(MESSAGES_WORDS.departmentsLine(["the office"])).toBe(
      "Messages to the office reach everyone in it. Whoever opens one first is handling it, and the others see who is.",
    );
    expect(MESSAGES_WORDS.departmentsLine(["the office", "Finance", "Medical"])).toMatch(/^Messages to the office, Finance and Medical reach everyone in them\./);
  });
});

describe("the head's list and handing on (D4, part two)", () => {
  const headsFinance = (id: string) => id === FINANCE;
  const admin = () => true;
  const nobody = () => false;

  it("shows a head every open message to the departments they head, handled or not, the longest waiting first", () => {
    const older = finance("staff-kapoor", { id: "older", recipient: recipient({ kind: "department", staffId: null, name: "Finance", label: null, departmentId: FINANCE, claimedBy: "staff-kapoor", reachedAt: "2026-11-05T04:00:00Z" }) });
    const newer = finance(null, { id: "newer" });
    const closed = finance(null, { id: "closed", state: "done" });
    const toOffice = office(null, { id: "office" });
    const asked = finance(null, { id: "asked", side: "asker", askerStaffId: ME });
    const list = [newer, closed, toOffice, older, asked, request({ id: "plain" })];
    expect(inView(list, "open", ME, headsFinance).map((r) => r.id)).toEqual(["older", "newer"]);
    expect(inView(list, "open", ME, admin).map((r) => r.id)).toEqual(["older", "newer", "office"]);
    expect(inView(list, "open", ME, nobody)).toEqual([]);
    expect(inView(list, "open", ME).map((r) => r.id)).toEqual([]);
    expect(byDepartment(inView(list, "open", ME, admin)).map((g) => [g.heading, g.items.length])).toEqual([
      ["Finance", 2],
      ["The office", 1],
    ]);
  });

  it("says how long each has waited since it reached the department", () => {
    const at = Date.parse("2026-11-10T10:00:00Z");
    expect(MESSAGES_WORDS.waited("2026-11-10T09:30:00Z", at)).toBe("Waiting under an hour");
    expect(MESSAGES_WORDS.waited("2026-11-10T09:00:00Z", at)).toBe("Waiting 1 hour");
    expect(MESSAGES_WORDS.waited("2026-11-10T03:00:00Z", at)).toBe("Waiting 7 hours");
    expect(MESSAGES_WORDS.waited("2026-11-09T09:00:00Z", at)).toBe("Waiting 1 day");
    expect(MESSAGES_WORDS.waited("2026-11-05T09:00:00Z", at)).toBe("Waiting 5 days");
    expect(MESSAGES_WORDS.waited("not a time", at)).toBe("Waiting under an hour");
    expect(MESSAGES_WORDS.openLine(false)).toMatch(/^Every open message to the departments you head, the longest waiting first\./);
    expect(MESSAGES_WORDS.openLine(true)).toMatch(/^Every open message to every department/);
  });

  it("lets the head, or the admin, hand on a department's open message, and nobody else", () => {
    expect(mayHand(finance(null), headsFinance)).toBe(true);
    expect(mayHand(finance("staff-kapoor"), headsFinance)).toBe(true);
    expect(mayHand(office(null), headsFinance)).toBe(false);
    expect(mayHand(office(null), admin)).toBe(true);
    expect(mayHand(finance(null), nobody)).toBe(false);
    expect(mayHand(finance(null, { state: "done" }), admin)).toBe(false);
    expect(mayHand(finance(null, { side: "asker", askerStaffId: ME }), admin)).toBe(false);
    expect(mayHand(request(), admin)).toBe(false);
  });

  it("lets whoever is handling it, its head or the admin put it back, once someone is handling it", () => {
    expect(mayRelease(finance(ME), ME, nobody)).toBe(true);
    expect(mayRelease(finance("staff-kapoor"), ME, nobody)).toBe(false);
    expect(mayRelease(finance("staff-kapoor"), ME, headsFinance)).toBe(true);
    expect(mayRelease(office("staff-kapoor"), ME, admin)).toBe(true);
    expect(mayRelease(finance(null), ME, admin)).toBe(false);
    expect(mayRelease(finance(ME, { state: "done" }), ME, admin)).toBe(false);
  });

  it("says Hand to and Hand back in plain words, never take", () => {
    const talk = MESSAGES_WORDS.conversation;
    expect(talk.handToHint("Finance")).toBe("Someone else in Finance today. It shows in their Waiting for you.");
    expect(talk.backHint("Finance", true)).toBe("Not one for you after all? It goes back under Nobody handling yet, for everyone in Finance.");
    expect(talk.backHint("the office", false)).toBe("It goes back under Nobody handling yet, for everyone in the office.");
    for (const said of [talk.handTo, talk.handOver, talk.backToOthers, talk.handNobody("Finance"), MESSAGES_WORDS.views.open]) {
      expect(said).not.toMatch(/\btak(e|en)\b/i);
    }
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
    expect(withWhom(finance(null))).toBe("From Meera Iyer, to Finance");
    expect(withWhom(finance(null, { side: "asker" }))).toBe("To Finance, Payslips");
  });

  it("marks a conversation that waits on the person, by the rule of Waiting for you", () => {
    expect(isYourTurn(request(), ME, TODAY, IN_NONE)).toBe(true);
    expect(isYourTurn(request({ lastMessageSide: "recipient" }), ME, TODAY, IN_NONE)).toBe(false);
    expect(isYourTurn(request({ side: "asker", lastMessageSide: "recipient" }), ME, TODAY, IN_NONE)).toBe(true);
    expect(isYourTurn(request({ state: "done" }), ME, TODAY, IN_NONE)).toBe(false);
    expect(isYourTurn(office("staff-other"), ME, TODAY, IN_OFFICE)).toBe(false);
    expect(isYourTurn(office(null), ME, TODAY, IN_OFFICE)).toBe(true);
  });

  it("lets a department's message nobody is handling wait only for the department's own people, not the admin reading it from outside", () => {
    expect(isYourTurn(finance(null), ME, TODAY, IN_OFFICE)).toBe(false);
    expect(isYourTurn(finance(null), ME, TODAY, IN_BOTH)).toBe(true);
    expect(isYourTurn(office(null), ME, TODAY, IN_NONE)).toBe(false);
    // Once the person is handling it, it waits for them wherever they sit.
    expect(isYourTurn(finance(ME), ME, TODAY, IN_NONE)).toBe(true);
    expect(isYourTurn(finance("staff-other"), ME, TODAY, IN_BOTH)).toBe(false);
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

  it("offers a department's \"I'll do it\" to whoever is handling it, or to anyone while nobody is, never over a colleague (#948)", () => {
    expect(actionsFor(finance(null, { kind: "task" }), ME).accept).toBe(true);
    expect(actionsFor(finance(ME, { kind: "task" }), ME).accept).toBe(true);
    expect(actionsFor(finance("staff-other", { kind: "task" }), ME).accept).toBe(false);
    expect(actionsFor(office("staff-other", { kind: "task" }), ME).accept).toBe(false);
    // Without knowing who is reading, it is never offered over someone handling it.
    expect(actionsFor(finance(ME, { kind: "task" })).accept).toBe(false);
    // Writing, marking done and declining stay open to everyone in the department.
    expect(actionsFor(finance("staff-other", { kind: "task" }), ME)).toMatchObject({ reply: true, done: true, decline: true });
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

  it("says 'You' to Ms Rao, Kabir's mother and Class teacher, only for what she pressed on her family's notes, and the father's name for his (#934)", () => {
    // She reads her family's notes as their asker, so her buttons and Kabir's father's are the same asking side.
    const kabirs = { side: "asker" as const, askerKind: "family" as const, askerName: "Vikram Rao", askerStaffId: null, askerStudentId: "kabir", closedAt: "2026-11-10T05:00:00Z" };
    const his = [message({ authorName: "Vikram Rao", authorUserId: "u-vikram", body: "Kabir was at school on 8 November" })];
    const asRao = { userId: "u-rao", messages: his };
    expect(closingLine(request({ ...kabirs, state: "done", closedSide: "asker", closedBy: "u-rao" }), asRao)).toBe("You marked this done.");
    expect(closingLine(request({ ...kabirs, state: "withdrawn", closedSide: "asker", closedBy: "u-vikram" }), asRao)).toBe("Vikram Rao took this back.");
    // His reason closed as he sent it.
    expect(closingLine(request({ ...kabirs, aboutOn: "2026-11-09", state: "done", closedSide: "asker", closedBy: "u-vikram" }), asRao)).toBe("Vikram Rao marked this done.");
    // A reason she sent the office, taken back by a parent who never wrote on it.
    const hers = [message({ authorName: "Meera Rao", authorUserId: "u-rao", body: "Kabir was unwell" })];
    expect(closingLine(request({ ...kabirs, askerName: "Meera Rao", state: "withdrawn", closedSide: "asker", closedBy: "u-dadi" }), { userId: "u-rao", messages: hers })).toBe(
      "Your family took this back.",
    );
    // On a family's parent side, the family's own closing is "You", as before.
    expect(closingLine(request({ ...kabirs, state: "withdrawn", closedSide: "asker", closedBy: "u-vikram" }))).toBe("You took this back.");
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

  it("on a department's item, says \"You\" only to whoever said it, and names them to everyone else in it (#948)", () => {
    const names = new Map([["staff-other", "Sunita Rao"]]);
    const said = (by: string, userId: string) =>
      finance(by, { kind: "task", recipient: recipient({ kind: "department", staffId: null, name: "Finance", departmentId: FINANCE, claimedBy: by, accepted: true, acceptedBy: userId }) });
    expect(acceptedLine(said(ME, "user-me"), { userId: "user-me", names })).toBe("You said you'll do it.");
    expect(acceptedLine(said("staff-other", "user-other"), { userId: "user-me", names })).toBe("Sunita Rao said they'll do it.");
    expect(acceptedLine(said("staff-gone", "user-gone"), { userId: "user-me", names })).toBe("A colleague said they'll do it.");
    expect(acceptedLine(said("staff-other", "user-other"))).toBe("A colleague said they'll do it.");
    // Its staff asker reads the department's name, as before.
    expect(acceptedLine({ ...said("staff-other", "user-other"), side: "asker" }, { userId: "user-me", names })).toBe("Finance said they'll do it.");
  });
});

describe("the New message picker", () => {
  const person = (over: Partial<PickerPerson>): PickerPerson => ({ kind: "staff", staffId: "s", studentId: null, departmentId: null, name: "x", label: null, sortOrder: 4, ...over });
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

  it("says under each choice who can read it, and under Finance, when the principal asks about a late salary question, that only those in it who look after salaries can (audit F-034 b and F-129, 20261222220000)", () => {
    const finance = person({ kind: "department", staffId: null, departmentId: "d-fin", name: "Finance", label: "Fees, salaries and payslips." });
    const officeForSalaries = person({ kind: "department", staffId: null, departmentId: "d-office", name: "The office" });
    expect(pickerHint(finance, null)).toBe("Fees, salaries and payslips. Everyone in it can read it; whoever opens it first is handling it.");
    expect(pickerHint(finance, "payslips")).toBe("Fees, salaries and payslips. Only those in it who look after salaries can read it.");
    expect(pickerHint(officeForSalaries, "payslips")).toBe("Only those in it who look after salaries can read it.");
    expect(pickerHint(theOffice, null)).toBe(MESSAGES_WORDS.compose.officeHint);
    expect(pickerHint(family, null)).toBe(MESSAGES_WORDS.compose.familyHint);
    expect(pickerHint(teacher, "payslips")).toBe("Class teacher of 3-A");
  });
});

describe("a member of staff whose own family wrote from the parent side (#934)", () => {
  // Mrs Iyer (office clerk) is Aarav's mother; Ms Rao (teacher; Class teacher of 3-A, ME) is Kabir's.
  const fromIyer = office(null, { side: "asker", askerName: "Lata Iyer", title: "Aarav's bus pass" });
  const raoReason = request({
    side: "asker",
    askerKind: "family",
    askerName: "Meera Rao",
    askerStaffId: null,
    askerStudentId: "kabir",
    aboutStudentId: "kabir",
    aboutOn: TODAY,
    state: "done",
    closedSide: "asker",
    title: "Kabir was unwell on 10 November",
  });

  it("leaves the question Mrs Iyer wrote to the office as Aarav's mother out of her own lists, where it waits on her parent side", () => {
    expect(onStaffLists(fromIyer, "staff-iyer")).toBe(false);
  });

  it("keeps it on her own lists once Aarav's admission was taken back and she has no parent side to open (#1593)", () => {
    expect(onStaffLists({ ...fromIyer, noParentSide: true }, "staff-iyer")).toBe(true);
  });

  it("keeps a family's question she answers for the office, and her own question to a colleague, on her lists", () => {
    expect(onStaffLists(office(null), "staff-iyer")).toBe(true);
    expect(onStaffLists(request({ side: "asker", askerStaffId: "staff-iyer" }), "staff-iyer")).toBe(true);
  });

  it("keeps on Ms Rao's lists the reason her family sent her as Kabir's Class teacher, so the attendance register note stays hers to add", () => {
    expect(onStaffLists(raoReason, ME)).toBe(true);
    // Anything else her family wrote her lives on her parent side, as Mrs Iyer's does.
    expect(onStaffLists({ ...raoReason, aboutOn: null, title: "Kabir's tablet" }, ME)).toBe(false);
    // A reason her family sent another Class teacher is not hers to add.
    expect(onStaffLists({ ...raoReason, recipient: recipient({ staffId: "staff-other" }) }, ME)).toBe(false);
  });

  it("opens Mrs Iyer's question as hers wherever she finds it: no Decline, no claim and no reply as the office", () => {
    expect(actionsFor(fromIyer, "staff-iyer")).toEqual({ reply: true, accept: false, done: true, decline: false, withdraw: true });
    expect(inView([fromIyer], "waiting", "staff-iyer")).toEqual([]);
    expect(withWhom(fromIyer)).toBe("To the office");
  });
});

