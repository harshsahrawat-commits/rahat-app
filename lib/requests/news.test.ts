import { describe, expect, it } from "vitest";
import { ABSENCE_WORDS } from "./absence";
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
  recipient: { kind: "staff", staffId: ME, studentId: null, name: "Ritu Sharma", label: "Class teacher of 3-A", departmentId: null, claimedBy: null, handedAt: null, accepted: false, acceptedBy: null, firstReplyAt: null, reachedAt: "2026-11-08T04:00:00Z" },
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
  closedBy: null,
  declineReason: null,
  declineWords: null,
  handedOnLine: null,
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
        // Sent to her, so it passes to a colleague after her last day (#988 item 1).
        passesOn: true,
      },
    ]);
    expect(waiting(request({ lastMessageSide: "recipient" }))).toEqual([]);
  });

  it("marks what passes to a colleague after a leaver's last day (#988 item 1): a request sent to Ritu Sharma, or a Finance one she handles, but not a Finance one nobody handles, nor her own whose answer came back", () => {
    expect(waiting(request())[0]?.passesOn).toBe(true);
    const finance = request({ recipient: { ...request().recipient!, kind: "department", staffId: null, name: "Finance", label: null, departmentId: "dept-finance" } });
    const inFinance = { ...opts, departments: new Set(["dept-finance"]) };
    expect(waiting(finance, inFinance)[0]?.passesOn).toBe(false);
    expect(waiting({ ...finance, recipient: { ...finance.recipient!, claimedBy: ME } }, inFinance)[0]?.passesOn).toBe(true);
    expect(waiting(request({ side: "asker", lastMessageSide: "recipient" }))[0]?.passesOn).toBeUndefined();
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

  it("tells only the one handling a department's task \"You said you'd do it\" (#948)", () => {
    const task = request({ kind: "task", title: "Print October payslips", recipient: { ...request().recipient!, kind: "department", staffId: null, name: "Finance", label: null, departmentId: "dept-finance" } });
    const inFinance = { ...opts, departments: new Set(["dept-finance"]) };
    const mine = { ...task, recipient: { ...task.recipient!, claimedBy: ME, accepted: true, acceptedBy: "user-me" } };
    expect(waiting(mine, inFinance)[0]?.what).toBe("You said you'd do it: Print October payslips");
    // Left behind with nobody handling it (the database clears it; this is the screen's own guard): asked, not promised.
    const leftBehind = { ...task, recipient: { ...task.recipient!, claimedBy: null, accepted: true, acceptedBy: "user-other" } };
    expect(waiting(leftBehind, inFinance)[0]?.what).toBe("Meera Iyer asked you to: Print October payslips");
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

  it("waits for whoever the head handed a department's message, whoever wrote last, until they write on it (#952)", () => {
    // Finance answered the parent on the 8th; on the 9th the head handed it to this person.
    const handed = request({
      lastMessageSide: "recipient",
      lastMessageAt: "2026-11-08T06:00:00Z",
      recipient: { ...request().recipient!, kind: "department", staffId: null, name: "Finance", label: null, departmentId: "dept-finance", claimedBy: ME, handedAt: "2026-11-09T05:00:00Z" },
    });
    const inFinance = { ...opts, departments: new Set(["dept-finance"]) };
    // In their Waiting for you and bell, dated by the hand-over; it is the parent's turn, so it opens rather than replies.
    expect(waiting(handed, inFinance)[0]).toMatchObject({
      what: "Meera Iyer asked: Hindi test chapters",
      detail: "For Finance · You're handling it",
      arrived: "Handed to you",
      arrivedOn: "2026-11-09",
      action: "Open",
    });
    // The head writes just after ("Ms B will take this from here"), or the colleague who had it sends what they were
    // typing: the database keeps the hand-over, so it still waits for them.
    expect(waiting({ ...handed, lastMessageAt: "2026-11-09T05:01:00Z" }, inFinance)).toHaveLength(1);
    // Their own line empties the hand-over: it waits for the parent, as any reply does.
    expect(waiting({ ...handed, lastMessageAt: "2026-11-09T06:00:00Z", recipient: { ...handed.recipient!, handedAt: null } }, inFinance)).toEqual([]);
    // Handed while the parent's line waited: still "Handed to you", and they reply.
    expect(waiting({ ...handed, lastMessageSide: "asker" }, inFinance)[0]).toMatchObject({ arrived: "Handed to you", action: "Reply" });
    // Nobody else in Finance is asked.
    expect(waiting({ ...handed, recipient: { ...handed.recipient!, claimedBy: "staff-other" } }, inFinance)).toEqual([]);
  });

  it("shows an accepted task the head handed on as \"Handed to you\" to its new handler, not as their promise (#948)", () => {
    // A colleague said "I'll do it"; the head handed the task to this person. The database clears the colleague's
    // promise as the handler changes (20261122050000) and keeps the hand-over, so it is asked of them afresh.
    const handedTask = request({
      kind: "task",
      title: "Print October payslips",
      lastMessageSide: "recipient",
      lastMessageAt: "2026-11-08T06:00:00Z",
      recipient: { ...request().recipient!, kind: "department", staffId: null, name: "Finance", label: null, departmentId: "dept-finance", claimedBy: ME, handedAt: "2026-11-09T05:00:00Z", accepted: false, acceptedBy: null },
    });
    const inFinance = { ...opts, departments: new Set(["dept-finance"]) };
    expect(waiting(handedTask, inFinance)[0]).toMatchObject({
      what: "Meera Iyer asked you to: Print October payslips",
      detail: "For Finance · You're handling it",
      arrived: "Handed to you",
      arrivedOn: "2026-11-09",
      action: "Open",
    });
    // Once they say "I'll do it" themselves, it is their promise.
    const promised = { ...handedTask, recipient: { ...handedTask.recipient!, accepted: true, acceptedBy: "user-me" } };
    expect(waiting(promised, inFinance)[0]?.what).toBe("You said you'd do it: Print October payslips");
  });

  it("asks nobody to answer what the department already answered when they took the message on by opening it (#952)", () => {
    // A clerk answered on Monday, the clock freed it while she was on leave, and she reopened it on Wednesday: it is
    // hers again with no hand-over, and it is the parent's turn.
    const reopened = request({
      lastMessageSide: "recipient",
      lastMessageAt: "2026-11-09T06:00:00Z",
      recipient: { ...request().recipient!, kind: "office", staffId: null, name: "The office", label: null, departmentId: "dept-office", claimedBy: ME, handedAt: null },
    });
    const inOffice = { ...opts, departments: new Set(["dept-office"]) };
    expect(waiting(reopened, inOffice)).toEqual([]);
    // The same for one a colleague answered that went back to the others; it waits for her once the parent writes.
    expect(waiting({ ...reopened, lastMessageSide: "asker" }, inOffice)[0]).toMatchObject({ arrived: "Asked", action: "Reply" });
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

  // 20261223150000: Tarun Sen (teacher) wrote to Anita Rao (the admin account) on 8 November, and the account was handed on
  // to Kavita Rao on 9 November, which closed it with Rahat's line. Nobody stayed quiet for seven days.
  it("tells Tarun Sen that the admin account was handed on to Kavita Rao, never that nobody wrote for seven days, when the hand-over closed his conversation with Anita Rao, as its asker or its recipient", () => {
    const line = "Anita Rao no longer looks after the admin account, so Rahat closed this. Kavita Rao looks after it from today: write to them if this still needs the admin.";
    const handedOn = { what: "Admin account handed on: Hindi test chapters", detail: line, key: "request:r1:expired", arrivedAt: "2026-11-09T06:00:00Z", fromRahat: true };
    expect(info(closed({ state: "expired", closedSide: "rahat", handedOnLine: line }))).toEqual([expect.objectContaining(handedOn)]);
    // Anita had asked him: seven quiet days tell the recipient nothing, as he let them pass, but a hand-over is news to him too.
    expect(info(request({ state: "expired", closedSide: "rahat", closedAt: "2026-11-09T06:00:00Z", handedOnLine: line }))).toEqual([expect.objectContaining(handedOn)]);
    expect(info(request({ state: "expired", closedSide: "rahat", closedAt: "2026-11-09T06:00:00Z" }))).toEqual([]);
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
        action: "Add note",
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

  it("tells a department's closing lines to its people and whoever was handling it, not to the admin outside it (#950)", () => {
    const toFinance = (claimedBy: string | null) =>
      request({
        state: "withdrawn",
        closedSide: "asker",
        closedAt: "2026-11-09T06:00:00Z",
        recipient: { ...request().recipient!, kind: "department", staffId: null, name: "Finance", label: null, departmentId: "dept-finance", claimedBy },
      });
    const inFinance = { ...opts, departments: new Set(["dept-finance"]) };
    const outside = { ...opts, departments: new Set(["dept-office"]) };
    expect(info(toFinance(null), inFinance)[0]).toMatchObject({ what: "Meera Iyer took it back: Hindi test chapters" });
    expect(info(toFinance("staff-other"), inFinance)).toHaveLength(1);
    // The admin reads every department's conversations; outside Finance, its closings are not theirs to hear about...
    expect(info(toFinance(null), outside)).toEqual([]);
    expect(info(toFinance("staff-other"), outside)).toEqual([]);
    expect(info(toFinance(null), opts)).toEqual([]);
    // ...unless they were handling it when it ended.
    expect(info(toFinance(ME), outside)).toHaveLength(1);
    // The office is a department too.
    const toOffice = { ...toFinance(null), recipient: { ...toFinance(null).recipient!, kind: "office" as const, name: "The office", departmentId: "dept-office" } };
    expect(info(toOffice, outside)).toHaveLength(1);
    expect(info(toOffice, inFinance)).toEqual([]);
    // Its asker still hears how it ended.
    expect(info({ ...toFinance(null), side: "asker", state: "done", closedSide: "recipient" }, outside)[0]).toMatchObject({ what: "Finance marked it done: Hindi test chapters" });
    // A family's reason for an absence reaches the office only when the Class has no Class teacher, and the office's
    // clerks cannot write the register note: it stays with everyone who reads the office's messages, the admin too.
    const reasonToOffice = {
      ...toOffice,
      state: "done" as const,
      askerKind: "family" as const,
      askerName: "Sunita Mehta",
      askerStaffId: null,
      askerStudentId: "child-aarav",
      aboutStudentId: "child-aarav",
      aboutOn: TODAY,
      title: "Aarav was unwell on 9 November",
    };
    // The button reads "Open" for someone who cannot write that note, and "Add note" for the admin, who can (#953).
    expect(info(reasonToOffice, inFinance)[0]).toMatchObject({ what: "Sunita Mehta says: Aarav was unwell on 9 November", action: "Open" });
    expect(info(reasonToOffice, { ...outside, admin: true })[0]).toMatchObject({ action: "Add note" });
    expect(info(reasonToOffice, outside)).toHaveLength(1);
  });

  it("keeps 30 days of news", () => {
    expect(info(closed({ state: "expired", closedSide: "rahat", closedAt: "2026-10-11T06:00:00Z" }))).toHaveLength(1);
    expect(info(closed({ state: "expired", closedSide: "rahat", closedAt: "2026-10-09T06:00:00Z" }))).toEqual([]);
  });
});

describe("a Class teacher whose own family sent the reason (#934)", () => {
  it("tells Ms Rao, as Kabir's Class teacher, the reason her family sent her, with Add to note while the day can change", () => {
    // Kabir's father wrote it to her by name from the parent side, so it is read with her as its asker.
    const reason = request({
      side: "asker",
      askerKind: "family",
      askerName: "Vikram Rao",
      askerStaffId: null,
      askerStudentId: "kabir",
      aboutStudentId: "kabir",
      aboutOn: TODAY,
      state: "done",
      closedSide: "asker",
      closedAt: "2026-11-09T03:00:00Z",
      title: "Kabir was unwell on 9 November",
    });
    expect(info(reason)).toEqual([
      expect.objectContaining({ what: ABSENCE_WORDS.staff.says("Vikram Rao", "Kabir was unwell on 9 November"), action: ABSENCE_WORDS.staff.addToNote }),
    ]);
    // On her parent side the same reason tells her nothing new: her family sent it.
    expect(info(reason, { ...opts, staffId: null })).toEqual([]);
  });

  it("waits for Ms Rao, as Kabir's Class teacher, on the correction her family sent, by its needed-by day", () => {
    // "Kabir was at school on 8 November", from Kabir's father to her by name: open until she marks him present or
    // answers, read with her as its asker.
    const fix = request({
      side: "asker",
      askerKind: "family",
      askerName: "Vikram Rao",
      askerStaffId: null,
      askerStudentId: "kabir",
      aboutStudentId: "kabir",
      aboutOn: "2026-11-08",
      neededBy: "2026-11-12",
      title: "Kabir was at school on 8 November",
    });
    expect(waiting(fix)).toEqual([expect.objectContaining({ requestId: "r1", dueOn: "2026-11-12", arrived: "Asked" })]);
    // On her parent side it waits for nobody until the school answers.
    expect(waiting(fix, { ...opts, staffId: null })).toEqual([]);
  });

  it("tells Ms Rao no 'Rahat passed it to' line on her staff side when her family's reason moved to her as Kabir's new Class teacher", () => {
    // Rahat never offers a parent themselves, so a reason she sends goes to the office (no co-Class teacher, #1567) and
    // reaches her by name when she takes over as Class teacher after it was sent; the line about the move is the
    // family's, on her parent side.
    const reason = request({
      side: "asker",
      askerKind: "family",
      askerName: "Meera Rao",
      askerStaffId: null,
      askerStudentId: "kabir",
      aboutStudentId: "kabir",
      aboutOn: TODAY,
      state: "done",
      closedSide: "asker",
      closedAt: "2026-11-09T03:00:00Z",
      title: "Kabir was unwell on 9 November",
      recipient: { ...request().recipient!, name: "Meera Rao", label: "Class teacher of 3-A", reachedAt: "2026-11-09T04:00:00Z" },
    });
    expect(info(reason)).toEqual([expect.objectContaining({ what: ABSENCE_WORDS.staff.says("Meera Rao", "Kabir was unwell on 9 November") })]);
    expect(info(reason, { ...opts, staffId: null })).toEqual([
      expect.objectContaining({ what: "Rahat passed it to Meera Rao: Kabir was unwell on 9 November", fromRahat: true }),
    ]);
  });

  const correction = (over: Partial<RequestSummary> = {}) =>
    request({
      side: "asker",
      askerKind: "family",
      askerName: "Vikram Rao",
      askerStaffId: null,
      askerStudentId: "kabir",
      aboutStudentId: "kabir",
      aboutOn: "2026-11-08",
      neededBy: "2026-11-12",
      title: "Kabir was at school on 8 November",
      ...over,
    });

  it("tells Ms Rao, as Kabir's Class teacher, that Kabir's father took back the correction he sent her, as any Class teacher is told", () => {
    const back = correction({ state: "withdrawn", closedSide: "asker", closedAt: "2026-11-09T05:00:00Z" });
    expect(info(back)).toEqual([expect.objectContaining({ what: "Vikram Rao took it back: Kabir was at school on 8 November" })]);
    // Her family took it back: her parent side has nothing to tell her.
    expect(info(back, { ...opts, staffId: null })).toEqual([]);
  });

  // Who closed it, by their sign-in (requests.closed_by): her own Done and Take back are the asking side's too.
  const asRao: RequestNewsOptions = { ...opts, userId: "u-rao" };

  it("never tells Ms Rao in her bell the Done she pressed herself on the correction Kabir's father sent her", () => {
    const done = correction({ state: "done", closedSide: "asker", closedBy: "u-rao", closedAt: "2026-11-09T05:00:00Z" });
    expect(info(done, asRao)).toEqual([]);
  });

  it("tells Ms Rao in her bell that Kabir's father took back his correction, by his name", () => {
    const back = correction({ state: "withdrawn", closedSide: "asker", closedBy: "u-vikram", closedAt: "2026-11-09T05:00:00Z" });
    expect(info(back, asRao)).toEqual([expect.objectContaining({ what: "Vikram Rao took it back: Kabir was at school on 8 November" })]);
  });

  it("tells Ms Rao in her bell the reason Kabir's father sent her, which closed as he sent it, by his name", () => {
    const reason = correction({ neededBy: null, aboutOn: TODAY, state: "done", closedSide: "asker", closedBy: "u-vikram", closedAt: "2026-11-09T03:00:00Z", title: "Kabir was unwell on 9 November" });
    expect(info(reason, asRao)).toEqual([expect.objectContaining({ what: ABSENCE_WORDS.staff.says("Vikram Rao", "Kabir was unwell on 9 November") })]);
  });

  it("never tells Ms Rao in her bell the reason she sent herself, which moved to her as Kabir's new Class teacher", () => {
    const own = correction({ neededBy: null, aboutOn: TODAY, askerName: "Meera Rao", state: "done", closedSide: "asker", closedBy: "u-rao", closedAt: "2026-11-09T03:00:00Z" });
    expect(info(own, asRao)).toEqual([]);
  });

  it("tells Ms Rao once, on her parent side, that the correction her family sent her closed when nobody wrote for seven days", () => {
    const quiet = correction({ state: "expired", closedSide: "rahat", closedAt: "2026-11-09T05:00:00Z" });
    expect(info(quiet)).toEqual([]);
    expect(info(quiet, { ...opts, staffId: null })).toEqual([
      expect.objectContaining({ what: "Nobody wrote for seven days: Kabir was at school on 8 November", fromRahat: true }),
    ]);
  });
});

describe("\"Aarav was at school\" sent to the office, when his Class has no Class teacher (#953)", () => {
  const correction = (over: Partial<RequestSummary> = {}) =>
    request({
      recipient: { ...request().recipient!, kind: "office", staffId: null, name: "The office", label: null, departmentId: "dept-office" },
      askerKind: "family",
      askerName: "Sunita Mehta",
      askerStaffId: null,
      askerStudentId: "child-aarav",
      aboutStudentId: "child-aarav",
      aboutOn: "2026-11-08",
      neededBy: "2026-11-15",
      title: "Aarav was present on 8 November",
      ...over,
    });
  const admin = { ...opts, departments: new Set<string>(), admin: true };

  it("waits for the admin too while nobody is handling it, since the office cannot mark him present", () => {
    expect(waiting(correction(), admin)[0]).toMatchObject({ detail: "For the office · Nobody handling yet", action: "Reply" });
  });

  it("stays on the admin's list after a clerk has opened it, since opening takes it and the clerk still cannot mark him present", () => {
    const taken = correction();
    const opened = { ...taken, recipient: { ...taken.recipient!, claimedBy: "a-clerk" } };
    // It does not say the admin is the one handling it.
    expect(waiting(opened, admin)[0]).toMatchObject({ detail: "For the office", action: "Reply" });
  });

  it("still keeps the office's other messages off the admin's list", () => {
    const question = correction({ askerKind: "staff", aboutOn: null, neededBy: null });
    expect(waiting(question, admin)).toEqual([]);
    const toFinance = correction();
    expect(waiting({ ...toFinance, recipient: { ...toFinance.recipient!, kind: "department" } }, admin)).toEqual([]);
  });

  it("does not wait for a teacher outside the office", () => {
    expect(waiting(correction(), { ...opts, departments: new Set<string>() })).toEqual([]);
  });
});
