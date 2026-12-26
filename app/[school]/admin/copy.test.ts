import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CLASS_WORDS, SECTION_WORDS } from "@/lib/settings/registry";
import { NUMBER_STYLES, levelOptions, usualClasses } from "@/lib/school/usual-classes";
import { DEFAULT_TERMS, termsFor, type Terms } from "@/lib/terms";
import { ADMIN_COPY, findArea, setUpAreas, setUpGroups } from "./copy";
import { calendarCopy } from "./calendar/copy";
import { classesCopy } from "./classes/copy";
import { sessionCopy } from "./session/copy";
import { choiceHeading, settingsCopy } from "./settings/copy";
import { staffCopy } from "./staff/copy";
import { subjectsCopy } from "./subjects/copy";
import { teachingCopy } from "./teaching/copy";
import { timetableCopy } from "./timetable/copy";
import { leaveSetupCopy } from "./leave/copy";
import { welcomeGuideCopy } from "./guide/copy";
import { documentsCopy } from "./documents/copy";
import { clubsCopy } from "./clubs/copy";
import { groupCopy } from "../clubs/copy";
import { departmentsCopy } from "./departments/copy";
import { attendanceRulesCopy } from "./attendance/copy";

/**
 * Every word School set-up can show, checked for Rahat's voice and for the
 * words that must never reach a school: internal names, the hidden
 * primary/secondary split, and "Class" or "Section" in lower case.
 *
 * Copy is written as functions of the school's words (lib/terms.ts), so each
 * function is called here under all six choices of Class/Grade/Standard and
 * Section/Division. Arguments are a stand-in ("probe") that reads as the
 * school's word when asked for one, as "Sample" in a sentence and as 3 in a
 * sum, so every branch that interpolates an argument is exercised.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Each area's copy, as a function of the school's words. Add a new area here. */
const AREA_COPY: Record<string, (t: Terms) => unknown> = {
  session: sessionCopy,
  calendar: calendarCopy,
  classes: classesCopy,
  subjects: subjectsCopy,
  staff: staffCopy,
  departments: departmentsCopy,
  clubs: clubsCopy,
  // The page of one of them, which every member of staff reads.
  group: groupCopy,
  teaching: teachingCopy,
  timetable: timetableCopy,
  leave: leaveSetupCopy,
  attendance: attendanceRulesCopy,
  settings: settingsCopy,
  documents: documentsCopy,
  guide: welcomeGuideCopy,
};

const COMBINATIONS: Terms[] = CLASS_WORDS.flatMap((c) =>
  SECTION_WORDS.map((s) => termsFor({ termForClass: c, termForSection: s })),
);

function probe(t: Terms): unknown {
  const target = {};
  const p: unknown = new Proxy(target, {
    get(_target, prop) {
      if (prop === Symbol.toPrimitive) return (hint: string) => (hint === "number" ? 3 : "Sample");
      if (prop === "toString") return () => "Sample";
      if (prop === "valueOf") return () => 3;
      if (prop === "then") return undefined;
      if (typeof prop === "string" && prop in t) return t[prop as keyof Terms];
      if (prop === "length") return 2;
      if (prop === Symbol.iterator) {
        return function* () {
          yield p;
          yield p;
        };
      }
      if (prop === "join") return (sep = ",") => ["Sample", "Sample"].join(sep);
      if (prop === "map") return (f: (x: unknown, i: number) => unknown) => [f(p, 0), f(p, 1)];
      if (prop === "filter" || prop === "slice") return () => [p, p];
      return p;
    },
  });
  return p;
}

/** Every string in `value`, calling each function with probes. */
function strings(value: unknown, t: Terms, where = "copy"): string[] {
  const out: string[] = [];
  const walk = (v: unknown, at: string, depth: number) => {
    if (depth > 8) return;
    if (typeof v === "string") out.push(v);
    else if (typeof v === "function") {
      const p = probe(t);
      let result: unknown;
      try {
        result = (v as (...args: unknown[]) => unknown)(p, p, p, p);
      } catch (e) {
        throw new Error(`${at} threw when given sample arguments: ${String(e)}`);
      }
      walk(result, `${at}()`, depth + 1);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`, depth + 1));
    else if (v && typeof v === "object" && !(v instanceof Promise)) {
      for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`, depth + 1);
    }
  };
  walk(value, where, 0);
  return out;
}

/** All of School set-up's words under the school's words `t`. */
function allCopy(t: Terms): string[] {
  const word = t.Class as (typeof CLASS_WORDS)[number];
  return [
    ...strings(ADMIN_COPY, t, "ADMIN_COPY"),
    ...setUpGroups(t).map((g) => g.title),
    ...setUpAreas(t).flatMap((a) => [a.title, a.summary]),
    ...Object.entries(AREA_COPY).flatMap(([name, copy]) => strings(copy(t), t, name)),
    ...levelOptions(word, "roman").map((o) => o.label),
    ...levelOptions(word, "numbers").map((o) => o.label),
    ...NUMBER_STYLES.flatMap((style) => usualClasses(word, style).flatMap((c) => [c.name, c.shortName])),
  ];
}

