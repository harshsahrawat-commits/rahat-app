import { describe, expect, it } from "vitest";
import { buildOfferEnded } from "./offer-ended";

const base = {
  to: "anita@example.test",
  parentName: "Anita Mehta",
  children: [{ name: "Riya Mehta", reference: "ADM-1111-2222" }],
  school: "Sunrise School",
  className: "Nursery",
  seats: "the general seats",
};

describe("an offered seat that ends (step 21a)", () => {
  it("an original that didn't match: the claim counts nothing, the offer is withdrawn, the child stays for the next list", () => {
    const { subject, text } = buildOfferEnded({ ...base, reason: "original_mismatch", claim: "Distance from home" });
    expect(subject).toBe("The offer of a seat is withdrawn: Riya Mehta, Nursery, Sunrise School");
    expect(text).toContain("Hello Anita,");
    expect(text).toContain('the original paper for "Distance from home" didn\'t match the copy uploaded with the form. So that claim counts no points, and the offer of a seat in the general seats is withdrawn.');
    expect(text).toContain("Riya Mehta stays on the waiting list: the school's next list places the child by the corrected points.");
    expect(text).toContain("Your reference number is ADM-1111-2222.");
    expect(text).not.toMatch(/https?:\/\/|!|’/);
  });

  it("the time passed: the seat goes down the waiting list; twins together", () => {
    const { subject, text } = buildOfferEnded({
      ...base,
      children: [
        { name: "Tara Rao", reference: "ADM-1" },
        { name: "Tarun Rao", reference: "ADM-2" },
      ],
      reason: "lapsed",
      deadline: "2027-02-08",
    });
    expect(subject).toBe("The offered seat has passed on: Tara Rao and Tarun Rao, Nursery, Sunrise School");
    expect(text).toContain("The time to complete Tara Rao and Tarun Rao's admission ended on 8 Feb 2027, so the offered seat in the general seats has passed to the next child on the waiting list.");
    expect(text).toContain("Your reference numbers are ADM-1 and ADM-2.");
  });
});
