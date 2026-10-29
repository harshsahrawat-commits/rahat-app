import { describe, expect, it } from "vitest";
import { bellCount, inBell, inOrder } from "@/lib/waiting/items";
import {
  noticeInfoItems,
  noticeWaitingItems,
  schoolNewsItems,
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
  it("waits for them until they press Done or I know, never once it is withdrawn", () => {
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
      action: "Read the notice",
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
