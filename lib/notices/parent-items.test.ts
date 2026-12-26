import { describe, expect, it } from "vitest";
import {
  familyNotices,
  joinNames,
  leavesByClear,
  levelShown,
  marksWaiting,
  needsFamily,
  noticeKey,
  PARENT_NOTICE_COPY,
  parentNoticeInformation,
  parentNoticeWaiting,
  repliesOpen,
  type ParentNoticeRow,
} from "./parent-items";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const RIYA = "11111111-2222-3333-4444-555555555555";
const ARJUN = "99999999-8888-7777-6666-555555555555";
const TODAY = "2026-10-29";

/** In the family list's order: Arjun first, as the names sort. */
const NAMES = new Map([
  [ARJUN, "Arjun Sharma"],
  [RIYA, "Riya Sharma"],
]);

function row(over: Partial<ParentNoticeRow> = {}): ParentNoticeRow {
  return {
    notice_id: "n1",
    school_id: SCHOOL,
    student_id: RIYA,
    audience_label: "Parents of the whole school",
    sender_name: "Priya Principal",
    title: "Sports day on Saturday",
    body: "Children come in sports uniform.",
    sent_at: "2026-10-28T04:30:00Z",
    due_on: null,
    lead_days: null,
    level: "waiting",
    asks_reply: false,
    replies_close_on: null,
    withdrawn_at: null,
    done_at: null,
    reply_text: null,
    replied_at: null,
    reminded_at: null,
    ...over,
  };
}

describe("the family's notices", () => {
  it("folds a notice that reached two of the children into one, naming both in the family's order", () => {
    const [n, ...rest] = familyNotices([row({ student_id: RIYA }), row({ student_id: ARJUN })], NAMES);
    expect(rest).toEqual([]);
    expect(n!.children).toEqual([
      { id: ARJUN, name: "Arjun Sharma" },
      { id: RIYA, name: "Riya Sharma" },
    ]);
  });

  it("is done only once every child's row is, from the first press", () => {
    expect(familyNotices([row({ done_at: "2026-10-29T05:00:00Z" }), row({ student_id: ARJUN })], NAMES)[0]!.doneAt).toBeNull();
    expect(
      familyNotices([row({ done_at: "2026-10-29T06:00:00Z" }), row({ student_id: ARJUN, done_at: "2026-10-29T05:00:00Z" })], NAMES)[0]!
        .doneAt,
    ).toBe("2026-10-29T05:00:00Z");
  });

  it("leaves out a child the family list doesn't name, and the newest comes first", () => {
    const notices = familyNotices(
      [row({ notice_id: "old", sent_at: "2026-10-01T04:00:00Z" }), row({ notice_id: "new" }), row({ notice_id: "other", student_id: "x" })],
      NAMES,
    );
    expect(notices.map((n) => n.id)).toEqual(["new", "old"]);
  });

  it("drops the text of a withdrawn notice, and reads a level it doesn't know as information", () => {
    const [n] = familyNotices([row({ withdrawn_at: "2026-10-29T05:00:00Z" })], NAMES);
    expect(n!.body).toBeNull();
    expect(familyNotices([row({ level: "shouting" })], NAMES)[0]!.level).toBe("information");
  });

  it("Mr Rao withdrew Mrs Sharma's notice after she left: Aarav's family reads that Arjun Rao withdrew it; one withdrawn before Rahat kept who did names no one but its sender (#1149)", () => {
    const [byRao] = familyNotices([row({ withdrawn_at: "2026-12-02T05:00:00Z", withdrawn_by_name: "Arjun Rao" })], NAMES);
    expect(byRao!.withdrawnByName).toBe("Arjun Rao");
    const [older] = familyNotices([row({ withdrawn_at: "2026-11-28T05:00:00Z", withdrawn_by_name: null })], NAMES);
    expect(older!.withdrawnByName).toBeNull();
    const [standing] = familyNotices([row({ withdrawn_by_name: "Arjun Rao" })], NAMES);
    expect(standing!.withdrawnByName).toBeNull();
  });
});

