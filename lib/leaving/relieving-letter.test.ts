import { describe, expect, it } from "vitest";
import { relievingLetterBody, relievingLetterSigners, relievingLetterTitle, standingLetters, RELIEVING_WORDS } from "./relieving-letter";

/**
 * Rahat's own relieving letter (L11b of docs/leaving-plan.md; the answer key
 * in /mnt/project-files/planning/leaving/L11-plan-3-dec.md): the words the
 * admin's "Make letter" starts from, the signer the Issue
 * panel starts with, and which issued letters "Your time at the school"
 * lists. Who may make, issue and read one is the database's (migration
 * 20261203090000, the tenant-isolation suite).
 */

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: Node[] };

const textOf = (n: Node): string => (n.text ?? "") + (n.content ?? []).map(textOf).join(n.type === "doc" ? "\n" : "");
const chips = (n: Node): string[] => [
  ...(n.type === "field" ? [String(n.attrs?.key)] : []),
  ...(n.content ?? []).flatMap(chips),
];

const KHAN = {
  name: "Imran Khan",
  post: "PGT Mathematics",
  joinedOn: "2019-04-01",
  lastDay: "2026-11-16",
  schoolName: "NextGen Public School",
};

describe("Mr Khan's relieving letter, as Make letter writes it", () => {
  it("check 1: is in the school's letterhead and names him, his post, the day he joined and his last day", () => {
    const made = relievingLetterBody(KHAN);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const body = made.body as Node;
    expect(body.content?.[0]?.type).toBe("letterhead");
    const words = textOf(body);
    expect(words).toContain("Imran Khan");
    expect(words).toContain("PGT Mathematics");
    expect(words).toContain("1 April 2019");
    expect(words).toContain("16 November 2026");
    expect(words).toContain("NextGen Public School");
    expect(words).toContain(RELIEVING_WORDS.heading);
  });

  it("check 2: leaves the number and the date for Issue to fill in, and a place for the principal's signature", () => {
    const made = relievingLetterBody(KHAN);
    if (!made.ok) throw new Error("not made");
    const body = made.body as Node;
    expect(chips(body)).toEqual(["card.number", "card.date"]);
    expect(body.content?.some((b) => b.type === "signaturePlace" && b.attrs?.textAlign === "right")).toBe(true);
  });

  it("without a post or a day he joined on the record, says only what Rahat knows, never a blank", () => {
    const made = relievingLetterBody({ ...KHAN, post: null, joinedOn: null });
    if (!made.ok) throw new Error("not made");
    const words = textOf(made.body as Node);
    expect(words).toContain("Imran Khan");
    expect(words).toContain("16 November 2026");
    expect(words).not.toContain("PGT");
    expect(words).not.toMatch(/\bfrom\b/);
    expect(words).not.toContain("null");
  });

  it("keeps a name's own characters as words, never as bold, a heading or a record's place", () => {
    const made = relievingLetterBody({ ...KHAN, name: "A_B *Rao* {{card.number}}" });
    if (!made.ok) throw new Error("not made");
    const body = made.body as Node;
    expect(textOf(body)).toContain("A_B *Rao* {{card.number}}");
    expect(chips(body)).toEqual(["card.number", "card.date"]);
  });

  it("is titled by the person it is about", () => {
    expect(relievingLetterTitle("Imran Khan")).toBe("Relieving letter: Imran Khan");
  });
});

describe("whom the Issue panel asks to sign Mr Khan's relieving letter", () => {
  const ADMIN = "admin-user";
  const RAO = "principal-user";
  const KHAN_USER = "khan-user";
  const staff = [{ userId: ADMIN }, { userId: RAO }, { userId: KHAN_USER }];

  it("check 2: starts with the principal, Mrs Rao, as the one signer, and the admin's tap issues it once she signs", () => {
    expect(relievingLetterSigners({ me: ADMIN, principal: RAO, leaver: KHAN_USER, staff })).toEqual({
      rows: [{ userId: RAO, role: "Principal" }],
      completes: "issuer_taps",
      myRole: "",
      hint: RELIEVING_WORDS.signersHint,
    });
  });

  it("when the principal is the one leaving, leaves the signer for the admin to choose", () => {
    expect(relievingLetterSigners({ me: ADMIN, principal: RAO, leaver: RAO, staff })).toEqual({
      rows: [{ userId: "", role: "" }],
      completes: "issuer_taps",
      myRole: "",
      hint: RELIEVING_WORDS.signersHint,
    });
  });

  it("the line under It needs signatures speaks of Mr Khan's relieving letter and the principal, never of a transfer certificate's Class teacher (found by the Mac browser check of 3 December 2026)", () => {
    for (const principal of [RAO, null]) {
      const hint = relievingLetterSigners({ me: ADMIN, principal, leaver: KHAN_USER, staff }).hint ?? "";
      expect(hint).toBe("A relieving letter: the principal signs it in Rahat. Check who signs below; it is issued when the last signature, or your tap, completes it.");
      expect(hint).not.toMatch(/transfer certificate|Class teacher/i);
    }
  });

  it("with no principal on the school's current staff, leaves the signer for the admin to choose", () => {
    expect(relievingLetterSigners({ me: ADMIN, principal: null, leaver: KHAN_USER, staff }).rows).toEqual([{ userId: "", role: "" }]);
    expect(relievingLetterSigners({ me: ADMIN, principal: "someone-gone", leaver: KHAN_USER, staff }).rows).toEqual([{ userId: "", role: "" }]);
  });
});

describe("the relieving letters Mr Khan sees on Your time at the school", () => {
  const first = { id: "a", number: "NGPS/LT/2026-27/0001", title: "Relieving letter: Imran Khan", issuedOn: "2026-11-16", replacesId: null };
  const corrected = { id: "b", number: "NGPS/LT/2026-27/0002", title: "Relieving letter: Imran Khan", issuedOn: "2026-11-17", replacesId: "a" };

  it("check 3: lists his relieving letter", () => {
    expect(standingLetters([first]).map((x) => x.number)).toEqual(["NGPS/LT/2026-27/0001"]);
  });

  it("lists only the correction once a letter is corrected, the newest first", () => {
    expect(standingLetters([first, corrected]).map((x) => x.number)).toEqual(["NGPS/LT/2026-27/0002"]);
  });
});

describe("who may read Mr Khan's relieving letter, as his page in School set-up says it", () => {
  it("names the school's admin rather than you, since every admin of a school with two can read it, and those who issue relieving letters, who read every one since 20261221230000 and make them since audit F-062", () => {
    expect(RELIEVING_WORDS.page.whoReads("Imran Khan")).toBe(
      "Once issued, only the school's admin, those who issue relieving letters and Imran Khan can read it.",
    );
    expect(RELIEVING_WORDS.issue.hint("Imran Khan")).toBe(
      "A letter about Imran Khan. Only the admin, those who issue relieving letters and Imran Khan can read it once it is issued.",
    );
  });
});
