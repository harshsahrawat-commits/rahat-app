import { describe, expect, it } from "vitest";
import { detailsCheckWaiting } from "@/lib/waiting/details-check-items";
import type { Confirmation, DetailCheck } from "@/lib/parent/confirmation";
import { inBell } from "@/lib/waiting/items";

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
    expect(item?.detail).toBe("Needed for: Trip to Jaipur on 10 Jan");
  });

  it("On 1 September 2027 Rahat asks by itself, and Meera Nair (mother of Rohan in 9-B) finds what it is for (Harsh, 22 December 2026)", () => {
    const rohan = { id: "stu-rohan", fullName: "Rohan Nair" };
    const [item] = detailsCheckWaiting(rohan, { ...unconfirmed, neededSince: "2027-08-31T18:37:12.5+00:00", reason: "CBSE registration" }, [], "2027-09-01");
    expect(item).toMatchObject({ what: "Check Rohan's details", detail: "Needed for: CBSE registration", arrived: "Asked", arrivedOn: "2027-09-01" });
    expect(inBell(item!, "2027-09-01")).toBe(true);
  });

  // An undated item a person sent counts in the bell from the day it arrived (decision 6a; the owner, 26 and 27 October 2026).
  it("Mrs Gupta's ask to check the address counts on his mother's bell from the day she asks, and the card says how long ago", () => {
    const [item] = detailsCheckWaiting(aarav, confirmed, [address], "2027-04-07");
    expect(item).toMatchObject({ arrived: "Asked", arrivedOn: "2027-04-05" });
    expect(inBell(item!, "2027-04-07")).toBe(true);
  });

  it("Mrs Gupta's ask to confirm before a trip counts on the bell too, with a reason or without one", () => {
    for (const reason of ["Trip to Jaipur on 10 Jan", null]) {
      const [item] = detailsCheckWaiting(aarav, { ...unconfirmed, neededSince: "2027-04-09T05:00:00.123456+00:00", reason }, [], "2027-04-10");
      expect(item, String(reason)).toMatchObject({ arrived: "Asked", arrivedOn: "2027-04-09" });
      expect(inBell(item!, "2027-04-10")).toBe(true);
    }
  });

  it("The start of the session on 1 April is Rahat's own reminder: it waits in the list and does not count on the bell", () => {
    const [item] = detailsCheckWaiting(aarav, unconfirmed, [], "2027-04-03");
    expect(item).toMatchObject({ arrived: null, arrivedOn: "2027-04-01" });
    expect(inBell(item!, "2027-04-03")).toBe(false);
  });

  it("A check asked on 20 March and still open when the session starts on 1 April says it was asked on 20 March", () => {
    const [item] = detailsCheckWaiting(aarav, unconfirmed, [{ ...address, askedAt: "2027-03-20T05:00:00Z" }], "2027-04-03");
    expect(item).toMatchObject({ arrived: "Asked", arrivedOn: "2027-03-20" });
  });

  it("Mrs Gupta's ask to check the address waits even after the details were confirmed, and names it", () => {
    const [item] = detailsCheckWaiting(aarav, confirmed, [address], "2027-04-05");
    expect(item).toMatchObject({ what: "Check Aarav's details", detail: "To check: Address", arrivedOn: "2027-04-05" });
  });

  it("A child the database gives no confirmation for, such as one who has left, has nothing waiting", () => {
    expect(detailsCheckWaiting(aarav, null, [], "2027-04-05")).toEqual([]);
  });
});
