import { describe, it, expect } from "vitest";
import {
  escapeCSVField,
  neutralizeFormula,
  buildMarksCSV,
  sanitizeFilename,
  UTF8_BOM,
} from "./csv";

describe("neutralizeFormula", () => {
  it("prefixes a single quote when the value starts with a formula trigger", () => {
    expect(neutralizeFormula("=1+2")).toBe("'=1+2");
    expect(neutralizeFormula("+1")).toBe("'+1");
    expect(neutralizeFormula("-1")).toBe("'-1");
    expect(neutralizeFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutralizeFormula("\tx")).toBe("'\tx");
  });

  it("leaves ordinary values (and leading-zero ids) untouched", () => {
    expect(neutralizeFormula("Aarav")).toBe("Aarav");
    expect(neutralizeFormula("007")).toBe("007");
    expect(neutralizeFormula("")).toBe("");
  });
});

describe("escapeCSVField", () => {
  it("returns plain values unchanged", () => {
    expect(escapeCSVField("Aarav")).toBe("Aarav");
    expect(escapeCSVField(35)).toBe("35");
    expect(escapeCSVField(0)).toBe("0");
  });

  it("returns empty string for null/undefined", () => {
    expect(escapeCSVField(null)).toBe("");
    expect(escapeCSVField(undefined)).toBe("");
  });

  it("quotes values containing commas", () => {
    expect(escapeCSVField("Sharma, Aarav")).toBe('"Sharma, Aarav"');
  });

  it("quotes values containing quotes and doubles them per RFC 4180", () => {
    expect(escapeCSVField('She said "hi"')).toBe('"She said ""hi"""');
  });

  it("quotes values containing newlines (so multi-line cells survive)", () => {
    expect(escapeCSVField("Line1\nLine2")).toBe('"Line1\nLine2"');
    expect(escapeCSVField("Line1\r\nLine2")).toBe('"Line1\r\nLine2"');
  });

  it("preserves leading-zero strings (treats numbers as text)", () => {
    expect(escapeCSVField("007")).toBe("007");
  });

  it("neutralizes formula-injection prefixes with a leading quote", () => {
    expect(escapeCSVField("=1+2")).toBe("'=1+2");
    expect(escapeCSVField("+1")).toBe("'+1");
    expect(escapeCSVField("-1+1")).toBe("'-1+1");
    expect(escapeCSVField("@SUM(A1)")).toBe("'@SUM(A1)");
    // Still quotes when the neutralized value also contains a comma.
    expect(escapeCSVField("=cmd,x")).toBe('"\'=cmd,x"');
  });

  it("leaves ordinary names and non-negative numbers untouched", () => {
    expect(escapeCSVField("Aarav")).toBe("Aarav");
    expect(escapeCSVField(50)).toBe("50");
    expect(escapeCSVField(0)).toBe("0");
  });
});

