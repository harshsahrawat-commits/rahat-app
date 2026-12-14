// "Request change" on Part A of a staff member's page (the memory page plan,
// task P6; Harsh's decision 4 of 14 December 2026: "Mrs. Sharma can ...
// request changes in part A"). It is hers, on her own page only, and opens New
// message to the school's admin, as something to do titled "My page"; the
// admin, who changes these records in School set-up, is not offered it.

import { describe, expect, it } from "vitest";
import { ASK_CHANGE_WORDS, askChangeHref, offersAskChange, pageIdFrom } from "./ask-change";

const SHARMA = "22222222-2222-4222-8222-222222222222";

describe("Request change on a staff member's page", () => {
  it("Mrs Sharma's Request change opens a message to the admin titled 'My page'", () => {
    expect(askChangeHref("dev-school", SHARMA)).toBe(`/dev-school/messages/new?page=${SHARMA}`);
    expect(ASK_CHANGE_WORDS.title).toBe("My page");
    expect(ASK_CHANGE_WORDS.heading).toBe("Ask the admin to change your page");
  });

  it("is offered on her own page to every member of staff but the admin", () => {
    for (const role of ["teacher", "principal", "office", "counselor", "custom"]) expect(offersAskChange(role, true), role).toBe(true);
    expect(offersAskChange("admin", true)).toBe(false);
  });

  it("Sunita reading Mrs Sharma's page is not offered Request change: only Mrs Sharma asks for changes to her page", () => {
    for (const role of ["teacher", "principal", "office", "counselor", "custom", "admin"]) expect(offersAskChange(role, false), role).toBe(false);
  });

  it("reads only a person's id from the address", () => {
    expect(pageIdFrom(SHARMA.toUpperCase())).toBe(SHARMA);
    expect(pageIdFrom("not-an-id")).toBeNull();
    expect(pageIdFrom([SHARMA])).toBeNull();
    expect(pageIdFrom(undefined)).toBeNull();
  });
});
