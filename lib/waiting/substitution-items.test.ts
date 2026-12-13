import { describe, expect, it } from "vitest";
import { SUBSTITUTION_ITEM_COPY, substitutionItems, toChildSubstitutions, type ChildSubstitution } from "./substitution-items";

const MONDAY = "2026-12-14";
const AARAV = { id: "aarav", fullName: "Aarav Sharma" };

function substitution(over: Partial<ChildSubstitution> = {}): ChildSubstitution {
  return {
    refId: "sub-1",
    onDay: MONDAY,
    sectionLabel: "3-A",
    subject: "Maths",
    period: "Period 2",
    startsAt: "08:40:00",
    kind: "substitute",
    substitute: "Mr Arun",
    arrivedAt: "2026-12-13T18:30:00.000Z",
    ...over,
  };
}

describe("parents see a substitution as a quiet line (C-4, audit F-281)", () => {
  it("on Monday 14 December Aarav's mother reads under For your information: Maths, Period 2: taken today by Mr Arun as substitute", () => {
    expect(substitutionItems(AARAV, [substitution()], MONDAY)).toEqual([
      {
        key: "substitution:aarav:sub-1",
        what: "Maths, Period 2: taken today by Mr Arun as substitute",
        detail: "Aarav Sharma, 3-A",
        arrivedAt: "2026-12-13T18:30:00.000Z",
        href: "/parent/children/aarav",
        action: "Aarav's page",
      },
    ]);
  });

  it("the line never says why Mrs Sharma is away, nor names her", () => {
    const [item] = substitutionItems(AARAV, [substitution()], MONDAY);
    const words = `${item!.what} ${item!.detail}`;
    expect(words).not.toMatch(/Sharma is|away|unwell|leave|absent|Mrs Sharma/i);
  });

  it("supervision reads that Mr Arun sits with the class, not that he teaches", () => {
    const [item] = substitutionItems(AARAV, [substitution({ kind: "supervision" })], MONDAY);
    expect(item!.what).toBe("Maths, Period 2: Mr Arun sits with the class today");
  });

  it("shows on the day of the substitution only: nothing the day before or the day after", () => {
    expect(substitutionItems(AARAV, [substitution()], "2026-12-13")).toEqual([]);
    expect(substitutionItems(AARAV, [substitution()], "2026-12-15")).toEqual([]);
  });

  it("two substitutions the same day read in the order of the day", () => {
    const items = substitutionItems(
      AARAV,
      [substitution({ refId: "sub-2", period: "Period 5", startsAt: "11:00:00", subject: "Hindi" }), substitution()],
      MONDAY,
    );
    expect(items.map((i) => i.what)).toEqual([
      "Maths, Period 2: taken today by Mr Arun as substitute",
      "Hindi, Period 5: taken today by Mr Arun as substitute",
    ]);
  });

  it("still reads plainly without a Section label", () => {
    const [item] = substitutionItems(AARAV, [substitution({ sectionLabel: null })], MONDAY);
    expect(item!.detail).toBe("Aarav Sharma");
  });

  it("the function's rows become substitutions, and a kind this app does not know is left out", () => {
    const row = {
      ref_id: "sub-1",
      on_day: MONDAY,
      section_label: "3-A",
      subject: "Maths",
      period: "Period 2",
      starts_at: "08:40:00",
      kind: "substitute",
      substitute: "Mr Arun",
      arrived_at: "2026-12-13T18:30:00.000Z",
    };
    expect(toChildSubstitutions([row, { ...row, ref_id: "sub-9", kind: "something_new" }])).toEqual([substitution()]);
  });

  it("the link words are one or two words", () => {
    expect(SUBSTITUTION_ITEM_COPY.open("Aarav Sharma").split(" ")).toHaveLength(2);
  });
});
