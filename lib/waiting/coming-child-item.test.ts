import { describe, expect, it } from "vitest";
import type { ComingChild } from "@/lib/school/coming-to-my-class";
import { COMING_CHILD_COPY, comingChildItem, comingChildItems } from "./coming-child-item";

/** Rahat's note to a Class teacher the day before a new child starts. */

const TODAY = "2026-11-10"; // a Tuesday

const child = (over: Partial<ComingChild> = {}): ComingChild => ({
  studentId: "child-aarav",
  name: "Aarav Mehta",
  admissionNo: "2026-117",
  sectionId: "sec-4a",
  sectionLabel: "4-A",
  kind: "joins",
  firstDay: "2026-11-11",
  midSession: true,
  movedFrom: null,
  arrivedAt: "2026-11-09T18:30:00.000Z",
  ...over,
});

describe("the note the day before a child starts", () => {
  it("says who joins which Section tomorrow, the first day, and that their record opens then, from Rahat", () => {
    expect(comingChildItem("sunrise", child(), TODAY)).toEqual({
      key: "coming-child:child-aarav:joins:2026-11-11",
      what: "Aarav Mehta joins 4-A tomorrow",
      detail: "First day 11 Nov 2026, mid-session · Admission no. 2026-117 · Their record opens to you that day",
      arrivedAt: "2026-11-09T18:30:00.000Z",
      href: "/sunrise/classes/sections/sec-4a",
      action: "Open 4-A",
      fromRahat: true,
    });
  });

  it("names the weekday within the week, and the date further off", () => {
    expect(COMING_CHILD_COPY.when("2026-11-16", "2026-11-12")).toBe("on Monday");
    expect(COMING_CHILD_COPY.when("2026-12-01", "2026-11-12")).toBe("on 1 Dec 2026");
  });

  it("says a moving child moves in, and from where", () => {
    const item = comingChildItem("sunrise", child({ kind: "moves", movedFrom: "4-B", midSession: false, admissionNo: null }), TODAY);
    expect(item.what).toBe("Aarav Mehta moves into 4-A tomorrow");
    expect(item.detail).toBe("First day 11 Nov 2026, from 4-B");
    expect(item.key).toBe("coming-child:child-aarav:moves:2026-11-11");
  });
});

describe("several children starting together", () => {
  it("share one note per Section and first day, by name, the earliest first", () => {
    const items = comingChildItems(
      "sunrise",
      [
        child({ studentId: "c-riya", name: "Riya Sharma", arrivedAt: "2026-11-09T18:30:00.000Z" }),
        child({ studentId: "c-later", name: "Zoya Khan", firstDay: "2026-11-16", sectionId: "sec-4b", sectionLabel: "4-B" }),
        child({ studentId: "c-aarav", name: "Aarav Mehta", arrivedAt: "2026-11-10T04:00:00.000Z" }),
        child({ studentId: "c-kabir", name: "Kabir Rao" }),
      ],
      TODAY,
    );
    expect(items.map((i) => i.what)).toEqual(["3 children join 4-A tomorrow", "Zoya Khan joins 4-B on Monday"]);
    expect(items[0]).toMatchObject({
      detail: "First day 11 Nov 2026 · Aarav Mehta, Kabir Rao and Riya Sharma · Their records open to you that day",
      arrivedAt: "2026-11-10T04:00:00.000Z",
      href: "/sunrise/classes/sections/sec-4a",
      fromRahat: true,
    });
    expect(items[0]!.key).toMatch(/^coming-children:sec-4a:2026-11-11:[0-9a-z]+$/);
  });

  it("lists four names and how many more, says start in for joins and moves together, and makes a new key for another child", () => {
    const six = ["A", "B", "C", "D", "E", "F"].map((n, i) => child({ studentId: `c-${i}`, name: `${n} Child`, kind: i === 0 ? "moves" : "joins" }));
    const [note] = comingChildItems("sunrise", six, TODAY);
    expect(note!.what).toBe("6 children start in 4-A tomorrow");
    expect(note!.detail).toBe("First day 11 Nov 2026 · A Child, B Child, C Child, D Child and 2 more · Their records open to you that day");
    const [five] = comingChildItems("sunrise", six.slice(0, 5), TODAY);
    expect(five!.key).not.toBe(note!.key);
  });
});
