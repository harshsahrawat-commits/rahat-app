import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SIGN_IN_ADDRESS_CASES } from "@/lib/test-utils/sign-in-address-cases";
import { checkHandOn, handedOn, handOnRefusal } from "./hand-on";

// The hand-over's own migration: every refusal it raises is put into words here.
const MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261223150000_the_admin_account_handed_on.sql"),
  "utf8",
);

describe("handing the admin account on, before the database is asked", () => {
  it("takes Kavita's name tidied and her address in small letters", () => {
    expect(checkHandOn({ name: "  Kavita \t Rao ", email: " Kavita.Rao@Example.TEST " })).toEqual({ ok: true, name: "Kavita Rao", email: "kavita.rao@example.test" });
  });

  it("refuses no name, a name over 80 characters, and an address that is not one or is longer than the database takes", () => {
    expect(checkHandOn({ name: "", email: "k@example.test" })).toMatchObject({ ok: false, field: "name" });
    expect(checkHandOn({ name: "K".repeat(80), email: "k@example.test" })).toMatchObject({ ok: true });
    expect(checkHandOn({ name: "K".repeat(81), email: "k@example.test" })).toMatchObject({ ok: false, field: "name" });
    expect(checkHandOn({ name: "Kavita", email: "kavita at example.test" })).toMatchObject({ ok: false, field: "email" });
    expect(checkHandOn({ name: "Kavita", email: `${"k".repeat(250)}@e.in` })).toMatchObject({ ok: false, field: "email" });
    expect(checkHandOn(null)).toMatchObject({ ok: false, field: "name" });
  });

  it("takes only an address Supabase's sign-in service takes, so a comma pasted from a list is refused before anything changes (part 45's third review of #1571)", () => {
    for (const { address, signsIn, why } of SIGN_IN_ADDRESS_CASES) {
      expect(checkHandOn({ name: "Kavita Rao", email: address }).ok, `${address}: ${why}`).toBe(signsIn);
    }
  });
});

describe("the database's refusals of a hand-over, in words", () => {
  it("has words for every refusal hand_on_admin_account() raises", () => {
    const body = MIGRATION.slice(MIGRATION.indexOf("function public.hand_on_admin_account"), MIGRATION.indexOf("function public.admin_hand_on_finished"));
    const hints = [...body.matchAll(/hint = '([a-z_]+)'/g)].map((m) => m[1]!);
    expect(new Set(hints)).toEqual(
      new Set([
        "admin_hand_on_who",
        "admin_hand_on_account",
        "admin_hand_on_own",
        "admin_hand_on_shared",
        "admin_hand_on_name",
        "admin_hand_on_email",
        "admin_hand_on_same",
        "admin_hand_on_taken",
      ]),
    );
    for (const hint of hints) expect(handOnRefusal({ code: "23514", hint }), hint).not.toBeNull();
  });

  it("puts a name or address refusal under its field, and a signed-out caller's under who may", () => {
    expect(handOnRefusal({ hint: "admin_hand_on_name" })).toMatchObject({ field: "name" });
    expect(handOnRefusal({ hint: "admin_hand_on_email" })).toMatchObject({ field: "email" });
    expect(handOnRefusal({ hint: "admin_hand_on_same" })).toMatchObject({ field: "email" });
    expect(handOnRefusal({ hint: "admin_hand_on_taken" })).toMatchObject({ field: "email" });
    expect(handOnRefusal({ code: "42501" })).toEqual({ ok: false, error: "Only the principal or another admin can hand on this account." });
    // A failed connection is not a refusal: the action says try again.
    expect(handOnRefusal({ code: "08006" })).toBeNull();
  });

  it("reads the database's answer: the hand-over to finish, the sign-in to move, Anita before and Kavita next, and the diary copies to remove; nothing else counts as one", () => {
    const answer = { hand_over: 41, user_id: "u1", previous_name: "Anita Desai", previous_email: "anita@example.test", next_name: "Kavita Rao", copies: ["doc-1", "doc-2"] };
    expect(handedOn(answer)).toEqual({
      handOver: 41,
      userId: "u1",
      previousName: "Anita Desai",
      previousEmail: "anita@example.test",
      nextName: "Kavita Rao",
      copies: ["doc-1", "doc-2"],
    });
    // An account that had no name or address before, and no copies.
    expect(handedOn({ ...answer, previous_name: null, previous_email: null, copies: null })).toMatchObject({ previousName: "", previousEmail: null, copies: [] });
    expect(handedOn(null)).toBeNull();
    expect(handedOn({ previous_name: "Anita" })).toBeNull();
    // Without the hand-over it answers for, or the next person, nothing could be finished or told.
    expect(handedOn({ ...answer, hand_over: undefined })).toBeNull();
    expect(handedOn({ ...answer, hand_over: "41" })).toBeNull();
    expect(handedOn({ ...answer, next_name: "" })).toBeNull();
  });
});
