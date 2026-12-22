import { describe, expect, it } from "vitest";
import { bellCount, inBell, inOrder } from "@/lib/waiting/items";
import {
  noticeInfoItems,
  noticeWaitingItems,
  readByOpening,
  replyInfoItems,
  schoolNewsItems,
  type AskedReply,
  type StaffChange,
  type StaffNoticeRow,
} from "./staff-items";

/**
 * Notices as a member of staff receives them, without the database: which
 * list each lands in, when it enters the bell, and what "What's happening in
 * school" holds. Which notices reach whom is proven in the tenant-isolation
 * suite.
 */

const TODAY = "2026-10-29";
const ME = "00000000-0000-4000-8000-0000000000aa";

let n = 0;
function row(patch: Partial<StaffNoticeRow>): StaffNoticeRow {
  n += 1;
  return {
    notice_id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    audience: "staff",
    audience_label: "All staff",
    sender_name: "Ritu Sharma",
    sent_by_me: false,
    title: `Notice ${n}`,
    body: "Text.",
    sent_at: "2026-10-29T04:30:00Z",
    due_on: null,
    lead_days: null,
    level: "waiting",
    withdrawn_at: null,
    for_me: true,
    done_at: null,
    sender_staff_id: "00000000-0000-4000-8000-0000000000bb",
    reminded_at: null,
    withdrawn_by_name: null,
    ...patch,
  };
}

function change(patch: Partial<StaffChange>): StaffChange {
  return {
    staffId: "00000000-0000-4000-8000-0000000000bb",
    name: "Neha Kapoor",
    designation: "PGT",
    joinedOn: null,
    leftOn: null,
    createdAt: "2026-10-28T06:00:00Z",
    updatedAt: "2026-10-28T06:00:00Z",
    ...patch,
  };
}

describe("a notice that needs the person", () => {
  it("waits for them until they press Done, never once it is withdrawn", () => {
    const due = row({ title: "Submit the marks", due_on: "2026-11-14" });
    const urgent = row({ title: "School closed tomorrow", level: "urgent" });
    const done = row({ due_on: "2026-11-14", done_at: "2026-10-29T06:00:00Z" });
    const withdrawn = row({ level: "urgent", withdrawn_at: "2026-10-29T05:00:00Z" });
    const info = row({ level: "information" });
    const notMine = row({ audience: "school", audience_label: "Parents of the whole school", for_me: false });
    const items = noticeWaitingItems("sunrise", [due, urgent, done, withdrawn, info, notMine]);
    expect(items.map((i) => i.what)).toEqual(["Submit the marks", "School closed tomorrow"]);
    expect(items[0]).toMatchObject({
      key: `notice:${due.notice_id}`,
      detail: "From Ritu Sharma, to All staff",
      dueOn: "2026-11-14",
      arrivedOn: "2026-10-29",
      urgent: false,
      href: `/sunrise/notices/${due.notice_id}`,
      action: "Read notice",
    });
    expect(inOrder(items, TODAY).map((i) => i.what)).toEqual(["School closed tomorrow", "Submit the marks"]);
  });

  it("enters the bell its days of work before the deadline, or the usual two days without them", () => {
    const [six] = noticeWaitingItems("s", [row({ due_on: "2026-11-04", lead_days: 6 })]);
    const [plain] = noticeWaitingItems("s", [row({ due_on: "2026-11-04" })]);
    expect(six!.detail).toBe("From Ritu Sharma, to All staff · About 6 days of work");
    expect(inBell(six!, TODAY)).toBe(true);
    expect(inBell(plain!, TODAY)).toBe(false);
    expect(inBell(plain!, "2026-11-02")).toBe(true);
  });

  it("comes back into the bell from the day its sender reminded them, saying so, until they press Done (R10)", () => {
    const reminded = row({ due_on: "2026-11-20", reminded_at: "2026-10-29T06:00:00Z" });
    const [item] = noticeWaitingItems("s", [reminded]);
    expect(item!.detail).toBe("Reminded on 29 Oct 2026 · From Ritu Sharma, to All staff");
    expect(inBell(item!, TODAY)).toBe(true);
    expect(inBell(item!, "2026-10-28")).toBe(false);
    // Already in the bell's window, or reminded after the deadline: the bell is as it was.
    const [late] = noticeWaitingItems("s", [row({ due_on: "2026-10-30", reminded_at: "2026-10-31T06:00:00Z" })]);
    expect(late!.startsBefore).toBeUndefined();
    expect(noticeWaitingItems("s", [{ ...reminded, done_at: "2026-10-29T07:00:00Z" }])).toEqual([]);
  });

  it("counts an undated one in the bell from the day it was sent, and an urgent one always", () => {
    const items = noticeWaitingItems("s", [row({}), row({ level: "urgent", due_on: "2026-12-20" })]);
    expect(bellCount(items, TODAY)).toBe(2);
    expect(items[0]!.arrived).toBe("Sent");
  });
});

