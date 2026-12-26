import { describe, expect, it } from "vitest";
import { asksSeen, checkLabel, checkLine, confirmationLine, toChecks, toConfirmation } from "@/lib/parent/confirmation";

describe("a child's details confirmation, in words (the families plan, P5)", () => {
  it("On 2 April 2027 Sunita Mehta confirms Aarav's details and his record says 'Confirmed by Sunita Mehta (mother), 2 April 2027' (check 6)", () => {
    const c = toConfirmation({ needed_since: "2027-03-31T18:30:00Z", reason: null, confirmed_at: "2027-04-02T05:00:00Z", confirmed_by_name: "Sunita Mehta", confirmed_by_relation: "mother" });
    expect(confirmationLine(c!)).toBe("Confirmed by Sunita Mehta (mother), 2 April 2027");
  });

  it("On 1 April 2027, before anyone confirms, Aarav's details read 'Unconfirmed' (check 6)", () => {
    const c = toConfirmation({ needed_since: "2027-03-31T18:30:00Z", reason: null, confirmed_at: null, confirmed_by_name: null, confirmed_by_relation: null });
    expect(confirmationLine(c!)).toBe("Unconfirmed");
  });

  it("In a school whose first session has not begun, nothing is due yet, so the page doesn't read 'Unconfirmed'", () => {
    const c = toConfirmation({ needed_since: null, reason: null, confirmed_at: null, confirmed_by_name: null, confirmed_by_relation: null });
    expect(confirmationLine(c!)).toBe("Not due yet");
  });

  it("A confirmation late in the evening in India counts on India's day", () => {
    const c = toConfirmation({ needed_since: null, reason: null, confirmed_at: "2027-04-02T19:00:00Z", confirmed_by_name: "Sunita Mehta", confirmed_by_relation: null });
    expect(confirmationLine(c!)).toBe("Confirmed by Sunita Mehta, 3 April 2027");
  });

  it("Mrs Gupta asks Kabir's family to check his address: the family reads 'Mrs Gupta asked you to check: Address' (check 7)", () => {
    const [check] = toChecks([{ id: "k1", field: "address", note: "The pin code looks wrong", asked_by_name: "Mrs Gupta", asked_at: "2027-01-03T05:00:00Z" }]);
    expect(checkLine(check!)).toBe("Mrs Gupta asked you to check: Address");
    expect(check!.note).toBe("The pin code looks wrong");
  });

  it("a confirmation says which of the school's asks was on the page: the latest shown, to the microsecond, and none when nothing was asked", () => {
    const at = (askedAt: string) => ({ askedAt });
    expect(asksSeen({ neededSince: "2027-03-31T18:30:00+00:00" }, [at("2027-04-02T05:00:00.12+00:00"), at("2027-04-02T05:00:00.1234+00:00")])).toBe("2027-04-02T05:00:00.1234+00:00");
    expect(asksSeen({ neededSince: "2027-04-03T05:00:00.5+00:00" }, [at("2027-04-02T05:00:00+00:00")])).toBe("2027-04-03T05:00:00.5+00:00");
    expect(asksSeen({ neededSince: null }, [])).toBeNull();
  });

  it("names a parent's detail and the emergency contact plainly, and leaves out a detail it does not know", () => {
    expect(checkLabel("parent_phone")).toBe("A parent's phone");
    expect(checkLabel("parent_pan")).toBe("A parent's PAN");
    expect(checkLabel("emergency_contact")).toBe("Emergency contact");
    expect(checkLabel("social_category")).toBe("Category");
    expect(toChecks([{ id: "k", field: "blood_group", note: null, asked_by_name: "X", asked_at: "2027-01-03T05:00:00Z" }])).toEqual([]);
  });
});
