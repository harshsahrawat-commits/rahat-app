// The words "Not received" shows before Send (lib/pay/words.ts): what happens to a salary question nobody deals with.
import { describe, expect, it } from "vitest";
import { PAY_WORDS } from "./words";

describe("Not received, before Send", () => {
  it("says the day, and that once late it moves up as far as the principal, who sees the person's name and the title; it promises nothing about the words, which a principal with a place in Finance, or named as the one person, does read (audit F-034 b; the second sensitive review of #1540)", () => {
    const line = PAY_WORDS.notReceived.climbs("22 December 2026");
    expect(line).toBe(
      "If it isn't done by 22 December 2026, Rahat reminds them and then moves it up the line, as far as the principal, who sees your name and this title.",
    );
    expect(line).not.toMatch(/not what you write/);
  });
});