const INTERNAL =
  /\b(class_levels|academic_sessions|session_terms|class_subjects|school_settings|standard_level|current_session_id|taught_to|whole_section|by_choice|choice_block|term_for_class|term_for_section|pass_mark_percent|sort_order|short_name|derive_division|section_label|enrollments?|staff\.role|admin_)\b/i;
/** The hidden split. "Pre-primary" is a school's own word, so it may appear. */
const SPLIT = /(?<!pre-)\b(primary|secondary)\b/i;

describe("the admin area's words", () => {
  it("reads every area's copy (a positive control for the checks below)", () => {
    const words = allCopy(DEFAULT_TERMS);
    expect(words.length).toBeGreaterThan(80);
    expect(words).toContain("Classes and Sections");
    expect(allCopy(termsFor({ termForClass: "Grade", termForSection: "Division" }))).toContain(
      "Grades and Divisions",
    );
  });

  it("keeps Rahat's calm voice: no exclamation marks, no emoji, plain apostrophes", () => {
    for (const t of COMBINATIONS) {
      for (const s of allCopy(t)) {
        expect(s, s).not.toMatch(/!/);
        expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(s, s).not.toMatch(/&rsquo;|&apos;|’/);
      }
    }
  });

  it("never shows an internal name or the hidden primary/secondary split", () => {
    for (const t of COMBINATIONS) {
      for (const s of allCopy(t)) {
        expect(s, s).not.toMatch(INTERNAL);
        expect(s, s).not.toMatch(SPLIT);
        // "Division" is only ever the school's own word for Section.
        expect(s, s).not.toMatch(/\bdivisions?\b/);
      }
    }
    for (const t of COMBINATIONS.filter((c) => c.Section !== "Division")) {
      for (const s of allCopy(t)) {
        expect(s, `${s} (the school says ${t.Section})`).not.toMatch(/\bDivisions?\b/);
      }
    }
  });

  it("writes Class and Section with capitals, as the school's own terms", () => {
    for (const t of COMBINATIONS) {
      for (const s of allCopy(t)) {
        expect(s, s).not.toMatch(/\bsections?\b/);
        expect(s, s).not.toMatch(/\bclass(es)?\b/);
      }
    }
  });

  it("keeps Class teacher whatever the school calls a Class", () => {
    for (const t of COMBINATIONS) {
      for (const s of allCopy(t)) expect(s, s).not.toMatch(/\b(Grade|Standard)s? teachers?\b/i);
    }
  });

  it("uses the school's word where it names a Class or a Section", () => {
    const grade = termsFor({ termForClass: "Grade", termForSection: "Division" });
    const words = allCopy(grade);
    expect(words.some((s) => /\bGrades?\b/.test(s))).toBe(true);
    expect(words.some((s) => /\bDivisions?\b/.test(s))).toBe(true);
    // No leftover "Class" or "Section" as the name of a level or a group,
    // outside the fixed "Class teacher" and the settings about the words.
    for (const s of words) {
      const cleaned = s
        .replace(/\bClass teachers?\b/g, "")
        .replace(/words for Class and Section/g, "")
        // The Settings page's honest note about the rest of Rahat for now.
        .replace(/still say Class and Section/g, "")
        // The Settings page's headings name the options themselves.
        .replace(choiceHeading(CLASS_WORDS), "")
        .replace(choiceHeading(SECTION_WORDS), "");
      expect(cleaned, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
    }
  });

  it("builds its step labels and tab titles from the same place", () => {
    expect(ADMIN_COPY.overview.stepLabel(3)).toBe("Step 3");
    expect(ADMIN_COPY.titles.forArea("Staff")).toBe("Staff — School set-up — Rahat");
    expect(ADMIN_COPY.titles.notFound).toBe("Page not found — Rahat");
  });

  it("makes no claim about AI", () => {
    for (const t of COMBINATIONS) for (const s of allCopy(t)) expect(s, s).not.toMatch(/\bA\.?I\.?\b/);
  });
});

describe("the set-up areas", () => {
  // The order changed on 22 December 2026, when School set-up was arranged in
  // five groups (audit F-254, the coordinator's pick (a) shown to Harsh): Leave
  // moved from step 9 to step 7, beside Staff and Departments.
  it("has the areas of the plan, in order, titled in the school's words, the welcome guide last (docs/admissions.md, step 10)", () => {
    expect(setUpAreas(DEFAULT_TERMS).map((a) => a.title)).toEqual([
      "Session and terms",
      "Calendar",
      "Classes and Sections",
      "Subjects",
      "Staff",
      "Departments",
      "Leave",
      "Who teaches what",
      "Timetable",
      "Attendance rules",
      "Clubs, houses and teams",
      "Settings",
      "Documents",
      "Welcome guide",
    ]);
    expect(setUpAreas(termsFor({ termForClass: "Standard", termForSection: "Division" }))[2].title).toBe(
      "Standards and Divisions",
    );
  });

  it("marks every area as ready, Who teaches what included (step 4b)", () => {
    const ready = setUpAreas(DEFAULT_TERMS)
      .filter((a) => a.ready)
      .map((a) => a.slug);
    expect(ready).toEqual([
      "session",
      "calendar",
      "classes",
      "subjects",
      "staff",
      "departments",
      "leave",
      "teaching",
      "timetable",
      "attendance",
      "clubs",
      "settings",
      "documents",
      "guide",
    ]);
  });

  it("arranges them in five groups, so the admin finds each area by what it is about (audit F-254)", () => {
    expect(setUpGroups(DEFAULT_TERMS).map((g) => [g.title, g.areas.map((a) => a.slug)])).toEqual([
      ["School year", ["session", "calendar"]],
      ["Classes", ["classes", "subjects"]],
      ["Your staff", ["staff", "departments", "leave"]],
      ["Teaching", ["teaching", "timetable", "attendance"]],
      ["Your school", ["clubs", "settings", "documents", "guide"]],
    ]);
  });

  it("names the Classes group in the school's own word", () => {
    expect(setUpGroups(termsFor({ termForClass: "Standard", termForSection: "Division" }))[1].title).toBe("Standards");
  });

  it("puts every area in exactly one group, and the steps run 1 to 14 across them", () => {
    const grouped = setUpGroups(DEFAULT_TERMS).flatMap((g) => g.areas.map((a) => a.slug));
    expect(grouped).toEqual(setUpAreas(DEFAULT_TERMS).map((a) => a.slug));
    expect(new Set(grouped).size).toBe(14);
    for (const name of readdirSync(HERE)) {
      if (name.startsWith("[") || !statSync(path.join(HERE, name)).isDirectory()) continue;
      let page = false;
      try {
        page = statSync(path.join(HERE, name, "page.tsx")).isFile();
      } catch {
        page = false;
      }
      if (page) expect(grouped, `${name} has a page but sits in no group`).toContain(name);
    }
  });

  it("gives each a unique, lowercase address and a one-line summary", () => {
    const slugs = setUpAreas(DEFAULT_TERMS).map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const a of setUpAreas(DEFAULT_TERMS)) {
      expect(a.slug).toMatch(/^[a-z]+$/);
      expect(a.summary.length).toBeGreaterThan(20);
    }
  });

  it("finds an area by its address, and nothing else", () => {
    expect(findArea("staff", DEFAULT_TERMS)?.title).toBe("Staff");
    expect(findArea("nope", DEFAULT_TERMS)).toBeNull();
    expect(findArea("", DEFAULT_TERMS)).toBeNull();
  });

  it("has a page folder for every ready area, and the stand-in page for the rest", () => {
    for (const a of setUpAreas(DEFAULT_TERMS)) {
      let exists = true;
      try {
        statSync(path.join(HERE, a.slug, "page.tsx"));
      } catch {
        exists = false;
      }
      expect(exists, `${a.slug}: ${a.ready ? "needs" : "must not have"} its own page`).toBe(a.ready);
    }
    expect(statSync(path.join(HERE, "[area]", "page.tsx")).isFile()).toBe(true);
  });

  it("guards the layout and every page, because Next builds a page the layout does not render", () => {
    // The layout refuses the school's other staff itself, with the honest
    // refusal (#228); every page still checks with requireAdminSchool().
    const layout = readFileSync(path.join(HERE, "layout.tsx"), "utf8");
    expect(layout).toMatch(/if \(!isAdminRole\(await staffRoleIn\(found\.id\)\)\) \{/);
    expect(layout).toMatch(/refusalWords\(\{ why: "admin_only" \}/);
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (name === "page.tsx") pages.push(full);
      }
    };
    walk(HERE);
    expect(pages.length).toBeGreaterThanOrEqual(6);
    for (const page of pages) {
      const src = readFileSync(page, "utf8");
      expect(src, page).toMatch(/await requireAdminSchool\(school\)/);
      // The school layout supplies the one <main>.
      expect(src, page).not.toMatch(/<main\b/);
    }
  });

  it("keeps its words out of the page files: no bare sentences typed into JSX", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (name.endsWith(".tsx")) files.push(full);
      }
    };
    walk(HERE);
    for (const file of files) {
      const src = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      // Text between two tags that holds two or more words, outside {...}.
      const bare = [...src.matchAll(/>\s*([A-Z][a-z]+(?:[ ,]+[A-Za-z']+)+[.…]?)\s*</g)].map((m) => m[1]);
      expect(bare, path.relative(HERE, file)).toEqual([]);
    }
  });
});
