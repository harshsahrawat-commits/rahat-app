import { describe, expect, it } from "vitest";
import { detailsCheckWaiting } from "@/lib/waiting/details-check-items";
import type { Confirmation, DetailCheck } from "@/lib/parent/confirmation";

const aarav = { id: "stu-aarav", fullName: "Aarav Mehta" };
const unconfirmed: Confirmation = { neededSince: "2027-03-31T18:30:00Z", confirmedAt: null, byName: null, byRelation: null, reason: null };
const confirmed: Confirmation = { ...unconfirmed, confirmedAt: "2027-04-02T05:00:00Z", byName: "Sunita Mehta", byRelation: "mother" };
const address: DetailCheck = { id: "k1", field: "address", note: "The pin code looks wrong", askedBy: "Mrs Gupta", askedAt: "2027-04-05T05:00:00Z" };

describe("Check Aarav's details in his mother's Waiting for you (the families plan, P5; checks 6 and 7)", () => {
  it("On 1 April 2027 Aarav's details are Unconfirmed, so 'Check Aarav's details' waits for his mother, opening Details on his page", () => {
    const [item] = detailsCheckWaiting(aarav, unconfirmed, [], "2027-04-01");
    expect(item).toMatchObject({ what: "Check Aarav's details", detail: null, arrivedOn: "2027-04-01", urgent: false, href: "/parent/children/stu-aarav#details", action: "Check" });
  });

  it("On 20 March, in a school whose first session starts on 1 April, nothing waits for a new family yet", () => {
    expect(detailsCheckWaiting(aarav, { ...unconfirmed, neededSince: null }, [], "2027-03-20")).toEqual([]);
  });

  it("Once she confirms on 2 April, nothing waits", () => {
    expect(detailsCheckWaiting(aarav, confirmed, [], "2027-04-02")).toEqual([]);
  });

  it("When the school asks again with a reason, the card says why", () => {
    const [item] = detailsCheckWaiting(aarav, { ...unconfirmed, neededSince: "2027-04-09T05:00:00Z", reason: "Trip to Jaipur on 10 Jan" }, [], "2027-04-09");
    expect(item?.detail).toBe("The school asked for: Trip to Jaipur on 10 Jan");
  });

  it("Mrs Gupta's ask to check the address waits even after the details were confirmed, and names it", () => {
    const [item] = detailsCheckWaiting(aarav, confirmed, [address], "2027-04-05");
    expect(item).toMatchObject({ what: "Check Aarav's details", detail: "To check: Address", arrivedOn: "2027-04-05" });
  });

  it("A child the database gives no confirmation for, such as one who has left, has nothing waiting", () => {
    expect(detailsCheckWaiting(aarav, null, [], "2027-04-05")).toEqual([]);
  });
});
