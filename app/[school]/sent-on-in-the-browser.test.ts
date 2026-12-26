// Five pages of the school send a person straight on when there is only one
// place to go: Marks and Remarks to a teacher's one group or Section,
// Timetable to the admin's own timetable in School set-up, Salaries to the
// month the picker named, and Applications to the person's last filters. They
// used to do it with redirect(), which under the school's loading screen
// loads the new page a second time about a second later and wipes what the
// person has typed (#1674). Each now answers with MoveOn, which moves the
// person once, in the browser. These call each page as Next.js would, with
// the reads answered here, and look at what it gives back.

import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MoveOn from "@/components/app/MoveOn";

const answers = vi.hoisted(() => ({
  actor: null as unknown,
  markGroups: [] as { id: string }[],
  resultSections: [] as { id: string }[],
  classSections: [] as { id: string }[],
  remarkGroups: [] as { id: string }[],
  place: null as unknown,
  salaries: null as unknown,
  remembered: null as unknown,
}));

vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: async () => answers.actor }));
vi.mock("@/app/[school]/marks/read", () => ({ readMarkGroups: async () => answers.markGroups }));
vi.mock("@/app/[school]/marks/results", () => ({ readResultSections: async () => answers.resultSections }));
vi.mock("@/app/[school]/your-class/read", () => ({ readMyClassSections: async () => answers.classSections }));
vi.mock("@/app/[school]/remarks/read", () => ({
  writesRemarks: () => true,
  readRemarkGroups: async () => answers.remarkGroups,
  readGroupRoster: async () => [],
  readSectionRoster: async () => ({ rows: [] }),
}));
vi.mock("@/lib/habits/recent", () => ({ readLastOpened: async () => null }));
vi.mock("@/app/[school]/timetable/holder", () => ({ timetablePlace: async () => answers.place }));
vi.mock("@/lib/pay/salaries-reads", () => ({ salariesForPage: async () => answers.salaries, readSalaryMonths: async () => [] }));
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: async () => ({}) }));
vi.mock("@/lib/habits/choices", () => ({ CONTROLS: { applicationsFilters: "applications-filters" }, readChoice: async () => answers.remembered }));
vi.mock("@/lib/admissions/applications", async (original) => ({
  ...(await original<typeof import("@/lib/admissions/applications")>()),
  readApplications: async () => [],
}));

const teacher = { role: "teacher", schoolId: "school-1", slug: "dev-school", codes: ["remarks.write", "pupils.admit"], supabase: fakeSupabase() };
const admin = { ...teacher, role: "admin" };
const params = Promise.resolve({ school: "dev-school" });

/** The few tables Applications reads itself: one session and one Class, each with its id. */
function fakeSupabase() {
  const rows: Record<string, { id: string }[]> = { academic_sessions: [{ id: "session-1" }], class_levels: [{ id: "class-1" }] };
  return {
    from(table: string) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: async () => ({ data: rows[table] ?? [], error: null }),
      };
      return chain;
    },
  };
}

/** Where the page sends the person, if it answers with MoveOn; a redirect() throws here instead. */
async function sentTo(page: Promise<unknown>): Promise<string | null> {
  const drawn = await page;
  if (isValidElement(drawn) && drawn.type === MoveOn) return (drawn as ReactElement<{ href: string }>).props.href;
  return null;
}

beforeEach(() => {
  answers.actor = teacher;
  answers.markGroups = [];
  answers.resultSections = [];
  answers.classSections = [];
  answers.remarkGroups = [];
  answers.place = null;
  answers.salaries = teacher;
  answers.remembered = null;
});

describe("A page with one place to go sends the person there once, in the browser (#1674)", () => {
  it("Marks: Mr Tarun (teacher of Mathematics in 4-A, nothing else) goes straight to that group", async () => {
    const { default: MarksPage } = await import("./marks/page");
    answers.markGroups = [{ id: "group-4a-maths" }];
    expect(await sentTo(MarksPage({ params }))).toBe("/dev-school/marks/groups/group-4a-maths");
  });

  it("Marks: someone who sees one Section's results and keeps no group goes straight to that Section", async () => {
    const { default: MarksPage } = await import("./marks/page");
    answers.resultSections = [{ id: "section-8b" }];
    expect(await sentTo(MarksPage({ params }))).toBe("/dev-school/marks/sections/section-8b");
  });

  it("Remarks: a teacher with one group goes straight to it, and a Class teacher with only her Section to hers", async () => {
    const { default: RemarksPage } = await import("./remarks/page");
    answers.remarkGroups = [{ id: "group-4a-maths" }];
    expect(await sentTo(RemarksPage({ params }))).toBe("/dev-school/remarks/groups/group-4a-maths");
    answers.remarkGroups = [];
    answers.classSections = [{ id: "section-4a" }];
    expect(await sentTo(RemarksPage({ params }))).toBe("/dev-school/remarks/sections/section-4a");
  });

  it("Timetable: the admin goes to the timetable in School set-up, and to the same Section's week there", async () => {
    const { default: TimetablePage } = await import("./timetable/page");
    const { default: SectionWeekPage } = await import("./timetable/sections/[sectionId]/page");
    answers.place = { kind: "admin", actor: admin };
    expect(await sentTo(TimetablePage({ params, searchParams: Promise.resolve({}) }))).toBe("/dev-school/admin/timetable");
    expect(await sentTo(SectionWeekPage({ params: Promise.resolve({ school: "dev-school", sectionId: "section-4a" }) }))).toBe(
      "/dev-school/admin/timetable/sections/section-4a",
    );
  });

  it("Salaries: a month picked under Other month opens that month", async () => {
    const { default: SalariesPage } = await import("./salaries/page");
    expect(await sentTo(SalariesPage({ params, searchParams: Promise.resolve({ month: "2026-11" }) }))).toBe("/dev-school/salaries/2026-11");
  });

  it("Applications: opened with no filter, the office sees its last filters", async () => {
    const { default: ApplicationsPage } = await import("./admissions/page");
    answers.remembered = { session: "session-1", class: "class-1", status: null };
    expect(await sentTo(ApplicationsPage({ params, searchParams: Promise.resolve({}) }))).toBe(
      "/dev-school/admissions?session=session-1&class=class-1",
    );
  });
});
