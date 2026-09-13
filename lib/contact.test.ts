import { describe, it, expect } from "vitest";
import { classifyContact, canonicalizePhone } from "./contact";

describe("classifyContact", () => {
  describe("empty", () => {
    it("returns 'empty' for blank or whitespace-only input", () => {
      expect(classifyContact("")).toBe("empty");
      expect(classifyContact("   ")).toBe("empty");
      expect(classifyContact("\n\t")).toBe("empty");
    });
  });

  describe("emails", () => {
    it("accepts standard formats", () => {
      expect(classifyContact("teacher@school.in")).toBeNull();
      expect(classifyContact("ritu.sharma@ncs.edu.in")).toBeNull();
      expect(classifyContact("a@b.co")).toBeNull();
    });

    it("trims whitespace before validating", () => {
      expect(classifyContact("  teacher@school.in  ")).toBeNull();
    });

    it("rejects malformed emails", () => {
      expect(classifyContact("not-an-email")).toBe("invalid");
      expect(classifyContact("missing@dot")).toBe("invalid");
      expect(classifyContact("@nodomain.com")).toBe("invalid");
      expect(classifyContact("spaces in@email.com")).toBe("invalid");
    });
  });

  describe("Indian phone numbers", () => {
    it("accepts plain 10-digit numbers starting 6-9", () => {
      expect(classifyContact("9876543210")).toBeNull();
      expect(classifyContact("8123456789")).toBeNull();
      expect(classifyContact("7000000000")).toBeNull();
      expect(classifyContact("6999999999")).toBeNull();
    });

    it("accepts +91 / 91 country code prefixes", () => {
      expect(classifyContact("+919876543210")).toBeNull();
      expect(classifyContact("919876543210")).toBeNull();
      expect(classifyContact("+91 9876543210")).toBeNull();
    });

    it("tolerates spaces and dashes in the number", () => {
      expect(classifyContact("98765 43210")).toBeNull();
      expect(classifyContact("98765-43210")).toBeNull();
      expect(classifyContact("+91 98765 43210")).toBeNull();
      expect(classifyContact("+91-98765-43210")).toBeNull();
    });

    it("rejects numbers starting with 0-5 (not a valid Indian mobile prefix)", () => {
      expect(classifyContact("5876543210")).toBe("invalid");
      expect(classifyContact("0876543210")).toBe("invalid");
    });

    it("rejects numbers that are too short or too long", () => {
      expect(classifyContact("987654321")).toBe("invalid"); // 9 digits
      expect(classifyContact("98765432101")).toBe("invalid"); // 11 digits
      expect(classifyContact("123")).toBe("invalid");
    });

    it("rejects landline-style 0-prefixed numbers", () => {
      // STD codes like "011-12345678" are out of scope — V1 is mobile-only.
      expect(classifyContact("011-12345678")).toBe("invalid");
    });
  });
});

describe("canonicalizePhone", () => {
  it("collapses every accepted format of one number to the same 10 digits", () => {
    const forms = [
      "9876543210",
      "98765 43210",
      "98765-43210",
      "+919876543210",
      "919876543210",
      "+91 9876543210",
      "+91 98765 43210",
      "+91-98765-43210",
    ];
    for (const f of forms) {
      expect(canonicalizePhone(f)).toBe("9876543210");
    }
  });

  it("strips a leading country code, keeping the last 10 digits", () => {
    expect(canonicalizePhone("919812345678")).toBe("9812345678");
    expect(canonicalizePhone("+91 98123 45678")).toBe("9812345678");
  });
});