describe("in Waiting for you", () => {
  it("holds a notice that needs the family, with its children and school, until a parent presses Done", () => {
    const items = parentNoticeWaiting(familyNotices([row({ student_id: RIYA, due_on: "2026-10-31" }), row({ student_id: ARJUN, due_on: "2026-10-31" })], NAMES), TODAY);
    expect(items).toEqual([
      {
        key: "notice:n1",
        what: "Sports day on Saturday",
        detail: "From Priya Principal · For Arjun Sharma and Riya Sharma",
        dueOn: "2026-10-31",
        arrivedOn: "2026-10-28",
        arrived: "Sent",
        urgent: false,
        href: "/parent/notices/n1",
        action: "Read notice",
        studentId: ARJUN,
        studentIds: [ARJUN, RIYA],
        schoolId: SCHOOL,
      },
    ]);
    expect(parentNoticeWaiting(familyNotices([row({ due_on: "2026-10-31", done_at: "2026-10-29T05:00:00Z" })], NAMES), TODAY)).toEqual([]);
  });

  it("holds one with no deadline until this parent clears it, with Clear beside Read notice and nothing to agree to (Harsh, 22 December 2026, in place of 'I know')", () => {
    const items = parentNoticeWaiting(familyNotices([row({ student_id: RIYA }), row({ student_id: ARJUN })], NAMES), TODAY);
    expect(items).toEqual([
      {
        key: "notice:n1",
        what: "Sports day on Saturday",
        detail: "From Priya Principal · For Arjun Sharma and Riya Sharma",
        dueOn: null,
        arrivedOn: "2026-10-28",
        arrived: "Sent",
        urgent: false,
        href: "/parent/notices/n1",
        action: "Clear",
        clears: true,
        // Clear all takes it too: it asks for no answer (docs/homework.md, "The notifications").
        clearsWithAll: true,
        alsoOpens: "Read notice",
        studentId: ARJUN,
        studentIds: [ARJUN, RIYA],
        schoolId: SCHOOL,
      },
    ]);
    expect(parentNoticeWaiting(familyNotices([row()], NAMES, new Set(["notice:n1"])), TODAY)).toEqual([]);
    expect(JSON.stringify(PARENT_NOTICE_COPY)).not.toContain("I know");
  });

  it("never carries Clear on one with a deadline or one that asks for a reply, and a clear never takes either away", () => {
    const cleared = new Set(["notice:n1"]);
    for (const over of [{ due_on: "2026-11-14" }, { asks_reply: true, replies_close_on: "2026-11-04" }, { due_on: "2026-11-14", asks_reply: true, replies_close_on: "2026-11-04" }]) {
      const [n] = familyNotices([row(over)], NAMES, cleared);
      expect(leavesByClear(n!)).toBe(false);
      expect(n!.cleared).toBeUndefined();
      const [item] = parentNoticeWaiting([n!], TODAY);
      expect(item!.clears).toBeUndefined();
    }
  });

  it("takes the mark off the Notices page as soon as the notice is cleared in the bell, and keeps it on one still waiting for Done", () => {
    const [news] = familyNotices([row()], NAMES);
    const [form] = familyNotices([row({ due_on: "2026-11-14" })], NAMES);
    expect(marksWaiting(news!, TODAY, new Set(["notice:n1"]))).toBe(true);
    expect(marksWaiting(news!, TODAY, new Set())).toBe(false);
    // The list isn't known yet, or couldn't be read: the page goes by its own read.
    expect(marksWaiting(news!, TODAY, null)).toBe(true);
    expect(marksWaiting(form!, TODAY, new Set())).toBe(true);
  });

  it("pins an urgent one, and starts a deadline's the days of work before it", () => {
    const [urgent] = parentNoticeWaiting(familyNotices([row({ level: "urgent" })], NAMES), TODAY);
    expect(urgent!.urgent).toBe(true);
    const [due] = parentNoticeWaiting(familyNotices([row({ due_on: "2026-11-14", lead_days: 6 })], NAMES), TODAY);
    expect(due!.startsBefore).toBe(6);
    expect(due!.detail).toBe("From Priya Principal · For Riya Sharma · About 6 days of work");
  });

  it("comes back into the bell from the day its sender reminded the families, saying so, until a parent presses Done (R10)", () => {
    const reminded = row({ due_on: "2026-11-20", reminded_at: "2026-10-29T06:00:00Z" });
    const [item] = parentNoticeWaiting(familyNotices([reminded], NAMES), TODAY);
    expect(item!.detail).toBe("Reminded on 29 Oct 2026 · From Priya Principal · For Riya Sharma");
    expect(item!.startsBefore).toBe(22);
    // Already in the bell's window, or reminded after the deadline: the bell is as it was.
    const [late] = parentNoticeWaiting(familyNotices([row({ due_on: "2026-10-30", reminded_at: "2026-10-31T06:00:00Z" })], NAMES), TODAY);
    expect(late!.startsBefore).toBeUndefined();
    const [lead] = parentNoticeWaiting(familyNotices([row({ due_on: "2026-10-30", lead_days: 6, reminded_at: "2026-10-29T06:00:00Z" })], NAMES), TODAY);
    expect(lead!.startsBefore).toBe(6);
    expect(parentNoticeWaiting(familyNotices([{ ...reminded, done_at: "2026-10-29T07:00:00Z" }], NAMES), TODAY)).toEqual([]);
    expect(familyNotices([reminded], NAMES)[0]!.remindedAt).toBe("2026-10-29T06:00:00Z");
  });

  it("never holds one for information, or one that was withdrawn", () => {
    expect(parentNoticeWaiting(familyNotices([row({ level: "information" })], NAMES), TODAY)).toEqual([]);
    expect(parentNoticeWaiting(familyNotices([row({ withdrawn_at: "2026-10-29T05:00:00Z" })], NAMES), TODAY)).toEqual([]);
  });
});

