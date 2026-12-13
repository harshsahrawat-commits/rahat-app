import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { YOUR_CLASS_COPY } from "../your-class/copy";
import { MARKS_COPY } from "../marks/copy";
import { absenceSaid, coverCopy, dayNamed, dayShort, listSaid, namesSaid, whenSaid } from "./copy";

// The cover words that are built, not fixed. Tuesday 17 November 2026 is today.
const TODAY = "2026-11-17";
const PERIOD: Record<string, string> = { p1: "Period 1", p2: "Period 2", p3: "Period 3" };

describe("cover words", () => {
  it("names days as the page says them", () => {
    expect(dayNamed(TODAY)).toBe("Tuesday 17 November");
    expect(dayShort(TODAY)).toBe("Tue 17");
    expect(whenSaid(TODAY, TODAY)).toBe("today");
    expect(whenSaid("2026-11-18", TODAY)).toBe("tomorrow");
    expect(whenSaid("2026-11-20", TODAY)).toBe("on Friday 20 November");
  });

  it("lists names and periods in plain English", () => {
    expect(listSaid(["Period 1"])).toBe("Period 1");
    expect(listSaid(["Period 1", "Period 3"])).toBe("Period 1 and Period 3");
    expect(listSaid(["Period 1", "Period 2", "Period 4"])).toBe("Period 1, Period 2 and Period 4");
    expect(namesSaid(["Mrs Sharma", "Mr Mehta", "Ms Rao", "Mr Das"])).toBe("Mrs Sharma, Mr Mehta and 2 others");
  });

  it("names an absence's periods in the order of the school day, not the order they are stored in (#977)", () => {
    const a = { startsOn: TODAY, endsOn: TODAY, periodIds: ["p2", "p1"] };
    expect(absenceSaid(a, (id) => PERIOD[id], TODAY, ["p1", "p2", "p3"])).toBe("Today, Period 1 and Period 2");
  });

  it("says when an absence is: a whole day, some periods, or a run of days", () => {
    const one = { startsOn: TODAY, endsOn: TODAY, periodIds: null };
    expect(absenceSaid(one, (id) => PERIOD[id], TODAY)).toBe("Today, the whole day");
    expect(absenceSaid({ ...one, periodIds: ["p2", "p3"] }, (id) => PERIOD[id], TODAY)).toBe("Today, Period 2 and Period 3");
    expect(absenceSaid({ startsOn: TODAY, endsOn: "2026-11-18", periodIds: null }, (id) => PERIOD[id], TODAY)).toBe("Today to tomorrow");
    expect(absenceSaid({ startsOn: "2026-11-18", endsOn: "2026-11-20", periodIds: null }, (id) => PERIOD[id], TODAY)).toBe(
      "Tomorrow to Friday 20 November",
    );
    expect(absenceSaid({ startsOn: "2026-11-20", endsOn: "2026-11-20", periodIds: ["p1"] }, (id) => PERIOD[id], TODAY)).toBe(
      "Friday 20 November, Period 1",
    );
  });
});

// #1386: three pages told Anita (school admin) to ask the admin, who is herself.
describe("pages that would tell the admin to ask the admin", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const read = (file: string) => readFileSync(path.join(here, file), "utf8");

  it("send Anita to School set-up instead, on Substitution, Your Class, its Report cards and Marks", () => {
    const words = [coverCopy(DEFAULT_TERMS).notYours.adminBody, ...Object.values(coverCopy(DEFAULT_TERMS).notYours.adminChange), ...Object.values(YOUR_CLASS_COPY.notClassTeacherAdmin)];
    for (const w of words) expect(w, w).not.toMatch(/ask the admin/i);
    expect(coverCopy(DEFAULT_TERMS).notYours.adminChange.link).toBe("School set-up");
    expect(YOUR_CLASS_COPY.notClassTeacherAdmin.link).toBe("School set-up");
    expect(read("page.tsx")).toMatch(/isAdminRole\(actor\.role\) \?[\s\S]*admin\/staff#responsibilities[\s\S]*notYours\.body/);
    for (const w of Object.values(MARKS_COPY.nothingAdmin)) expect(w, w).not.toMatch(/ask the admin/i);
    expect(read("../marks/page.tsx")).toMatch(/isAdminRole\(actor\.role\) \?[\s\S]*admin\/teaching[\s\S]*nothingHint/);
    for (const page of ["../your-class/page.tsx", "../your-class/report-cards/page.tsx"]) {
      expect(read(page), page).toMatch(/isAdminRole\(actor\.role\) \?[\s\S]*admin\/staff#class-teachers[\s\S]*notClassTeacherHint/);
    }
  });
});
