import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { staffCopy } from "./copy";
import { LEFT_SIGNED_IN, saidOnArrival, staffListAfterRemoval } from "./left";

const copy = staffCopy(DEFAULT_TERMS);
const NOTE = "Rahat couldn't sign them out of their devices just now, but they can no longer open your school's pages.";

describe("a removal from the person's own page (#900)", () => {
  it("goes to the Staff list, which tells the admin that Rahat couldn't sign the removed person out", () => {
    const to = staffListAfterRemoval("dev-school", NOTE);
    expect(to).toBe(`/dev-school/admin/staff/people?left=${LEFT_SIGNED_IN}`);
    const left = new URL(to, "https://app.userahat.com").searchParams.get("left") ?? undefined;
    expect(saidOnArrival(left, copy)).toBe(`Removed. ${NOTE}`);
  });

  it("goes to the Staff list with nothing to add when the sign-out went through, as before", () => {
    expect(staffListAfterRemoval("dev-school", undefined)).toBe("/dev-school/admin/staff/people");
    expect(saidOnArrival(undefined, copy)).toBeNull();
  });

  it("says nothing for any other word in the address, so a link cannot make the list say something", () => {
    expect(saidOnArrival("Rahat removed everyone", copy)).toBeNull();
    expect(saidOnArrival([LEFT_SIGNED_IN, LEFT_SIGNED_IN], copy)).toBeNull();
  });
});
