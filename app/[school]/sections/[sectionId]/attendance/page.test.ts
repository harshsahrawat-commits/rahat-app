// The attendance register and the home page that leads to it, held to the
// owner's decisions of 1 October 2026 and to the rules every rebuilt staff
// screen follows (docs/school-architecture.md, part 13). SOURCE SCANS, as
// app/[school]/surviving-screens.test.ts explains: vitest here has no DOM.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

const PAGE = "app/[school]/sections/[sectionId]/attendance/page.tsx";
const REGISTER = "app/[school]/sections/[sectionId]/attendance/AttendanceRegister.tsx";
const NAME_BOX = "app/[school]/sections/[sectionId]/attendance/NameATeacher.tsx";
const HOME = "app/[school]/page.tsx";
const HOME_COPY = "app/[school]/home-copy.ts";
const REGISTER_ITEM = "lib/waiting/register-item.ts";
const ACTIONS = "app/actions/attendance.ts";

describe("the school comes from the address (#34)", () => {
  it("the register, the home page and the attendance actions never use the person's first school", () => {
    for (const file of [PAGE, HOME, ACTIONS]) {
      const src = code(file);
      expect(src, file).not.toMatch(/currentSchoolId|currentSchool\(|actorForAction/);
      expect(src, file).toMatch(/staffFor(Page|Action)\(/);
    }
  });
});

describe("the whole width (#94)", () => {
  it("the register and the home page sit in the shared page frame, not a centred column", () => {
    for (const file of [PAGE, HOME]) {
      const src = code(file);
      expect(src, file).toMatch(/PAGE_GUTTER/);
      expect(src, file).not.toMatch(/\bmx-auto\b/);
    }
  });
});

describe("the owner's decisions of 1 October 2026", () => {
  it("has no button that marks everyone present: a teacher calls each child", () => {
    const src = code(REGISTER).toLowerCase();
    expect(src).not.toMatch(/all present|everyone present|mark the rest|markall/);
  });

  it("Named so far leaves out a teacher who moved to the office's kind of account or left before the day, as the database does (#1262)", () => {
    const src = code(PAGE);
    const reader = src.slice(src.indexOf("async function readNaming"), src.indexOf("const notTheirs"));
    expect(reader).toMatch(/\.from\("staff"\)\.select\("id, full_name, role, joined_on, left_on"\)/);
    expect(reader).toMatch(/const namings: Naming\[\] = namesToList\(kept, namedPeople, /);
    expect(reader).toMatch(/return \{ namings,/);
    expect(reader).not.toMatch(/upcomingNamings\(/);
  });

  it("the days offered end with the Class teacher's time: the page hands the box her stretches and whether she is the admin (#1252)", () => {
    const src = code(PAGE);
    const reader = src.slice(src.indexOf("async function readNaming"), src.indexOf("const notTheirs"));
    expect(reader).toMatch(/offeredDays\(namingDays\(today, \{ startsOn: session\.starts_on, endsOn: session\.ends_on \}\), \{ classTeacherSpans, iAmAdmin \}\)/);
    expect(reader).toMatch(/const classTeacherSpans: ClassTeacherSpan\[\] = /);
    expect(reader).toMatch(/const iAmAdmin = adminIds\.has\(actor\.staffId\)/);
  });

  it("each button of the naming box shows only its own work: Name saves apart from every Remove, and each Remove from the others (#1252)", () => {
    const src = code(NAME_BOX);
    expect(src).toMatch(/busy=\{nameButtonSaving\(box\)\}/);
    expect(src).toMatch(/pending=\{removeButtonSaving\(box, n\.day\)\}/);
    expect(src).toMatch(/error=\{box\.removeError\?\.day === n\.day \? box\.removeError\.text : null\}/);
    // One shared "saving" slot is what let every Remove, and the Name button, read "Saving…" together.
    expect(src).not.toMatch(/useTransition|isPending|pending=\{box\.(naming|removing)\b/);
  });

  it("a name shows in the Named so far list right after Name or Remove, without a reload, past the Next.js 15.5 stall (#252)", () => {
    const src = code(NAME_BOX);
    // Each successful save waits for the list, the list's arrival ends the wait, and the page is nudged meanwhile.
    expect(src).toMatch(/useRedrawNudge\(awaitingList, awaitingList\)/);
    expect(src).toMatch(/useEffect\(\(\) => setAwaitingList\(false\), \[namings\]\)/);
    expect(src.match(/setAwaitingList\(true\)/g)).toHaveLength(2);
    // Each save clears the wait before it answers, so a save after a long wait still starts a nudge of its own.
    expect(src.match(/setAwaitingList\(false\);/g)).toHaveLength(2);
  });

  it("only someone who takes the Section's attendance reaches its register, as the database answers (#64, audit F-046)", () => {
    const src = code(PAGE);
    expect(src).toMatch(/registersIKeep\(/);
    expect(src).toMatch(/registersOpenToday\(/);
    // The tick "Take attendance" opens no register by itself any more.
    expect(src).not.toMatch(/"attendance\.mark"/);
  });

  it("the home page says 'Your class: 8-B' and knows no co-class teacher", () => {
    // Today's register is an item of "Waiting for you" on the home page, named
    // with the owner's heading (the owner, 26 October 2026).
    expect(code(REGISTER_ITEM)).toMatch(/`Your class: \$\{section\}`/);
    for (const file of [HOME, HOME_COPY, REGISTER_ITEM]) expect(code(file), file).not.toMatch(/co_class_teacher|co-class|coClass/i);
  });

  it("never sends who marked a child: the database records it", () => {
    expect(code(ACTIONS)).not.toMatch(/marked_by|marked_at/);
  });
});

describe("a child collected early on the class attendance page (docs/early-collection.md)", () => {
  it("reads who left early from section_children_collected_early(), which says when and never who took him", () => {
    const src = code(PAGE);
    expect(src).toMatch(/rpc\("section_children_collected_early", \{ p_section: sectionId, p_day: day \}\)/);
    expect(src).not.toMatch(/early_collections/);
    expect(src).toMatch(/leftEarlyAt: leftEarly\.get\(p\.student_id\) \?\? null/);
  });

  it("shows \"Left early at\" under the child's name and saves or changes no mark for it", () => {
    const src = code(REGISTER);
    expect(src).toMatch(/row\.leftEarlyAt \? <p className="mt-0\.5 text-\[15px\] text-muted">\{COLLECT_WORDS\.leftEarly\(row\.leftEarlyAt\)\}<\/p> : null/);
    expect(src).not.toMatch(/leftEarlyAt[^\n]*mark\(/);
  });
});

describe("a child's leave on the register (docs/children-leave.md)", () => {
  it("reads who is on leave from section_children_on_leave(), which says who and never why", () => {
    const src = code(PAGE);
    expect(src).toMatch(/rpc\("section_children_on_leave", \{ p_section: sectionId, p_day: day \}\)/);
    expect(src).not.toMatch(/student_leaves/);
  });

  it("saves and changes a leave mark only on the person's press, through the save a tap uses", () => {
    const src = code(REGISTER);
    // The two ways Approved leave is saved for a child on leave: the button above the rows, and the row's own.
    expect(src).toMatch(/for \(const r of children\) void save\(r\.studentId, "approved_leave"\);/);
    expect(src).toMatch(/mark\("approved_leave"\);/);
    // Each of those buttons leaves the page as it is pressed, so it first sends the keyboard to the child's own button (#121).
    expect(src.match(/document\.getElementById\(markButtonId\([^)]*"approved_leave"\)\)\?\.focus\(\);/g)).toHaveLength(2);
    // Nothing is offered to save on a day the school is closed.
    expect(src).toMatch(/leaveToSave\(rows, schoolOpen\)/);
    expect(code(PAGE)).toMatch(/schoolOpen=\{!closedToday\}/);
    // Nothing saves it as the register opens.
    expect(src).not.toMatch(/useEffect\([^)]*approved_leave/);
  });
});

describe("keeping the keyboard's place (#121)", () => {
  it("a saving button ignores presses instead of being disabled", () => {
    const src = code(REGISTER);
    expect(src).toMatch(/aria-disabled=\{pending/);
    expect(src).not.toMatch(/(?<![-\w])disabled=\{/);
  });
});
