import { describe, expect, it } from "vitest";
import { askAdminHref, offersSetup } from "./ask-admin";

/** "Ask the admin" from Your responsibilities, and the set-up pages on the admin's side (requests, R9). */

describe("asking the admin", () => {
  it("opens New message to the admin", () => {
    expect(askAdminHref("dev-school")).toBe("/dev-school/messages/new?setup=1");
  });

  it("offers the set-up pages to the admin on their side of a colleague's open conversation only", () => {
    const r = { side: "recipient" as const, askerKind: "staff", state: "open" };
    expect(offersSetup(r, true)).toBe(true);
    expect(offersSetup(r, false)).toBe(false);
    expect(offersSetup({ ...r, side: "asker" }, true)).toBe(false);
    expect(offersSetup({ ...r, askerKind: "family" }, true)).toBe(false);
    expect(offersSetup({ ...r, state: "done" }, true)).toBe(false);
  });
});
