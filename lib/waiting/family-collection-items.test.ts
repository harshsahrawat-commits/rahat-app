import { describe, expect, it } from "vitest";
import { familyCollectionItems, toFamilyCollections, type FamilyCollection } from "./family-collection-items";

const AARAV = { id: "stu-aarav", fullName: "Aarav Mehta" };
const TODAY = "2026-12-22";

function collection(over: Partial<FamilyCollection> = {}): FamilyCollection {
  return {
    id: "c1",
    studentId: AARAV.id,
    // 11:42 am in India.
    collectedAt: "2026-12-22T06:12:00Z",
    collectorName: "Ramesh Kumar",
    collectorRelation: "Grandfather",
    idChecked: "parent_card",
    recordedBy: "Mrs Kapoor",
    inErrorAt: null,
    ...over,
  };
}

describe("a child collected early in the family's For your information (docs/early-collection.md)", () => {
  it("tells Aarav's mother that Ramesh Kumar (grandfather) collected Aarav at 11:42 am, with the ID the office checked and who recorded it", () => {
    expect(familyCollectionItems(AARAV, [collection()], TODAY)).toEqual([
      {
        key: "early-collection:c1",
        what: "Ramesh Kumar (grandfather) collected Aarav at 11:42 am",
        detail: "School parent ID card checked at reception by Mrs Kapoor.",
        arrivedAt: "2026-12-22T06:12:00Z",
        href: "/parent/children/stu-aarav#early-collection",
        action: "Aarav's page",
      },
    ]);
  });

  it("names a parent who collected him without a relation", () => {
    const [item] = familyCollectionItems(AARAV, [collection({ collectorName: "Priya Mehta", collectorRelation: null, idChecked: "photo_id" })], TODAY);
    expect(item.what).toBe("Priya Mehta collected Aarav at 11:42 am");
    expect(item.detail).toBe("Another photo ID checked at reception by Mrs Kapoor.");
  });

  it("when the office says it was a wrong entry, says so in its place under a key of its own, so a family that cleared the first still sees it", () => {
    expect(familyCollectionItems(AARAV, [collection({ inErrorAt: "2026-12-22T06:30:00Z" })], TODAY)).toEqual([
      {
        key: "early-collection:c1:wrong-entry",
        what: "The school's record that Aarav was collected at 11:42 am was a wrong entry",
        detail: "The office marked it a wrong entry.",
        arrivedAt: "2026-12-22T06:30:00Z",
        href: "/parent/children/stu-aarav#early-collection",
        action: "Aarav's page",
      },
    ]);
  });

  it("when the office corrects who collected Aarav, his mother reads the grandfather at 11:45 and the wrong entry, and nothing says Aarav was not collected", () => {
    // Recorded as his father at 11:42, marked a wrong entry at 11:44, recorded again as his grandfather at 11:45.
    const items = familyCollectionItems(
      AARAV,
      [
        collection({ id: "c1", collectorName: "Rajesh Mehta", collectorRelation: "Father", inErrorAt: "2026-12-22T06:14:00Z" }),
        collection({ id: "c2", collectedAt: "2026-12-22T06:15:00Z", idChecked: "photo_id" }),
      ],
      TODAY,
    );
    expect(items.map((i) => [i.what, i.detail])).toEqual([
      ["The school's record that Aarav was collected at 11:42 am was a wrong entry", "The office marked it a wrong entry."],
      ["Ramesh Kumar (grandfather) collected Aarav at 11:45 am", "Another photo ID checked at reception by Mrs Kapoor."],
    ]);
    expect(JSON.stringify(items)).not.toContain("not collected");
  });

  it("keeps a collection 30 days, counting today, and leaves out an older one and another child's", () => {
    const items = familyCollectionItems(
      AARAV,
      [
        collection({ id: "day30", collectedAt: "2026-11-23T05:00:00Z" }),
        collection({ id: "day31", collectedAt: "2026-11-22T05:00:00Z" }),
        collection({ id: "sister", studentId: "stu-isha" }),
      ],
      TODAY,
    );
    expect(items.map((i) => i.key)).toEqual(["early-collection:day30"]);
  });

  it("leaves out a row whose ID check this app does not know, rather than show it wrong", () => {
    const row = {
      id: "c1",
      student_id: AARAV.id,
      collected_at: "2026-12-22T06:12:00Z",
      collector_name: "Ramesh Kumar",
      collector_relation: "Grandfather",
      recorded_by_name: "Mrs Kapoor",
      in_error_at: null,
    };
    expect(toFamilyCollections([{ ...row, id_checked: "passport" }])).toEqual([]);
    expect(toFamilyCollections([{ ...row, id_checked: "photo_id" }])).toEqual([collection({ idChecked: "photo_id" })]);
  });
});
