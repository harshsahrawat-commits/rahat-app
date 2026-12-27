import { describe, expect, it } from "vitest";
import { medicalVisitItem, medicalVisitItems, type MedicalVisitToTell } from "./medical-visit-item";

const TODAY = "2026-12-22";
const visit = (over: Partial<MedicalVisitToTell> = {}): MedicalVisitToTell => ({
  id: "v1",
  school_id: "sunrise-id",
  student_id: "kabir",
  student_name: "Kabir Mehta",
  came_at: "2026-12-22T05:10:00+00:00",
  reason: "fever",
  outcome: null,
  left_at: null,
  told_family: true,
  in_error_at: null,
  changed_at: "2026-12-22T05:11:00+00:00",
  ...over,
});

describe("Mrs Sharma (Class teacher of 4-A) hears of a child's visit to the medical room", () => {
  it("reads that Kabir went with a fever and how it ended is not written yet, never that he is still there, with a way to his page", () => {
    expect(medicalVisitItem("sunrise", visit(), TODAY)).toEqual({
      key: "medical-visit:v1:here",
      what: "Kabir Mehta went to the medical room",
      detail: "Fever · 10:40 am · Not yet marked as back in class or sent home",
      arrivedAt: "2026-12-22T05:11:00+00:00",
      href: "/sunrise/students/kabir",
      action: "Open record",
    });
  });

  it("reads that he was sent home at 11:40 as news of its own, though she cleared the first line", () => {
    const home = medicalVisitItem("sunrise", visit({ outcome: "sent_home", left_at: "2026-12-22T06:10:00+00:00" }), TODAY);
    expect(home.what).toBe("Kabir Mehta was sent home from the medical room");
    expect(home.detail).toBe("Fever · 10:40 am · Sent home, 11:40 am");
    expect(home.key).not.toBe(medicalVisitItem("sunrise", visit(), TODAY).key);
  });

  it("a private visit gives no reason on the line and says what the family knows", () => {
    // Even if a reason came with it, the line would not show it.
    const kept = medicalVisitItem("sunrise", visit({ told_family: false, outcome: "back_to_class", left_at: "2026-12-22T05:25:00+00:00" }), TODAY);
    expect(kept.detail).toBe("Private visit, the reason is on the child's page · 10:40 am · Back to class, 10:55 am · Not told to the family");
    expect(medicalVisitItem("sunrise", visit({ told_family: false, outcome: "sent_home" }), TODAY).detail).toContain("The family is told without the reason");
  });

  it("a visit written on the wrong child says only that it was a mistake", () => {
    const wrong = medicalVisitItem("sunrise", visit({ reason: null, in_error_at: "2026-12-22T05:20:00+00:00" }), TODAY);
    expect(wrong.what).toBe("Kabir Mehta's visit to the medical room was a wrong entry");
    expect(wrong.detail).toBe("The medical room wrote the entry of 22 Dec 2026, 10:40 am by mistake");
    expect(wrong.key).toBe("medical-visit:v1:wrong");
  });

  it("a private visit that was a wrong entry still says it was private, so she does not mention it to his mother", () => {
    const wrong = medicalVisitItem("sunrise", visit({ told_family: false, reason: null, in_error_at: "2026-12-22T05:20:00+00:00" }), TODAY);
    expect(wrong.detail).toBe("The medical room wrote the entry of 22 Dec 2026, 10:40 am by mistake · Private visit, what the family knows is on the child's page");
  });

  it("a reason of the nurse's own words is on his page, never Other alone", () => {
    expect(medicalVisitItem("sunrise", visit({ reason: "other", outcome: "back_to_class", left_at: "2026-12-22T05:25:00+00:00" }), TODAY).detail).toBe(
      "The reason is on the child's page · 10:40 am · Back to class, 10:55 am",
    );
  });

  it("a teacher at two schools reads each visit only on the school it belongs to", () => {
    expect(medicalVisitItems("sunrise", "sunrise-id", [visit(), visit({ id: "v2", school_id: "other" })], TODAY).map((i) => i.key)).toEqual(["medical-visit:v1:here"]);
  });
});
