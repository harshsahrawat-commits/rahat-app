import { describe, expect, it } from "vitest";
import { requestNews, staffRequestHref, type RequestNewsOptions } from "./news";
import type { RequestSummary } from "./read";

/** A conversation in "Waiting for you" by whose turn it is, and in "For your information" for what happened without the person. */

const TODAY = "2026-11-09";
const ME = "staff-me";
const opts: RequestNewsOptions = { today: TODAY, staffId: ME, href: staffRequestHref("sunrise") };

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
  recipient: { kind: "staff", staffId: ME, studentId: null, name: "Ritu Sharma", label: "Class teacher of 3-A", departmentId: null, claimedBy: null, claimedAt: null, accepted: false, firstReplyAt: null, reachedAt: "2026-11-08T04:00:00Z" },
  aboutStudentId: null,
  aboutSectionId: null,
  aboutOn: null,
  neededBy: null,
  closesBy: null,
  sentAt: "2026-11-08T04:00:00Z",
  sentOn: "2026-11-08",
  lastMessageAt: "2026-11-08T04:00:00Z",
  lastMessageSide: "asker",
  expiresOn: "2026-11-15",
  closedAt: null,
  closedSide: null,
  declineReason: null,
  declineWords: null,
  ...over,
});

const waiting = (r: RequestSummary, o = opts) => requestNews([r], o).waiting;
const info = (r: RequestSummary, o = opts) => requestNews([r], o).information;

