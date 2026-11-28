import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { dayInWords, doingLine, DOING_FALLBACK, hasDoingLine } from "./doing";
import { staffTools, type StaffToolContext } from "./tools";
import { parentTools, type ParentToolContext } from "./tools/parents";

vi.mock("server-only", () => ({}));

const staff = staffTools({ db: {}, userId: "u", schoolId: "s", slug: "dev-school", today: "2026-11-04", who: { admin: false, codes: [] }, sections: async () => [] } as unknown as StaffToolContext);
const parent = parentTools({ db: {}, schoolId: "s", today: "2026-11-04" } as unknown as ParentToolContext);

/** Every field of a tool's input given a plausible value, so each line's filled-in form is tried. */
function fullInput(input: z.ZodType): Record<string, unknown> {
  const schema = z.toJSONSchema(input) as { properties?: Record<string, { type?: unknown }> };
  const out: Record<string, unknown> = {};
  for (const [key, p] of Object.entries(schema.properties ?? {})) {
    const types = Array.isArray(p.type) ? p.type : [p.type];
    out[key] = types.includes("boolean") ? true : types.includes("integer") || types.includes("number") ? 2 : types.includes("array") ? [] : /on$|^from$|^to$|day|At$/.test(key) ? "2026-11-04" : "4-A";
  }
  return out;
}

describe("Rahat's line for each lookup", () => {
  it("is written for every tool a member of staff or a parent is offered", () => {
    const missing = [...staff, ...parent].map((t) => t.name).filter((n) => !hasDoingLine(n));
    expect(missing).toEqual([]);
  });

  it("is short, plain, ends with an ellipsis and never says undefined or null, empty or filled in", () => {
    for (const t of [...staff, ...parent]) {
      for (const input of [{}, fullInput(t.input)]) {
        const line = doingLine(t.name, input, "2026-11-04");
        expect(line, t.name).toMatch(/…$/);
        expect(line, t.name).not.toMatch(/undefined|null|\[object|NaN/);
        expect(line.length, t.name).toBeLessThanOrEqual(110);
        expect(line, t.name).not.toBe(DOING_FALLBACK);
      }
    }
  });

  it("names the Section, the child and the days the model asked for", () => {
    expect(doingLine("section_attendance", { section: "4-A", from: "2026-11-04", to: "2026-11-04", child: null }, "2026-11-04")).toBe("Reading 4-A's register for today…");
    expect(doingLine("section_attendance", { section: "4-A", from: "2026-10-01", to: "2026-10-31" }, "2026-11-04")).toBe("Reading 4-A's register from 1 to 31 October…");
    expect(doingLine("section_attendance", { section: "4-A", from: "2026-10-28", to: "2026-11-03", child: "Kabir" }, "2026-11-04")).toBe("Reading Kabir's attendance in 4-A's register from 28 October to yesterday…");
    expect(doingLine("school_attendance", { day: "2026-11-04" }, "2026-11-04")).toBe("Reading the whole school's attendance for today…");
    expect(doingLine("mark_register", { section: "4-A", day: "2026-11-04", children: [] }, "2026-11-04")).toBe("Preparing 4-A's register for today…");
    expect(doingLine("find_child", { name: "Diya Test" })).toBe("Looking for Diya Test on the register…");
    expect(doingLine("child_results", { child: "Aarav", subject: "Mathematics" })).toBe("Reading Aarav's Mathematics results…");
    expect(doingLine("child_results", { child: null, subject: null })).toBe("Reading your child's results…");
    expect(doingLine("my_tests", { group: null })).toBe("Finding your tests…");
    expect(doingLine("published_results", { sections: ["Class 9"], subject: "Mathematics", test: null, term: null })).toBe("Reading Class 9's Mathematics results…");
    expect(doingLine("published_results", { sections: ["9-C"], subject: "Maths", test: "Half-yearly", term: null })).toBe("Reading 9-C's Half-yearly results…");
    expect(doingLine("published_results", { sections: ["9-A", "9-B"], subject: null, test: null, term: null })).toBe("Reading the results of 9-A and 9-B…");
    expect(doingLine("published_results", { sections: null, subject: "Science", test: null, term: null })).toBe("Reading the school's Science results…");
    expect(doingLine("application", { application: "Anaya Kapoor" })).toBe("Reading Anaya Kapoor's application…");
    expect(doingLine("my_pay", { month: "2026-10" }, "2026-11-04")).toBe("Reading your pay for October…");
    expect(doingLine("my_pay", { month: "2025-12" }, "2026-11-04")).toBe("Reading your pay for December 2025…");
    expect(doingLine("my_pay", { month: null }, "2026-11-04")).toBe("Reading your pay…");
    expect(doingLine("my_pay", { month: "2026-13" }, "2026-11-04")).toBe("Reading your pay…");
  });

  it("keeps what it repeats to one short line", () => {
    const line = doingLine("find_child", { name: `Aarav\n"Test" ${"x".repeat(80)}` });
    expect(line).not.toMatch(/[\n"]/);
    expect(line.length).toBeLessThan(80);
  });

  it("falls back to the old words for a tool with no line, or one whose input is not what it expects", () => {
    expect(doingLine("no_such_tool", {})).toBe(DOING_FALLBACK);
    expect(doingLine("section_attendance", { section: "  ", from: "not a day" }, "2026-11-04")).toBe("Reading the register…");
  });
});

describe("a day in words", () => {
  it("says today, yesterday and tomorrow, and the year only when it is not this one", () => {
    expect(dayInWords("2026-11-04", "2026-11-04")).toBe("today");
    expect(dayInWords("2026-11-03", "2026-11-04")).toBe("yesterday");
    expect(dayInWords("2026-11-05", "2026-11-04")).toBe("tomorrow");
    expect(dayInWords("2026-12-25", "2026-11-04")).toBe("25 December");
    expect(dayInWords("2025-12-25", "2026-11-04")).toBe("25 December 2025");
    expect(dayInWords("2026-13-01", "2026-11-04")).toBeNull();
  });
});
