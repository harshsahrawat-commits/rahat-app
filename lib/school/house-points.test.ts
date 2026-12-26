import { describe, expect, it } from "vitest";
import { pointsInWords, totalInWords, typedPoints } from "./house-points";

/**
 * What the admin types beside a house. The database's own limits are held to
 * the same answers in supabase/rls.integration.test.ts.
 */
describe("the points typed beside a house", () => {
  it("20 and +20 give twenty, -5 takes five off, whichever dash is typed", () => {
    expect(["20", "+20", " 20 "].map(typedPoints)).toEqual([20, 20, 20]);
    expect(["-5", "−5", "–5", "- 5", " − 5 "].map(typedPoints)).toEqual([-5, -5, -5, -5, -5]);
    expect(["1000", "-1000"].map(typedPoints)).toEqual([1000, -1000]);
  });

  it("an empty box and a 0 give that house nothing", () => {
    expect(["", "  ", "0", "-0"].map(typedPoints)).toEqual([null, null, null, null]);
  });

  it("words, half points, two numbers in one box and more than 1000 are not points", () => {
    for (const typed of ["ten", "5.5", "20 5", "1 0", "- 5 0", "1,000", "1001", "-1001", "5-", "--5", "1e3"]) expect(typedPoints(typed), typed).toBe("wrong");
  });

  it("an entry reads +20 or −5, and a total 35, 0 or −5", () => {
    expect([20, -5].map(pointsInWords)).toEqual(["+20", "−5"]);
    expect([35, 0, -5].map(totalInWords)).toEqual(["35", "0", "−5"]);
  });
});