describe("a notice for the person's information", () => {
  it("stays 30 days, and never one that needs them, was withdrawn, or reached someone else", () => {
    const fresh = row({ level: "information", title: "Sports day photos" });
    const old = row({ level: "information", sent_at: "2026-09-28T04:30:00Z" });
    const edge = row({ level: "information", sent_at: "2026-09-30T04:30:00Z" });
    const items = noticeInfoItems("sunrise", [
      fresh,
      old,
      edge,
      row({}),
      row({ level: "information", withdrawn_at: "2026-10-29T05:00:00Z" }),
      row({ level: "information", for_me: false, audience: "school" }),
    ], TODAY);
    expect(items.map((i) => i.key)).toEqual([`notice:${fresh.notice_id}`, `notice:${edge.notice_id}`]);
    expect(items[0]).toMatchObject({ what: "Sports day photos", arrivedAt: fresh.sent_at, href: `/sunrise/notices/${fresh.notice_id}` });
  });
});

describe("a notice that only gives news is read by opening it (Harsh, 22 December 2026)", () => {
  const read = { done_at: "2026-10-29T06:00:00Z" };

  it("is one that needs them but names no day, urgent or not", () => {
    expect(readByOpening(row({}))).toBe(true);
    expect(readByOpening(row({ level: "urgent" }))).toBe(true);
    expect(readByOpening(row({ due_on: "2026-11-14" }))).toBe(false);
    expect(readByOpening(row({ level: "information" }))).toBe(false);
    expect(readByOpening(row({ for_me: false }))).toBe(false);
    expect(readByOpening(row({ withdrawn_at: "2026-10-29T05:00:00Z" }))).toBe(false);
  });

  it("Mrs Rao opens School closed tomorrow: it leaves Waiting for you, and stays under For your information as read", () => {
    const opened = row({ title: "School closed tomorrow", level: "urgent", ...read });
    expect(noticeWaitingItems("sunrise", [opened])).toEqual([]);
    expect(noticeInfoItems("sunrise", [opened], TODAY)).toEqual([
      {
        key: `notice:${opened.notice_id}`,
        what: "School closed tomorrow",
        detail: "Read on 29 Oct 2026 · From Ritu Sharma, to All staff",
        arrivedAt: opened.sent_at,
        read: true,
        href: `/sunrise/notices/${opened.notice_id}`,
        action: "Read notice",
      },
    ]);
  });

  it("stays 30 days from the day it was read, and one with a deadline they marked done is in neither list", () => {
    const old = row({ sent_at: "2026-08-01T04:30:00Z", ...read });
    expect(noticeInfoItems("s", [old], "2026-11-27")).toHaveLength(1);
    expect(noticeInfoItems("s", [old], "2026-11-28")).toEqual([]);
    expect(noticeInfoItems("s", [row({ due_on: "2026-11-14", ...read })], TODAY)).toEqual([]);
    expect(noticeInfoItems("s", [row({ withdrawn_at: "2026-10-29T07:00:00Z", ...read })], TODAY)).toEqual([]);
  });
});

