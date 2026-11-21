import { describe, expect, it } from "vitest";
import { askAdminHref, offersSetup } from "./ask-admin";

/** "Ask the admin" from Your responsibilities, and the set-up pages on the admin's side (requests, R9). */

describe("asking the admin", () => {
  it("opens New message to the admin", () => {
    expect(askAdminHref("dev-school")).toBe("/dev-school/messages/new?setup=1");
  });

  it("offers the set-up pages to the admin on their side of a colleague's open conversation to them only", () => {
    const me = "11111111-1111-4111-8111-111111111111";
    const r = { side: "recipient" as const, askerKind: "staff", state: "open", recipient: { kind: "staff", staffId: me } };
    expect(offersSetup(r, true, me)).toBe(true);
    expect(offersSetup(r, false, me)).toBe(false);
    expect(offersSetup({ ...r, side: "asker" }, true, me)).toBe(false);
    expect(offersSetup({ ...r, askerKind: "family" }, true, me)).toBe(false);
    expect(offersSetup({ ...r, state: "done" }, true, me)).toBe(false);
  });

  it("does not offer them on a department's conversation the admin reads, the office's included (#935)", () => {
    const me = "11111111-1111-4111-8111-111111111111";
    const base = { side: "recipient" as const, askerKind: "staff", state: "open" };
    expect(offersSetup({ ...base, recipient: { kind: "office", staffId: null } }, true, me)).toBe(false);
    expect(offersSetup({ ...base, recipient: { kind: "department", staffId: null } }, true, me)).toBe(false);
    expect(offersSetup({ ...base, recipient: { kind: "staff", staffId: "22222222-2222-4222-8222-222222222222" } }, true, me)).toBe(false);
    expect(offersSetup({ ...base, recipient: null }, true, me)).toBe(false);
  });
});
