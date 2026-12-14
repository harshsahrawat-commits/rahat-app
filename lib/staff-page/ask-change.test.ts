// "Request change" on Part A of a staff member's page (the memory page plan,
// task P6; Harsh's decision 4 of 14 December 2026: "Mrs. Sharma can ...
// request changes in part A"). It opens New message to the school's admin,
// as something to do, titled by whose page it is; the admin, who changes
// these records in School set-up, is not offered it.

import { describe, expect, it } from "vitest";
import { askChangeHref, askChangeWords, offersAskChange, pageIdFrom } from "./ask-change";

const SHARMA = "22222222-2222-4222-8222-222222222222";

describe("Request change on a staff member's page", () => {
  it("Mrs Sharma's Request change opens a message to the admin titled 'My page'", () => {
    expect(askChangeHref("dev-school", SHARMA)).toBe(`/dev-school/messages/new?page=${SHARMA}`);
    const own = askChangeWords("Meena Sharma", true);
    expect(own.title).toBe("My page");
    expect(own.heading).toBe("Ask the admin to change your page");
  });

  it("A colleague's Request change on Mrs Sharma's page is titled by her name", () => {
    const theirs = askChangeWords("Meena Sharma", false);
    expect(theirs.title).toBe("Meena Sharma's page");
    expect(theirs.heading).toBe("Ask the admin to change Meena Sharma's page");
    expect(theirs.back).toBe("Meena Sharma");
  });

  it("is offered to every member of staff but the admin", () => {
    for (const role of ["teacher", "principal", "office", "counselor", "custom"]) expect(offersAskChange(role), role).toBe(true);
    expect(offersAskChange("admin")).toBe(false);
  });

  it("reads only a person's id from the address", () => {
    expect(pageIdFrom(SHARMA.toUpperCase())).toBe(SHARMA);
    expect(pageIdFrom("not-an-id")).toBeNull();
    expect(pageIdFrom([SHARMA])).toBeNull();
    expect(pageIdFrom(undefined)).toBeNull();
  });
});
