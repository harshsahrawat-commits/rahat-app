import { describe, expect, it } from "vitest";
import { checkedPoints, claimPoints, isClaimStatus, isReason, reasonsFor } from "./entry-claim-checks";

describe("the points a checked claim adds (step 15)", () => {
  it("counts an accepted claim's option, or a typed locality's placed band, and nothing else", () => {
    expect(claimPoints({ status: "accepted", points: 70, placedPoints: null })).toBe(70);
    expect(claimPoints({ status: "accepted", points: null, placedPoints: 50 })).toBe(50);
    expect(claimPoints({ status: "accepted", points: null, placedPoints: null })).toBe(0);
    expect(claimPoints({ status: "refused", points: 70, placedPoints: null })).toBe(0);
    expect(claimPoints({ status: "unchecked", points: 10, placedPoints: null })).toBe(0);
  });

  it("gives an application's points so far, the claims still to check, and the most it could still reach", () => {
    const claims = [
      { status: "accepted" as const, points: 70, placedPoints: null },
      { status: "refused" as const, points: 10, placedPoints: null },
      { status: "unchecked" as const, points: 5, placedPoints: null },
      { status: "unchecked" as const, points: null, placedPoints: null },
    ];
    expect(checkedPoints(claims)).toEqual({ points: 70, toCheck: 2, couldReach: 75 });
    expect(checkedPoints([])).toEqual({ points: 0, toCheck: 0, couldReach: 0 });
  });
});

describe("the reasons that fit a claim", () => {
  it("offers 'outside every band' first for a typed locality, and only for it", () => {
    expect(reasonsFor({ kind: "distance", typedLocality: "Model Town" })[0]).toBe("outside_bands");
    expect(reasonsFor({ kind: "distance", typedLocality: null })).not.toContain("outside_bands");
    expect(reasonsFor({ kind: "distance", typedLocality: null })).toContain("address_mismatch");
  });

  it("asks about the school's records for a brother or sister and a parent on the staff, and about the paper for the rest", () => {
    expect(reasonsFor({ kind: "sibling", typedLocality: null })).toEqual(["not_found", "other"]);
    expect(reasonsFor({ kind: "staff_child", typedLocality: null })).toEqual(["not_found", "other"]);
    expect(reasonsFor({ kind: "alumni", typedLocality: null })).toEqual(["no_proof", "unreadable", "name_mismatch", "not_accepted_document", "other"]);
    expect(reasonsFor({ kind: "girl_child", typedLocality: null })).toEqual(["no_proof", "unreadable", "other"]);
  });

  it("knows its statuses and reasons, and nothing else", () => {
    expect(isClaimStatus("accepted")).toBe(true);
    expect(isClaimStatus("approved")).toBe(false);
    expect(isReason("unreadable")).toBe(true);
    expect(isReason("looks fake")).toBe(false);
  });
});
