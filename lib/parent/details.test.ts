import { describe, expect, it } from "vitest";
import { aadhaarShown, changeLabel, parentLabel, speaksFor, updatedBy, valueShown, whoKey, type FamilyParent } from "./details";

/**
 * The words of the family's page for a child's details (the
 * families-own-details plan, P2): who made a change and when, what it was
 * about, and which parents this sign-in speaks for.
 */

const parents: FamilyParent[] = [
  { id: "g-sunita", name: "Sunita Mehta", relation: "mother", phone: null, pan: null, bloodGroup: null, speaksFor: true, you: false, contactEmail: null },
  { id: "g-rajesh", name: "Rajesh Mehta", relation: "father", phone: null, pan: null, bloodGroup: null, speaksFor: true, you: false, contactEmail: null },
];

describe("who made a change and when", () => {
  it("On 3 January Sunita Mehta changes the family address; the record reads \"Updated by Sunita Mehta (mother), 3 January\"", () => {
    // 10:20 am on 3 January 2027 in India.
    expect(updatedBy({ byName: "Sunita Mehta", byRelation: "mother", at: "2027-01-03T04:50:00Z" }, "2027-01-03")).toBe("Updated by Sunita Mehta (mother), 3 January");
  });

  it("names the day in India, not by the server's clock, and the year when it is not this year", () => {
    // 1:00 am on 1 January 2027 in India is still 31 December 2026 in UTC.
    expect(updatedBy({ byName: "Sunita Mehta", byRelation: "mother", at: "2026-12-31T19:30:00Z" }, "2027-01-05")).toBe("Updated by Sunita Mehta (mother), 1 January");
    expect(updatedBy({ byName: "Sunita Mehta", byRelation: null, at: "2026-12-20T06:00:00Z" }, "2027-01-05")).toBe("Updated by Sunita Mehta, 20 December 2026");
  });
});

describe("what a change was about", () => {
  it("names the child's detail, the parent a parent's detail belongs to, and the emergency contact", () => {
    expect(changeLabel({ field: "date_of_birth", parentId: null, position: null }, parents)).toBe("Birth date");
    expect(changeLabel({ field: "parent_phone", parentId: "g-rajesh", position: null }, parents)).toBe("Rajesh Mehta's phone");
    expect(changeLabel({ field: "parent_pan", parentId: "g-gone", position: null }, parents)).toBe("A parent's PAN");
    expect(changeLabel({ field: "emergency_contact", parentId: null, position: 2 }, parents)).toBe("Emergency contact 2");
  });

  it("Aarav's mother changes her contact email; the history reads \"Sunita Mehta's contact email\" (audit F-011 b; reading 5; 20261222175000)", () => {
    expect(changeLabel({ field: "parent_contact_email", parentId: "g-sunita", position: null }, parents)).toBe("Sunita Mehta's contact email");
    expect(changeLabel({ field: "parent_contact_email", parentId: "g-gone", position: null }, parents)).toBe("A parent's contact email");
  });

  it("A health line names the fact, and a change by the medical room names the nurse: \"Updated by Ms Joseph (medical room), 3 December\"", () => {
    expect(changeLabel({ field: "allergies", parentId: null, position: null }, parents)).toBe("Allergies");
    expect(changeLabel({ field: "blood_group", parentId: null, position: null }, parents)).toBe("Blood group");
    // The database names the medical room as the relation of a nurse's change (20261222130000).
    expect(updatedBy({ byName: "Ms Joseph", byRelation: "medical room", at: "2026-12-03T05:10:00Z" }, "2026-12-21")).toBe(
      "Updated by Ms Joseph (medical room), 3 December",
    );
  });

  it("shows a date of birth as a date and an Aadhaar number in groups of four", () => {
    expect(valueShown("date_of_birth", "2018-03-21")).toBe("21 Mar 2018");
    expect(valueShown("aadhaar", "234567890123")).toBe("2345 6789 0123");
    expect(aadhaarShown("1234")).toBe("1234");
    expect(valueShown("address", "14 Civil Lines")).toBe("14 Civil Lines");
    expect(parentLabel("Sunita Mehta", " mother ")).toBe("Sunita Mehta (mother)");
  });
});

describe("which parents the family's sign-in speaks for", () => {
  it("a parent with no sign-in of their own and the parent holding the sign-in in use; never a parent who signs in separately", () => {
    expect(speaksFor({ id: "g-sunita", holdsSignIn: false }, "g-rajesh")).toBe(true);
    expect(speaksFor({ id: "g-rajesh", holdsSignIn: true }, "g-rajesh")).toBe(true);
    expect(speaksFor({ id: "g-asha", holdsSignIn: true }, "g-rajesh")).toBe(false);
    expect(speaksFor({ id: "g-asha", holdsSignIn: true }, null)).toBe(false);
  });
});

describe("Who is this? is remembered per sign-in", () => {
  it("asks Sunita again after Ramesh picked Mohan (grandfather) and signed out on the same tab", () => {
    // Ramesh (parent, signed in) picks Mohan, who has no sign-in, then signs out; Sunita signs in on that tab.
    expect(whoKey("school-1", "user-ramesh")).not.toBe(whoKey("school-1", "user-sunita"));
  });

  it("keeps Ramesh's pick for the rest of his own visit", () => {
    expect(whoKey("school-1", "user-ramesh")).toBe(whoKey("school-1", "user-ramesh"));
  });

  it("keeps a pick at one school apart from the same person's pick at another", () => {
    expect(whoKey("school-1", "user-ramesh")).not.toBe(whoKey("school-2", "user-ramesh"));
  });
});