describe("buildMarksCSV", () => {
  it("emits header + a single row with CRLF terminator", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "01",
          admission_no: "4521",
          full_name: "Aarav Sharma",
          obtained_marks: 35,
          status: "submitted",
        },
      ],
      40,
    );
    expect(csv).toBe(
      "\uFEFFRoll No,Adm No,Name,Marks,Out Of,Status\r\n01,4521,Aarav Sharma,35,40,Submitted\r\n",
    );
  });

  it("starts with the UTF-8 marker, so Excel on Windows reads Hindi names (issue #90)", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "01",
          admission_no: "4521",
          full_name: "आरव शर्मा",
          obtained_marks: 35,
          status: "submitted",
        },
      ],
      40,
    );
    expect(UTF8_BOM).toBe("\uFEFF");
    expect(csv.startsWith("\uFEFFRoll No,")).toBe(true);
    // Exactly one marker, at the very start: never repeated before a row.
    expect(csv.split("\uFEFF")).toHaveLength(2);
    // What the downloaded file begins with once the browser encodes it.
    expect([...new TextEncoder().encode(csv).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv).toContain("01,4521,आरव शर्मा,35,40,Submitted");
  });

  it("renders absent students with empty marks + 'Absent' status", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "02",
          admission_no: "4522",
          full_name: "Bhavna",
          obtained_marks: null,
          status: "absent",
        },
      ],
      40,
    );
    expect(csv).toContain("02,4522,Bhavna,,40,Absent");
  });

  it("renders not-entered students with empty marks + 'Not entered'", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "03",
          admission_no: null,
          full_name: "Chirag",
          obtained_marks: null,
          status: "not_entered",
        },
      ],
      40,
    );
    expect(csv).toContain("03,,Chirag,,40,Not entered");
  });

  it("escapes commas in names by quote-wrapping the field", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "04",
          admission_no: "4524",
          full_name: "Sharma, Aarav",
          obtained_marks: 28,
          status: "submitted",
        },
      ],
      40,
    );
    expect(csv).toContain('04,4524,"Sharma, Aarav",28,40,Submitted');
  });

  it("preserves leading-zero roll numbers as text", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "007",
          admission_no: "0042",
          full_name: "Bond",
          obtained_marks: 35,
          status: "submitted",
        },
      ],
      40,
    );
    // Both identifiers are text — leading zeros must survive on both.
    expect(csv).toContain("007,0042,Bond,35");
  });

  it("renders an empty roll cell when roll_no is null", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: null,
          admission_no: "4525",
          full_name: "Roll-less",
          obtained_marks: 12,
          status: "submitted",
        },
      ],
      40,
    );
    // Leading comma indicates the empty Roll No field.
    expect(csv).toContain(",4525,Roll-less,12,40,Submitted");
  });

  it("renders an empty admission cell when admission_no is null", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "06",
          admission_no: null,
          full_name: "Faiza",
          obtained_marks: 30,
          status: "submitted",
        },
      ],
      40,
    );
    // Two consecutive commas indicate the empty Adm No field.
    expect(csv).toContain("06,,Faiza,30,40,Submitted");
  });

  it("accepts admission numbers with hyphens or letters and quotes them only when needed", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "07",
          admission_no: "23-0421",
          full_name: "Gita",
          obtained_marks: 40,
          status: "submitted",
        },
      ],
      40,
    );
    // Hyphen is not a quote-triggering character per RFC 4180; bare is fine.
    expect(csv).toContain("07,23-0421,Gita,40,40,Submitted");
  });

  it("emits a header-only CSV when rows is empty (useful as a template)", () => {
    const csv = buildMarksCSV([], 40);
    expect(csv).toBe("\uFEFFRoll No,Adm No,Name,Marks,Out Of,Status\r\n");
  });

  it("handles half marks and decimal scores", () => {
    const csv = buildMarksCSV(
      [
        {
          roll_no: "05",
          admission_no: "4525",
          full_name: "Esha",
          obtained_marks: 32.5,
          status: "submitted",
        },
      ],
      40,
    );
    expect(csv).toContain("05,4525,Esha,32.5,40,Submitted");
  });
});

describe("sanitizeFilename", () => {
  it("strips special characters and uses hyphens between words", () => {
    expect(sanitizeFilename("Class 4-A: PT1!")).toBe("Class-4-A-PT1");
  });

  it("collapses runs of hyphens", () => {
    expect(sanitizeFilename("Class----4")).toBe("Class-4");
  });

  it("trims leading and trailing hyphens", () => {
    expect(sanitizeFilename("---hello---")).toBe("hello");
  });

  it("preserves alphanumerics and basic ASCII", () => {
    expect(sanitizeFilename("Class4A_2026-27")).toBe("Class4A-2026-27");
  });

  it("returns empty string for non-ASCII-only input", () => {
    // Devanagari etc. — the caller should fall back to a default name.
    expect(sanitizeFilename("कक्षा")).toBe("");
  });

  it("preserves ASCII content alongside stripped non-ASCII", () => {
    expect(sanitizeFilename("कक्षा 4")).toBe("4");
  });
});