// Decision 11: "Overdue until done or closed by the sender" (should-have a46).
describe("a deadline item its sender closed after the deadline", () => {
  const overdue = row({ due_on: "2026-10-27", sent_at: "2026-10-20T04:30:00Z" });
  const closed = { ...overdue, closed_at: "2026-10-29T05:00:00Z", closed_by_name: "Mrs Rao" };

  it("waits for Riya's family while overdue, and leaves Waiting for you once Mrs Rao closes it", () => {
    expect(parentNoticeWaiting(familyNotices([overdue], NAMES), TODAY)).toHaveLength(1);
    expect(parentNoticeWaiting(familyNotices([closed], NAMES), TODAY)).toEqual([]);
    expect(needsFamily(familyNotices([closed], NAMES)[0]!, TODAY)).toBe(false);
  });

  it("keeps its words and says who closed it and when", () => {
    const [n] = familyNotices([closed], NAMES);
    expect(n).toMatchObject({ body: "Children come in sports uniform.", closedAt: "2026-10-29T05:00:00Z", closedByName: "Mrs Rao" });
    expect(familyNotices([overdue], NAMES)[0]).toMatchObject({ closedAt: null, closedByName: null });
  });

  it("takes no reply once closed, though replies would still be open", () => {
    const asks = { ...closed, asks_reply: true, replies_close_on: "2026-11-04" };
    expect(repliesOpen(familyNotices([asks], NAMES)[0]!, TODAY)).toBe(false);
    expect(parentNoticeWaiting(familyNotices([asks], NAMES), TODAY)).toEqual([]);
  });

  // Found in the browser walk of 22 December 2026: Riya's page said "Closed by
  // Mrs Rao ... It no longer needs anything from you" beside "Needs you".
  it("no longer says Needs you on Riya's page once Mrs Rao closes it, unless her family had already done it", () => {
    expect(levelShown(familyNotices([overdue], NAMES)[0]!)).toBe(true);
    expect(levelShown(familyNotices([closed], NAMES)[0]!)).toBe(false);
    const doneFirst = { ...closed, done_at: "2026-10-26T09:00:00Z" };
    expect(levelShown(familyNotices([doneFirst], NAMES)[0]!)).toBe(true);
  });
});

describe("a notice that asks the family for a reply", () => {
  const asks = (over: Partial<ParentNoticeRow> = {}) =>
    row({ asks_reply: true, replies_close_on: "2026-11-04", ...over });

  it("waits with Reply until a parent replies, and the reply is the family's", () => {
    const [item] = parentNoticeWaiting(familyNotices([asks()], NAMES), TODAY);
    expect(item).toMatchObject({ action: "Reply", href: "/parent/notices/n1" });
    const [n] = familyNotices([asks({ reply_text: "We'll come.", replied_at: "2026-10-29T05:00:00Z", done_at: "2026-10-29T05:00:00Z" })], NAMES);
    expect(n!.reply).toEqual({ text: "We'll come.", at: "2026-10-29T05:00:00Z" });
    expect(parentNoticeWaiting([n!], TODAY)).toEqual([]);
  });

  it("stops waiting once replies close with none, and the close day is the last day to reply", () => {
    const notices = familyNotices([asks()], NAMES);
    expect(parentNoticeWaiting(notices, "2026-11-04")).toHaveLength(1);
    expect(parentNoticeWaiting(notices, "2026-11-05")).toEqual([]);
    expect(repliesOpen(notices[0]!, "2026-11-05")).toBe(false);
  });

  it("carries no close day on a notice that asked for nothing", () => {
    expect(familyNotices([row({ replies_close_on: "2026-11-04" })], NAMES)[0]).toMatchObject({ asksReply: false, repliesCloseOn: null, reply: null });
  });
});

