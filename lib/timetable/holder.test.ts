import { describe, expect, it } from "vitest";
import { groupIsMine, groupsTheirs } from "./holder";

describe("whose groups the Timetable in Charge writes (audit F-250)", () => {
  const mine = new Set(["7a", "7b"]);

  it("is his when every Section the group draws from is his", () => {
    expect(groupIsMine(["7a", "7b"], mine)).toBe(true);
  });

  it("stays the admin's when the group also draws from a Section of another Class, though one Section is his", () => {
    expect(groupIsMine(["7a", "8a"], mine)).toBe(false);
  });

  it("is nobody's but the admin's when the group draws from no Section", () => {
    expect(groupIsMine([], mine)).toBe(false);
  });
});

describe("which groups a Section's week offers the Timetable in Charge", () => {
  const mine = new Set(["7-A"]);
  const drawn = [
    { teaching_group_id: "english-7a", section_id: "7-A" },
    { teaching_group_id: "hindi-7a-8a", section_id: "7-A" },
    { teaching_group_id: "hindi-7a-8a", section_id: "8-A" },
  ];
  const groups = ["english-7a", "hindi-7a-8a", "nobody-s"];

  it("offers Mr Dev, Timetable in Charge for Class 7, English taught to 7-A, and not Hindi taught to 7-A and 8-A together", () => {
    expect([...groupsTheirs(groups, drawn, mine)]).toEqual(["english-7a"]);
  });

  it("offers him no group that draws from no Section", () => {
    expect(groupsTheirs(["nobody-s"], [], mine).size).toBe(0);
  });

  it("offers Mrs Rao, the admin, every group", () => {
    expect([...groupsTheirs(groups, drawn, null)]).toEqual(groups);
  });
});