describe("waiting, by whose turn it is", () => {
  it("waits for the recipient while the last message is the asker's, counted from when it arrived", () => {
    expect(waiting(request())).toEqual([
      {
        requestId: "r1",
        schoolId: "s1",
        studentId: null,
        lastMessageAt: "2026-11-08T04:00:00Z",
        key: "request:r1",
        urgent: false,
        href: "/sunrise/messages/r1",
        what: "Meera Iyer asked: Hindi test chapters",
        detail: null,
        dueOn: null,
        arrivedOn: "2026-11-08",
        arrived: "Asked",
        action: "Reply",
      },
    ]);
    expect(waiting(request({ lastMessageSide: "recipient" }))).toEqual([]);
  });

  it("waits for the asker once the recipient has replied, and not before", () => {
    expect(waiting(request({ side: "asker", lastMessageSide: "asker" }))).toEqual([]);
    const [item] = waiting(request({ side: "asker", lastMessageSide: "recipient", lastMessageAt: "2026-11-09T05:00:00Z" }));
    expect(item).toMatchObject({ what: "Ritu Sharma replied: Hindi test chapters", arrived: "Sent", arrivedOn: "2026-11-09", action: "Open" });
  });

  it("keeps something to do the recipient took on, by its day, until it is done", () => {
    const task = request({ kind: "task", title: "Take 3-A's attendance", aboutOn: "2026-11-10" });
    expect(waiting(task)[0]).toMatchObject({ what: "Meera Iyer asked you to: Take 3-A's attendance", dueOn: "2026-11-10", action: "Open" });
    const accepted = { ...task, lastMessageSide: "recipient" as const, recipient: { ...task.recipient!, accepted: true } };
    expect(waiting(accepted)[0]).toMatchObject({ what: "You said you'd do it: Take 3-A's attendance", dueOn: "2026-11-10" });
    expect(waiting({ ...accepted, neededBy: "2026-11-12" })[0]?.dueOn).toBe("2026-11-12");
  });

  it("waits for everyone in the Office until one of them is handling an office request, then for that person alone", () => {
    const office = request({ recipient: { ...request().recipient!, kind: "office", staffId: null, name: "The office", label: null, departmentId: "dept-office" } });
    const inOffice = { ...opts, departments: new Set(["dept-office"]) };
    expect(waiting(office, inOffice)[0]?.detail).toBe("For the office · Nobody handling yet");
    const mine = { ...office, recipient: { ...office.recipient!, claimedBy: ME } };
    expect(waiting(mine, inOffice)[0]?.detail).toBe("For the office · You're handling it");
    expect(waiting({ ...office, recipient: { ...office.recipient!, claimedBy: "another-clerk" } }, inOffice)).toEqual([]);
  });

  it("lets a department's request nobody is handling wait only for the department's own people, not for the admin reading it from outside", () => {
    const finance = request({ recipient: { ...request().recipient!, kind: "department", staffId: null, name: "Finance", label: "Payslips", departmentId: "dept-finance" } });
    expect(waiting(finance, { ...opts, departments: new Set(["dept-finance"]) })[0]?.detail).toBe("For Finance · Nobody handling yet");
    expect(waiting(finance, { ...opts, departments: new Set(["dept-office"]) })).toEqual([]);
    expect(waiting(finance)).toEqual([]);
    // Whoever is handling it, the admin included, has it waiting for them.
    expect(waiting({ ...finance, recipient: { ...finance.recipient!, claimedBy: ME } })[0]?.detail).toBe("For Finance · You're handling it");
  });

  it("waits for whoever was handed a department's message after its last word, even when the department had it, until they write", () => {
    const answered = request({
      lastMessageSide: "recipient",
      lastMessageAt: "2026-11-08T06:00:00Z",
      recipient: { ...request().recipient!, kind: "department", staffId: null, name: "Finance", label: null, departmentId: "dept-finance", claimedBy: ME, claimedAt: "2026-11-09T05:00:00Z" },
    });
    const inFinance = { ...opts, departments: new Set(["dept-finance"]) };
    // The head handed it on after a colleague's reply: it is the new person's, in Waiting for you and the bell.
    expect(waiting(answered, inFinance)[0]).toMatchObject({ what: "Meera Iyer asked: Hindi test chapters", detail: "For Finance · You're handling it", action: "Reply" });
    // Once they write, it waits for the asker, as any reply does.
    expect(waiting({ ...answered, lastMessageAt: "2026-11-09T06:00:00Z" }, inFinance)).toEqual([]);
    // Someone who took it on before the department's last word is not asked again; nor is anyone else in Finance.
    expect(waiting({ ...answered, recipient: { ...answered.recipient!, claimedAt: "2026-11-08T05:00:00Z" } }, inFinance)).toEqual([]);
    expect(waiting({ ...answered, recipient: { ...answered.recipient!, claimedBy: "staff-other" } }, inFinance)).toEqual([]);
    // A colleague's own message, not a department's, waits only on its turn.
    expect(waiting({ ...answered, recipient: { ...request().recipient!, claimedAt: "2026-11-09T05:00:00Z" } })).toEqual([]);
  });

  it("leaves out a closed conversation, and names the child for a family's lists", () => {
    expect(waiting(request({ state: "done" }))).toEqual([]);
    const family = request({ askerKind: "family", askerStudentId: "child-1", aboutStudentId: "child-1", side: "asker", lastMessageSide: "recipient" });
    expect(waiting(family, { ...opts, staffId: null, href: (id) => `/parent/messages/${id}` })[0]).toMatchObject({ studentId: "child-1", href: "/parent/messages/r1" });
  });
});

