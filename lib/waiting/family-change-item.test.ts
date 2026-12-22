import { describe, expect, it } from "vitest";
import { familyChangeItem, familyChangeItems, type FamilyChangeToTell } from "./family-change-item";

/**
 * The words of a family's change in "For your information" (the
 * families-own-details plan, Q1 a; Harsh, 21 December 2026). Who is told is
 * the database's answer, proven in supabase/rls.integration.test.ts
 * (20261222130000); this checks the line each of them reads.
 */

const row = (over: Partial<FamilyChangeToTell>): FamilyChangeToTell => ({
  id: "c1",
  school_id: "s1",
  student_id: "kid-1",
  student_name: "Aarav Mehta",
  field: "allergies",
  old_value: null,
  new_value: "Allergic to peanuts",
  changed_by_name: "Sunita Mehta",
  changed_by_relation: "mother",
  changed_at: "2027-01-02T16:30:00Z",
  told_as: "class_teacher",
  ...over,
});

describe("a family's change in For your information", () => {
  it("Sunita adds 'allergic to peanuts' to Aarav's health: his Class teacher reads who, what and that it is her class", () => {
    expect(familyChangeItem("dev", row({}))).toEqual({
      key: "family-change:c1",
      what: "Sunita Mehta (mother) changed Aarav Mehta's allergies",
      detail: "Now: Allergic to peanuts · Your class",
      arrivedAt: "2027-01-02T16:30:00Z",
      href: "/dev/students/kid-1",
      action: "Open record",
    });
    expect(familyChangeItem("dev", row({ told_as: "medical_room" })).detail).toBe("Now: Allergic to peanuts · Medical room");
  });

  it("When she changes Aarav's date of birth the office reads the new date; a fact taken away says so", () => {
    const dob = familyChangeItem("dev", row({ field: "date_of_birth", old_value: "2018-03-12", new_value: "2018-03-21", told_as: "office" }));
    expect(dob.what).toBe("Sunita Mehta (mother) changed Aarav Mehta's date of birth");
    expect(dob.detail).toBe("Now: 21 Mar 2018 · For the school's records");
    expect(familyChangeItem("dev", row({ field: "medicines", new_value: null })).detail).toBe("Removed · Your class");
  });

  it("A long fact is cut to one line; the child's page has the rest", () => {
    const item = familyChangeItem("dev", row({ field: "conditions", new_value: `Asthma.\n${"Uses an inhaler before games. ".repeat(10)}` }));
    expect(item.detail?.split(" · ")[0].length).toBeLessThanOrEqual(85);
    expect(item.detail).toMatch(/^Now: Asthma\. Uses an inhaler.*… · Your class$/);
  });

  it("A teacher who works at two schools reads each family's change only on its own school's list", () => {
    const changes = [row({ id: "c1", school_id: "s1" }), row({ id: "c2", school_id: "s2", student_name: "Riya Shah" })];
    expect(familyChangeItems("dev", "s1", changes).map((i) => i.key)).toEqual(["family-change:c1"]);
    expect(familyChangeItems("other", "s2", changes).map((i) => [i.key, i.href])).toEqual([["family-change:c2", "/other/students/kid-1"]]);
    expect(familyChangeItems("dev", "s3", changes)).toEqual([]);
  });
});
