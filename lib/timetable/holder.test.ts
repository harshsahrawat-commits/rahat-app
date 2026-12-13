import { describe, expect, it } from "vitest";
import { groupIsMine } from "./holder";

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
