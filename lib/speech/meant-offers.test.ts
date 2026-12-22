import { describe, expect, it } from "vitest";
import type { MarkValue } from "@/lib/marks/sheet";
import { putName } from "./doubtful-names";
import { markOffer, nameOffers, stillOffered, type MeantWord } from "./meant-offers";

const NONE: MarkValue = { kind: "none" };
const marks = (value: number): MarkValue => ({ kind: "marks", value });
const SHEET = [
  { studentId: "souvik", mark: NONE },
  { studentId: "divya", mark: marks(30) },
];
const SOUVIK = { id: "souvik", name: "Souvik Das" };

describe("\"Swavik, thirty-six\" on 3-A's Mathematics test, once a model points to Souvik Das", () => {
  it("offers Souvik Das, with the 36 to save if Mrs Rao taps", () => {
    const offer = markOffer("36", [SOUVIK], SHEET)!;
    expect(offer.mark).toBe("36");
    expect(stillOffered(offer, SHEET)).toEqual(["souvik"]);
  });

  it("offers nobody when the model meant nobody, or a child who is not on the sheet", () => {
    expect(markOffer("36", [], SHEET)).toBeNull();
    expect(markOffer("36", [{ id: "zoya", name: "Zoya Khan" }], SHEET)).toBeNull();
    expect(markOffer("36", [{ id: null, name: "Souvik Das" }], SHEET)).toBeNull();
  });

  it("takes the offer away once Souvik's mark has changed: said again, or typed", () => {
    const offer = markOffer("36", [SOUVIK], SHEET)!;
    expect(stillOffered(offer, [{ studentId: "souvik", mark: marks(36) }, SHEET[1]!])).toEqual([]);
    expect(stillOffered(offer, [{ studentId: "souvik", mark: { kind: "absent" } }, SHEET[1]!])).toEqual([]);
  });

  it("takes only the child whose mark changed out of an offer of two", () => {
    const offer = markOffer("36", [SOUVIK, { id: "divya", name: "Divya Nambiar" }], SHEET)!;
    expect(stillOffered(offer, SHEET)).toEqual(["souvik", "divya"]);
    expect(stillOffered(offer, [{ studentId: "souvik", mark: marks(36) }, SHEET[1]!])).toEqual(["divya"]);
    expect(stillOffered(offer, [SHEET[0]!, { studentId: "divya", mark: marks(31) }])).toEqual(["souvik"]);
  });
});

describe("the question under the remark box", () => {
  /** The questions as she reads them: the words as heard, and what each button writes. */
  const asked = (box: string, words: readonly MeantWord[], max: number) =>
    nameOffers(box, words, max).map((o) => ({ heard: o.heard, changes: o.changes.map(({ heard, written }) => ({ heard, written })) }));

  const PRABHBAR = [{ word: "Prabhbar", children: ["Prajwal Gowda"] }];
  const BOX = "Prabhbar's attention drifts after lunch.";

  it("offers Prajwal for Prabhbar", () => {
    expect(asked(BOX, PRABHBAR, 2000)).toEqual([{ heard: "Prabhbar", changes: [{ heard: "Prabhbar", written: "Prajwal" }] }]);
  });

  it("goes away when Mrs Sharma has changed the word herself", () => {
    expect(asked("Prajwal's attention drifts after lunch.", PRABHBAR, 2000)).toEqual([]);
    expect(asked("", PRABHBAR, 2000)).toEqual([]);
  });

  it("is one question with two names when either child fits", () => {
    expect(asked("Shaan reads well.", [{ word: "Shaan", children: ["Eshaan Khanna", "Ishaan Das"] }], 2000)).toEqual([
      { heard: "Shaan", changes: [{ heard: "Shaan", written: "Eshaan" }, { heard: "Shaan", written: "Ishaan" }] },
    ]);
  });

  it("is one question for a name heard as two words, both of which a model placed", () => {
    const both = [{ word: "Subha", children: ["Subhashree Mohanty"] }, { word: "Shree", children: ["Subhashree Mohanty"] }];
    expect(asked("Subha Shree sang.", both, 2000)).toEqual([{ heard: "Subha Shree", changes: [{ heard: "Subha Shree", written: "Subhashree" }] }]);
  });

  it("is not asked when the longer name would not fit in the box", () => {
    const faz = [{ word: "Faz", children: ["Mohammed Faiz"] }];
    expect(asked("Faz led.", faz, 8)).toEqual([]);
    expect(asked("Faz led.", faz, 9)).toHaveLength(1);
  });

  it("asks about \"Subha Shree\" by itself once \"Subha\" in the sentence before it is answered", () => {
    const subha = [{ word: "Subha", children: ["Subhashree Mohanty"] }];
    const box = "Subha sang. Subha Shree danced.";
    const first = nameOffers(box, subha, 2000);
    expect(first.map((o) => o.heard)).toEqual(["Subha"]);
    const after = putName(box, first[0]!.changes[0]!);
    expect(asked(after, subha, 2000)).toEqual([{ heard: "Subha Shree", changes: [{ heard: "Subha Shree", written: "Subhashree" }] }]);
    expect(nameOffers(putName(after, nameOffers(after, subha, 2000)[0]!.changes[0]!), subha, 2000)).toEqual([]);
  });
});