describe("for your information", () => {
  const closed = (over: Partial<RequestSummary>) => request({ side: "asker", closedAt: "2026-11-09T06:00:00Z", ...over });

  it("tells the asker of a decline with its reason, and their words for Other", () => {
    expect(info(closed({ state: "declined", declineReason: "ask_office", closedSide: "recipient" }))).toEqual([
      expect.objectContaining({ key: "request:r1:declined", what: "Ritu Sharma declined: Hindi test chapters", detail: "Ask the office", arrivedAt: "2026-11-09T06:00:00Z" }),
    ]);
    expect(info(closed({ state: "declined", declineReason: "other", declineWords: "I'm on leave", closedSide: "recipient" }))[0]?.detail).toBe("I'm on leave");
    expect(info(closed({ state: "declined", declineReason: "cant_today", declineWords: "Exams", closedSide: "recipient" }))[0]?.detail).toBe("Can't do it today: Exams");
  });

  it("tells the asker what Rahat closed, and the recipient's Done", () => {
    expect(info(closed({ state: "expired", closedSide: "rahat" }))[0]).toMatchObject({ what: "Nobody wrote for seven days: Hindi test chapters", fromRahat: true });
    expect(info(closed({ state: "done", closedSide: "rahat" }))[0]).toMatchObject({ what: "Rahat closed: Hindi test chapters", detail: "The register for that day was taken" });
    expect(info(closed({ state: "done", closedSide: "recipient" }))[0]).toMatchObject({ what: "Ritu Sharma marked it done: Hindi test chapters" });
    expect(info(closed({ state: "done", closedSide: "asker" }))).toEqual([]);
  });

  it("tells the recipient the asker's Done or taking it back", () => {
    expect(info(request({ state: "withdrawn", closedSide: "asker", closedAt: "2026-11-09T06:00:00Z" }))[0]).toMatchObject({ what: "Meera Iyer took it back: Hindi test chapters" });
    expect(info(request({ state: "done", closedSide: "asker", closedAt: "2026-11-09T06:00:00Z" }))[0]).toMatchObject({ what: "Meera Iyer marked it done: Hindi test chapters" });
    expect(info(request({ state: "done", closedSide: "recipient", closedAt: "2026-11-09T06:00:00Z" }))).toEqual([]);
  });

  it("tells the Class teacher a family's reason for an absence as what they said, with the register note while the day can change (R7)", () => {
    const reason = (aboutOn: string) =>
      request({
        askerKind: "family",
        askerName: "Sunita Mehta",
        askerStaffId: null,
        askerStudentId: "child-aarav",
        aboutStudentId: "child-aarav",
        aboutOn,
        title: `Aarav was unwell on ${aboutOn === TODAY ? "9" : "1"} November`,
        state: "done",
        closedSide: "asker",
        closedAt: "2026-11-09T06:00:00Z",
      });
    expect(info(reason(TODAY))).toEqual([
      expect.objectContaining({
        key: "request:r1:done",
        what: "Sunita Mehta says: Aarav was unwell on 9 November",
        action: "Add to the register note",
        studentId: "child-aarav",
      }),
    ]);
    // The register for 1 November locked on 8 November: shown, nothing proposed.
    expect(info(reason("2026-11-01"))[0]).toMatchObject({ what: "Sunita Mehta says: Aarav was unwell on 1 November", action: "Open" });
    // A correction the family closed is any other Done; a family's question with no day too.
    expect(info({ ...reason(TODAY), neededBy: "2026-11-15" })[0]).toMatchObject({ what: "Sunita Mehta marked it done: Aarav was unwell on 9 November" });
    expect(info({ ...reason(TODAY), aboutOn: null })[0]).toMatchObject({ what: "Sunita Mehta marked it done: Aarav was unwell on 9 November" });
  });

  it("tells the asker each move, by the moment it reached the new person", () => {
    const movedOn = request({ side: "asker", recipient: { ...request().recipient!, name: "Anil Rao", label: "Class teacher of 3-A", reachedAt: "2026-11-09T00:31:00Z" } });
    expect(info(movedOn)).toEqual([
      expect.objectContaining({ key: "request:r1:moved:2026-11-09T00:31:00Z", what: "Rahat passed it to Anil Rao: Hindi test chapters", detail: "Class teacher of 3-A", fromRahat: true }),
    ]);
    expect(info({ ...movedOn, side: "recipient" })).toEqual([]);
  });

  it("keeps 30 days of news", () => {
    expect(info(closed({ state: "expired", closedSide: "rahat", closedAt: "2026-10-11T06:00:00Z" }))).toHaveLength(1);
    expect(info(closed({ state: "expired", closedSide: "rahat", closedAt: "2026-10-09T06:00:00Z" }))).toEqual([]);
  });
});
