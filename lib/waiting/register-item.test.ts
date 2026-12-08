import { describe, expect, it } from "vitest";
import { isSunday, registerItem, type RegisterToday } from "./register-item";

// A Tuesday, inside the session.
const TODAY = "2026-11-10";
const SESSION = { startsOn: "2026-04-01", endsOn: "2027-03-31" };

function register(over: Partial<RegisterToday> = {}): RegisterToday {
  return { sectionId: "s1", label: "8-B", children: 35, marked: 0, session: SESSION, openToday: true, ...over };
}

describe("today's register in Waiting for you", () => {
  it("waits, due today, until every child is marked", () => {
    const item = registerItem("dev-school", register(), TODAY);
    expect(item).toMatchObject({
      key: "register:s1:2026-11-10",
      what: "Your class: 8-B",
      detail: "Today's attendance: not taken yet",
      dueOn: TODAY,
      href: "/dev-school/sections/s1/attendance",
      action: "Take attendance",
      urgent: false,
      arrived: null,
    });
    expect(registerItem("dev-school", register({ marked: 12 }), TODAY)?.detail).toBe("Today's attendance: 12 of 35 marked");
  });

  it("leaves the list once every child is marked", () => {
    expect(registerItem("dev-school", register({ marked: 35 }), TODAY)).toBeNull();
  });

  it("isn't there for a Section with no children placed today", () => {
    expect(registerItem("dev-school", register({ children: 0 }), TODAY)).toBeNull();
  });

  it("isn't there outside the Section's session, or without one", () => {
    expect(registerItem("dev-school", register({ session: { startsOn: "2027-04-01", endsOn: "2028-03-31" } }), TODAY)).toBeNull();
    expect(registerItem("dev-school", register({ session: { startsOn: "2025-04-01", endsOn: "2026-03-31" } }), TODAY)).toBeNull();
    expect(registerItem("dev-school", register({ session: null }), TODAY)).toBeNull();
  });

  it("isn't there on a day the school is closed for the Section's Class", () => {
    expect(registerItem("dev-school", register({ openToday: false }), TODAY)).toBeNull();
  });

  it("knows a Sunday, for the parent's line", () => {
    expect(isSunday("2026-11-15")).toBe(true);
    expect(isSunday("2026-11-14")).toBe(false);
  });

  it("tells Mr Dev, named for the day, to take 3-A's attendance today (audit F-046)", () => {
    const item = registerItem("dev-school", register({ label: "3-A", why: "named" }), TODAY);
    expect(item).toMatchObject({
      key: "register:s1:2026-11-10",
      what: "Take 3-A's attendance today",
      detail: "You were named to take it today. Today's attendance: not taken yet",
      dueOn: TODAY,
      href: "/dev-school/sections/s1/attendance",
    });
  });

  it("tells Mr Arun, whose lesson is 3-A's first today, that no one has taken its attendance yet (audit F-266)", () => {
    expect(registerItem("dev-school", register({ label: "3-A", why: "first_lesson" }), TODAY)).toMatchObject({
      what: "No one has taken 3-A's attendance yet",
      detail: "Your lesson is its first today, so you can take it. Today's attendance: not taken yet",
      href: "/dev-school/sections/s1/attendance",
    });
    // Once he has marked some children himself, it is his to finish.
    expect(registerItem("dev-school", register({ label: "3-A", why: "first_lesson", marked: 12 }), TODAY)).toMatchObject({
      what: "Take 3-A's attendance today",
      detail: "Your lesson is its first today, so you can take it. Today's attendance: 12 of 35 marked",
    });
    expect(registerItem("dev-school", register({ why: "first_lesson", marked: 35 }), TODAY)).toBeNull();
  });
});