describe("whether a notice still needs the family, for the Notices page (#448)", () => {
  const one = (over: Partial<ParentNoticeRow> = {}) => familyNotices([row(over)], NAMES)[0]!;

  it("is true for one that asks something and is not done", () => {
    expect(needsFamily(one(), TODAY)).toBe(true);
    expect(needsFamily(one({ level: "urgent" }), TODAY)).toBe(true);
  });

  it("is false once done, for information, or withdrawn", () => {
    expect(needsFamily(one({ done_at: "2026-10-28T06:00:00Z" }), TODAY)).toBe(false);
    expect(needsFamily(one({ level: "information" }), TODAY)).toBe(false);
    expect(needsFamily(one({ withdrawn_at: "2026-10-28T06:00:00Z" }), TODAY)).toBe(false);
  });

  it("follows a reply: waiting while replies are open, not once replied or closed", () => {
    expect(needsFamily(one({ asks_reply: true, replies_close_on: "2026-11-04" }), TODAY)).toBe(true);
    expect(
      needsFamily(one({ asks_reply: true, replies_close_on: "2026-11-04", reply_text: "Yes", replied_at: "2026-10-28T06:00:00Z" }), TODAY),
    ).toBe(false);
    expect(needsFamily(one({ asks_reply: true, replies_close_on: "2026-10-28" }), TODAY)).toBe(false);
  });

  it("agrees with Waiting for you", () => {
    const notices = familyNotices(
      [row({ notice_id: "a" }), row({ notice_id: "b", level: "information" }), row({ notice_id: "c", done_at: "2026-10-28T06:00:00Z" })],
      NAMES,
    );
    expect(notices.filter((n) => needsFamily(n, TODAY)).map((n) => n.id)).toEqual(
      parentNoticeWaiting(notices, TODAY).map((i) => i.key.replace("notice:", "")),
    );
  });
});

describe("in For your information", () => {
  it("holds a notice for information for 30 days, with the same key a clear names", () => {
    const notices = familyNotices(
      [
        row({ notice_id: "recent", level: "information" }),
        row({ notice_id: "stale", level: "information", sent_at: "2026-09-28T04:00:00Z" }),
        row({ notice_id: "asks", level: "waiting" }),
      ],
      NAMES,
    );
    const items = parentNoticeInformation(notices, TODAY);
    expect(items.map((i) => i.key)).toEqual([noticeKey("recent")]);
    expect(items[0]).toMatchObject({ arrivedAt: "2026-10-28T04:30:00Z", href: "/parent/notices/recent", studentIds: [RIYA] });
  });
});

describe("the words", () => {
  it("names the children as a parent would", () => {
    expect(joinNames(["Riya"])).toBe("Riya");
    expect(joinNames(["Arjun", "Riya"])).toBe("Arjun and Riya");
    expect(joinNames(["Arjun", "Riya", "Kabir"])).toBe("Arjun, Riya and Kabir");
  });

  it("says one day of work as a parent would", () => {
    expect(PARENT_NOTICE_COPY.page.dueWithLead("14 November 2026", 1)).toBe("Deadline: 14 November 2026, about 1 day of work");
    expect(PARENT_NOTICE_COPY.lead(6)).toBe("About 6 days of work");
  });

  it("carries no exclamation mark", () => {
    const strings = Object.values(PARENT_NOTICE_COPY.page).flatMap((v) =>
      typeof v === "string" ? [v] : typeof v === "object" ? Object.values(v) : [],
    );
    expect(strings.length).toBeGreaterThan(8);
    expect(strings.filter((s) => s.includes("!"))).toEqual([]);
  });
});
