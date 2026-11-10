import { describe, expect, it } from "vitest";
import { inBell } from "./items";
import { notTheirChildItems, type RefusedLink } from "./not-their-child";

/** A parent's "This isn't my child" in the office's Waiting for you (requests, R9; #3). */

const TODAY = "2026-11-10";

const link = (over: Partial<RefusedLink> = {}): RefusedLink => ({
  studentId: "child-aarav",
  childName: "Aarav Mehta",
  childLeft: false,
  guardianId: "guardian-sunita",
  guardianName: "Sunita Mehta",
  signInId: "user-1",
  deniedBy: "user-1",
  deniedOn: "2026-11-08",
  ...over,
});

describe("a parent's no in the office's Waiting for you", () => {
  it("is a card that opens the child's record where the email is put right, and rings the bell", () => {
    const [item, ...rest] = notTheirChildItems("dev-school", [link()]);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      key: "admissions:not-their-child:guardian-sunita",
      what: "A parent says Aarav Mehta isn't their child",
      detail: "The sign-in given for Sunita Mehta sees nothing of the family until the email is put right. Check the email with the family.",
      dueOn: null,
      arrivedOn: "2026-11-08",
      arrived: "Sent",
      href: "/dev-school/students/child-aarav#parent-sign-in",
      action: "Check the email",
    });
    expect(inBell(item!, TODAY)).toBe(true);
  });

  it("is one card per parent's sign-in, naming every child it said no to, from the first no", () => {
    const items = notTheirChildItems("dev-school", [
      link({ studentId: "child-ria", childName: "Ria Mehta", deniedOn: "2026-11-09" }),
      link(),
      link({ guardianId: "guardian-rohan", guardianName: "Rohan Gupta", studentId: "child-kabir", childName: "Kabir Gupta", signInId: "user-2", deniedBy: "user-2" }),
    ]);
    expect(items.map((i) => i.what)).toEqual([
      "A parent says Aarav Mehta and Ria Mehta aren't their children",
      "A parent says Kabir Gupta isn't their child",
    ]);
    expect(items[0]).toMatchObject({ arrivedOn: "2026-11-08", href: "/dev-school/students/child-aarav#parent-sign-in" });
  });

  it("goes once the office corrects the email or moves the sign-in: a no counts only for the sign-in that gave it", () => {
    expect(notTheirChildItems("dev-school", [link({ signInId: "user-new" })])).toEqual([]);
    expect(notTheirChildItems("dev-school", [link({ signInId: null })])).toEqual([]);
  });

  it("leaves out a child who has left the school", () => {
    expect(notTheirChildItems("dev-school", [link({ childLeft: true })])).toEqual([]);
  });
});
