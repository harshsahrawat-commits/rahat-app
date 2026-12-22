import { describe, expect, it } from "vitest";
import { upiAmount, upiPayeeFrom, upiPayLink } from "./upi";

describe("the UPI link a family's Pay QR carries (docs/fees.md, part 5)", () => {
  it("check 6: Sunita's QR for Kabir's December carries NextGen's UPI ID and name, ₹7,000 and the note NG4127-DEC", () => {
    const link = upiPayLink({ upiId: "nextgen.school@okaxis", name: "NextGen Public School", merchantCode: null }, 7000, "NG4127-DEC");
    expect(link).toBe("upi://pay?pa=nextgen.school%40okaxis&pn=NextGen%20Public%20School&am=7000.00&cu=INR&tn=NG4127-DEC");
    const params = new URL(link.replace("upi://pay", "https://x.test/pay")).searchParams;
    expect(params.get("pa")).toBe("nextgen.school@okaxis");
    expect(params.get("am")).toBe("7000.00");
    expect(params.get("tn")).toBe("NG4127-DEC");
    // A personal UPI ID gets no transaction reference, which apps can refuse.
    expect(params.has("tr")).toBe(false);
    expect(params.has("mc")).toBe(false);
  });

  it("a bank's merchant QR keeps its merchant code and carries the note as the transaction reference too", () => {
    const link = upiPayLink({ upiId: "nextgen@hdfcbank", name: "NextGen Public School", merchantCode: "8220" }, 12000.5, "NG4127-OCT+DEC");
    const params = new URL(link.replace("upi://pay", "https://x.test/pay")).searchParams;
    expect(params.get("mc")).toBe("8220");
    expect(params.get("tr")).toBe("NG4127-OCT+DEC");
    expect(params.get("tn")).toBe("NG4127-OCT+DEC");
    expect(params.get("am")).toBe("12000.50");
    expect(link).toContain("tn=NG4127-OCT%2BDEC");
  });

  it("an amount is rupees with two places of paise", () => {
    expect(upiAmount(1)).toBe("1.00");
    expect(upiAmount(1500.1)).toBe("1500.10");
    expect(upiAmount(0.1 + 0.2)).toBe("0.30");
  });
});

describe("reading the school's own UPI QR", () => {
  it("keeps the UPI ID, the name and a merchant code, and drops what the family's payment adds", () => {
    expect(upiPayeeFrom("upi://pay?pa=NextGen.School@okaxis&pn=NextGen%20Public%20School&mc=8220&am=10.00&cu=INR")).toEqual({
      upiId: "nextgen.school@okaxis",
      name: "NextGen Public School",
      merchantCode: "8220",
    });
  });

  it("takes a personal UPI ID with no merchant code, and 0000 as none", () => {
    expect(upiPayeeFrom("UPI://pay?pa=harsh@ybl&pn=Harsh+S&mc=0000")).toEqual({ upiId: "harsh@ybl", name: "Harsh S", merchantCode: null });
  });

  it("is nothing for a code that is not a UPI pay link with a UPI ID", () => {
    expect(upiPayeeFrom("000201010211...BharatQR")).toBeNull();
    expect(upiPayeeFrom("upi://pay?pn=No%20ID")).toBeNull();
    expect(upiPayeeFrom("https://example.com")).toBeNull();
  });
});
