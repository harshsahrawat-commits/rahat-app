import { describe, expect, it } from "vitest";
import { schoolSkillItem } from "./skill-items";

describe("a school skill waiting for the admin, in Waiting for you", () => {
  it("names the skill and who proposed it, and opens Your skills at the answers", () => {
    expect(schoolSkillItem("dev-school", { id: "skill-1", name: "PTM slips", createdAt: "2026-11-04T20:00:00Z", proposedBy: "Mrs Sunita Sharma" })).toEqual({
      key: "skill:skill-1",
      what: "Approve a skill for the school: PTM slips",
      detail: "Proposed by Mrs Sunita Sharma",
      dueOn: null,
      // Its day in India: 1:30 am on 5 November.
      arrivedOn: "2026-11-05",
      arrived: "Proposed",
      urgent: false,
      href: "/dev-school/memory/skills#to-answer",
      action: "Answer",
    });
  });

  it("says nothing of who proposed it when their name can't be read", () => {
    expect(schoolSkillItem("dev-school", { id: "skill-1", name: "PTM slips", createdAt: "2026-11-04T05:00:00Z", proposedBy: null }).detail).toBeNull();
  });
});
