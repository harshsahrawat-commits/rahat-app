import { describe, it, expect } from "vitest";
import {
  assembleResolution,
  matchAdmissionNo,
  normalizeAdmissionNo,
} from "./resolution";

describe("normalizeAdmissionNo — tidy case and whitespace, nothing cleverer", () => {
  it("trims, collapses internal whitespace, uppercases", () => {
    expect(normalizeAdmissionNo("  a-1042 ")).toBe("A-1042");
    expect(normalizeAdmissionNo("adm / 2026 /  315")).toBe("ADM / 2026 / 315");
    expect(normalizeAdmissionNo("223\t184")).toBe("223 184");
  });

  it("keeps leading zeros and separators exactly as written", () => {
    expect(normalizeAdmissionNo("045")).toBe("045");
    expect(normalizeAdmissionNo("ADM/23/7")).toBe("ADM/23/7");
  });

  it("returns null when there is nothing usable", () => {
    expect(normalizeAdmissionNo(null)).toBeNull();
    expect(normalizeAdmissionNo("")).toBeNull();
    expect(normalizeAdmissionNo("   ")).toBeNull();
  });
});

describe("matchAdmissionNo — exact after normalization, both sides", () => {
  const students = [
    { id: "s1", admission_no: "223184" },
    { id: "s2", admission_no: " a-1042 " }, // messy in the DB too
    { id: "s3", admission_no: null },
    { id: "s4", admission_no: "045" },
  ];

  it("matches case- and whitespace-insensitively", () => {
    expect(matchAdmissionNo("A-1042", students)).toEqual([
      { student_id: "s2", match_type: "admission_no_exact" },
    ]);
  });

  it("never strips zeros or separators to force a match", () => {
    expect(matchAdmissionNo("45", students)).toEqual([]);
    expect(matchAdmissionNo("ADM-23-7", [{ id: "s9", admission_no: "ADM/23/7" }])).toEqual([]);
  });

  it("ignores students with no admission number", () => {
    expect(matchAdmissionNo("223184", students).map((c) => c.student_id)).toEqual(["s1"]);
  });

  it("returns every student sharing the number (the register alarm)", () => {
    const dupes = [
      { id: "s1", admission_no: "223184" },
      { id: "s7", admission_no: "223184" },
    ];
    expect(matchAdmissionNo("223184", dupes).map((c) => c.student_id)).toEqual(["s1", "s7"]);
  });
});

describe("assembleResolution — the resolution.v1 note", () => {
  const students = [{ id: "s1", admission_no: "223184" }];
  const at = "2026-07-03T12:00:00.000Z";

  it("one hit is 'matched' with the key's read-quality carried along", () => {
    const r = assembleResolution({
      field: { value: " 223184", grounded: true, confidence: 0.97 },
      students,
      resolvedAt: at,
    });
    expect(r).toEqual({
      schema: "resolution.v1",
      resolved_at: at,
      tier: "admission_no_exact",
      key: { value: " 223184", normalized: "223184", grounded: true, confidence: 0.97 },
      outcome: "matched",
      candidates: [{ student_id: "s1", match_type: "admission_no_exact" }],
    });
  });

  it("a shakily-read key still matches, marked as such (match-but-mark)", () => {
    const r = assembleResolution({
      field: { value: "223184", grounded: false, confidence: 0 },
      students,
      resolvedAt: at,
    });
    expect(r.outcome).toBe("matched");
    expect(r.key!.grounded).toBe(false);
  });

  it("two records sharing the number is 'multiple' — a data-quality alarm", () => {
    const r = assembleResolution({
      field: { value: "223184", grounded: true, confidence: 0.9 },
      students: [...students, { id: "s7", admission_no: "223184" }],
      resolvedAt: at,
    });
    expect(r.outcome).toBe("multiple");
    expect(r.candidates).toHaveLength(2);
  });

  it("no hit is an explicit 'no_match' (likely a new student)", () => {
    const r = assembleResolution({
      field: { value: "999999", grounded: true, confidence: 0.9 },
      students,
      resolvedAt: at,
    });
    expect(r.outcome).toBe("no_match");
    expect(r.candidates).toEqual([]);
  });

  it("no readable admission number is an explicit 'no_key' with a null key", () => {
    for (const field of [null, { value: null, grounded: false, confidence: 0 }, { value: "  ", grounded: false, confidence: 0 }]) {
      const r = assembleResolution({ field, students, resolvedAt: at });
      expect(r.outcome).toBe("no_key");
      expect(r.key).toBeNull();
      expect(r.candidates).toEqual([]);
    }
  });

  it("candidates carry only student ids — never names or details", () => {
    const r = assembleResolution({
      field: { value: "223184", grounded: true, confidence: 0.9 },
      students,
      resolvedAt: at,
    });
    expect(Object.keys(r.candidates[0]!).sort()).toEqual(["match_type", "student_id"]);
  });
});