describe("What's happening in school", () => {
  it("holds what the whole school's parents were told, unless the person sent it or it reached them", () => {
    const told = row({ audience: "school", audience_label: "Parents of the whole school", for_me: false, title: "Annual day on 14 Nov" });
    const items = schoolNewsItems(
      "sunrise",
      [
        told,
        row({ audience: "school", for_me: false, sent_by_me: true }),
        row({ audience: "school", for_me: false, withdrawn_at: "2026-10-29T05:00:00Z" }),
        row({ audience: "school", for_me: false, sent_at: "2026-09-01T04:30:00Z" }),
        row({ audience: "section", audience_label: "Parents of 8-B", for_me: false }),
        row({}),
      ],
      [],
      ME,
      TODAY,
    );
    expect(items).toEqual([
      {
        key: `school-notice:${told.notice_id}`,
        what: "Annual day on 14 Nov",
        detail: "From Ritu Sharma, to Parents of the whole school",
        arrivedAt: told.sent_at,
        href: `/sunrise/notices/${told.notice_id}`,
      },
    ]);
  });

  it("says who joins and who leaves, for 30 days after the day, never the person themselves", () => {
    const items = schoolNewsItems(
      "sunrise",
      [],
      [
        change({ joinedOn: "2026-11-03" }),
        change({ staffId: "b2", name: "Arjun Mehta", designation: null, joinedOn: "2026-10-20" }),
        change({ staffId: "b3", name: "Mr Rao", designation: "TGT", joinedOn: "2019-06-01", leftOn: "2026-10-31", updatedAt: "2026-10-29T03:00:00Z" }),
        change({ staffId: "b4", name: "Ms Iyer", leftOn: "2026-10-10", updatedAt: "2026-10-01T03:00:00Z" }),
        change({ staffId: "b5", name: "Long gone", leftOn: "2026-09-20" }),
        change({ staffId: ME, name: "Me", joinedOn: "2026-10-29" }),
      ],
      ME,
      TODAY,
    );
    expect(items.map((i) => i.what)).toEqual([
      "Mr Rao's last day is 31 Oct 2026",
      "Arjun Mehta joined on 20 Oct 2026",
      "Neha Kapoor joins on 3 Nov 2026 as PGT",
      "Ms Iyer's last day was 10 Oct 2026",
    ]);
    expect(items.every((i) => i.href === null)).toBe(true);
    expect(items[0]!.key).toBe("staff-leaves:b3:2026-10-31");
  });
});

describe("a reply to a notice the person sent", () => {
  const asked = (patch: Partial<AskedReply> = {}): AskedReply => ({
    noticeId: "n9",
    title: "Trip form",
    audienceLabel: "Aarav Sharma's parents",
    sentAt: "2026-10-20T04:30:00Z",
    dueOn: null,
    repliedAt: null,
    ...patch,
  });

  it("comes back to them in For your information when the family replies", () => {
    expect(replyInfoItems("sunrise", [asked({ repliedAt: "2026-10-28T05:00:00Z" })], TODAY)).toEqual([
      {
        key: "notice-reply:n9",
        what: "Aarav Sharma's parents replied",
        detail: "Trip form",
        arrivedAt: "2026-10-28T05:00:00Z",
        href: "/sunrise/notices/n9",
        action: "Read reply",
      },
    ]);
  });

  it("says when replies closed with none, from the day after the last day, and not before", () => {
    // Sent 20 October: the last day to reply is 27 October.
    const [item] = replyInfoItems("sunrise", [asked()], TODAY);
    expect(item).toMatchObject({
      key: "notice-no-reply:n9",
      what: "No reply from Aarav Sharma's parents",
      detail: "Trip form · Replies closed on 27 Oct 2026",
      arrivedAt: "2026-10-27T18:30:00.000Z",
      action: "Open notice",
    });
    expect(replyInfoItems("sunrise", [asked()], "2026-10-27")).toEqual([]);
    // A later deadline keeps replies open until it.
    expect(replyInfoItems("sunrise", [asked({ dueOn: "2026-11-02" })], TODAY)).toEqual([]);
  });

  it("is gone 30 days after", () => {
    expect(replyInfoItems("sunrise", [asked({ repliedAt: "2026-09-20T05:00:00Z" })], TODAY)).toEqual([]);
    expect(replyInfoItems("sunrise", [asked({ sentAt: "2026-09-10T04:30:00Z" })], TODAY)).toEqual([]);
  });
});
