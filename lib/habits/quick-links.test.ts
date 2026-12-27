import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  becauseLine,
  canPin,
  inPlaces,
  linkCandidates,
  MAX_QUICK_LINKS,
  MENU_PLACES,
  pinKey,
  pinnableFor,
  reachesScreen,
  SCREEN_TITLES,
  screenNeeds,
  titleAbout,
  type ArrangementRow,
} from "./quick-links";

// Quick links' rules (habits, slot 2): which rows are links and in what
// order, the four places, the line under a suggestion, and that every page
// Quick links can name is a page Rahat has.

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (minute: number) => `2026-11-01T08:${String(minute).padStart(2, "0")}:00+05:30`;

const pin = (n: number, value: Record<string, unknown>, minute = n): ArrangementRow => ({
  id: id(n),
  kind: "pin",
  key: String(value.screen),
  value,
  started_at: at(minute),
});
const suggestion = (n: number, value: Record<string, unknown>, minute = n): ArrangementRow => ({
  id: id(n),
  kind: "change",
  key: `link:${String(value.screen)}`,
  value: { slot: "link", night: "2026-10-30", ...value },
  started_at: at(minute),
});

describe("linkCandidates", () => {
  it("puts the pins first, in the order pinned, then Rahat's suggestions", () => {
    const rows = [
      suggestion(1, { screen: "/your-class", hour: 13 }),
      pin(3, { screen: "/students" }),
      pin(2, { screen: "/sections/[sectionId]/attendance", subject_kind: "section", subject_id: id(70) }),
    ];
    const got = linkCandidates(rows);
    expect(got.map((l) => [l.screen, l.suggested])).toEqual([
      ["/sections/[sectionId]/attendance", false],
      ["/students", false],
      ["/your-class", true],
    ]);
    expect(got[0]).toMatchObject({ subjectKind: "section", subjectId: id(70) });
    expect(got[2]).toMatchObject({ hour: 13, weekday: null });
  });

  it("leaves out a suggestion whose page is pinned already, other changes, and anything that names no page Rahat keeps", () => {
    const rows = [
      pin(1, { screen: "/your-class" }),
      suggestion(2, { screen: "/your-class", hour: 13 }),
      { ...suggestion(3, { screen: "/marks" }), value: { slot: "lead", screen: "/marks" } },
      pin(4, { screen: "/students/1f0c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b" }),
      pin(5, { screen: "/students/[studentId]", subject_kind: "pupil", subject_id: id(9) }),
      pin(6, { screen: "/students/[studentId]", subject_kind: "child" }),
    ];
    expect(linkCandidates(rows).map((l) => l.id)).toEqual([id(1)]);
  });
});

describe("inPlaces", () => {
  it("keeps four, every pin first, a suggestion only in a place the pins leave", () => {
    const links = [
      { id: "s1", suggested: true },
      { id: "p1", suggested: false },
      { id: "p2", suggested: false },
      { id: "s2", suggested: true },
      { id: "p3", suggested: false },
    ];
    expect(MAX_QUICK_LINKS).toBe(4);
    expect(inPlaces(links).map((l) => l.id)).toEqual(["p1", "p2", "p3", "s1"]);
    const fourPins = ["a", "b", "c", "d"].map((x) => ({ id: x, suggested: false }));
    expect(inPlaces([{ id: "s", suggested: true }, ...fourPins]).map((l) => l.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("becauseLine", () => {
  it("says the part of the day, or the weekday, and never the hour", () => {
    expect(becauseLine(8, null)).toBe("You open it most mornings");
    expect(becauseLine(13, null)).toBe("You open it most afternoons");
    expect(becauseLine(18, null)).toBe("You open it most evenings");
    expect(becauseLine(9, 2)).toBe("You open it most Tuesdays");
    expect(becauseLine(null, null)).toBe("You open it most days");
  });
});

describe("screenNeeds", () => {
  it("names the menu's place a page belongs to, and none for what every member of staff has", () => {
    expect(screenNeeds("/admin/staff/[staffId]")).toBe("isAdmin");
    expect(screenNeeds("/admin")).toBe("isAdmin");
    expect(screenNeeds("/fit")).toBe("isAdmin");
    expect(screenNeeds("/admissions/entry-level/claims")).toBe("runsAdmissions");
    expect(screenNeeds("/students/admit")).toBe("runsAdmissions");
    expect(screenNeeds("/students/board-registration")).toBe("registersBoard");
    expect(screenNeeds("/your-class")).toBe("isClassTeacher");
    expect(screenNeeds("/classes")).toBe("seesClasses");
    expect(screenNeeds("/classes/sections/[sectionId]")).toBe("seesClasses");
    expect(screenNeeds("/marks/tests/[testId]")).toBe("usesMarks");
    expect(screenNeeds("/remarks/children/[studentId]")).toBe("writesRemarks");
    expect(screenNeeds("/notices/new")).toBe("writesNotices");
    expect(screenNeeds("/notices")).toBe("writesNotices");
    expect(screenNeeds("/salaries")).toBe("looksAfterSalaries");
    expect(screenNeeds("/salaries/[month]/[staffId]")).toBe("looksAfterSalaries");
    expect(screenNeeds("/transport")).toBe("keepsTransport");
    expect(screenNeeds("/transport/buses/[busId]")).toBe("keepsTransport");
    expect(screenNeeds("/cover")).toBe("arrangesCover");
    // My pay is everyone's own.
    expect(screenNeeds("/pay")).toBeNull();
    // A notice's own page opens for whoever it reached.
    expect(screenNeeds("/notices/[noticeId]")).toBeNull();
    expect(screenNeeds("/students/[studentId]")).toBeNull();
    expect(screenNeeds("/sections/[sectionId]/attendance")).toBeNull();
    expect(screenNeeds("/calendar")).toBeNull();
  });
});

describe("reachesScreen", () => {
  const nobody = {
    isAdmin: false,
    runsAdmissions: false,
    registersBoard: false,
    isClassTeacher: false,
    seesClasses: false,
    usesMarks: false,
    setsHomework: false,
    writesRemarks: false,
    writesNotices: false,
    looksAfterSalaries: false,
    keepsFees: false,
    keepsTransport: false,
    keepsLibrary: false,
    opensMedicalRoom: false,
    arrangesCover: false,
    entersTimetable: false,
    followsBoard: false,
  };
  it("keeps a Section's results for the principal and the admin, whose menu has no Marks, through Classes", () => {
    expect(reachesScreen("/marks/sections/[sectionId]", { ...nobody, seesClasses: true })).toBe(true);
    expect(reachesScreen("/marks/sections/[sectionId]", { ...nobody, usesMarks: true })).toBe(true);
    expect(reachesScreen("/marks/sections/[sectionId]", nobody)).toBe(false);
  });
  it("leaves the rest of Marks to whoever has Marks in the menu", () => {
    expect(reachesScreen("/marks", { ...nobody, seesClasses: true })).toBe(false);
    expect(reachesScreen("/marks/tests/[testId]", { ...nobody, seesClasses: true })).toBe(false);
    expect(reachesScreen("/marks/tests/[testId]", { ...nobody, usesMarks: true })).toBe(true);
    expect(reachesScreen("/calendar", nobody)).toBe(true);
  });
});

describe("who is offered Pin (audit F-035; Harsh, 5 December 2026: the office reaches a Section's attendance page by a link only)", () => {
  const office = {
    isAdmin: false,
    runsAdmissions: false,
    registersBoard: false,
    isClassTeacher: false,
    seesClasses: false,
    usesMarks: false,
    setsHomework: false,
    writesRemarks: false,
    writesNotices: true,
    looksAfterSalaries: false,
    keepsFees: false,
    keepsTransport: false,
    keepsLibrary: false,
    opensMedicalRoom: false,
    arrangesCover: false,
    entersTimetable: false,
    followsBoard: false,
  };
  const SECTION_ATTENDANCE = "/classes/sections/[sectionId]/attendance";

  it("is not offered to Mrs Das (office) on 4-A's read-only attendance page, which she opens by a link and which her Quick links could never show", () => {
    expect(canPin(SECTION_ATTENDANCE, id(1))).toBe(true);
    expect(pinnableFor(SECTION_ATTENDANCE, id(1), office)).toBe(false);
  });

  it("is offered to the principal and the admin there, and to the office on the pages her menu has", () => {
    expect(pinnableFor(SECTION_ATTENDANCE, id(1), { ...office, seesClasses: true })).toBe(true);
    expect(pinnableFor("/calendar", null, office)).toBe(true);
    expect(pinnableFor("/", null, office)).toBe(false);
  });

  it("is asked by the menu's own Quick links, with the person's reach, where the button is drawn", () => {
    const menu = readFileSync(join(process.cwd(), "components/app/QuickLinks.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");
    expect(menu).toMatch(/const pinnable = here !== null && pinnableFor\(here\.screen, here\.subjectId, reach\);/);
    expect(menu).not.toMatch(/\bcanPin\(/);
  });
});

describe("the pages Quick links can name", () => {
  // Every staff page, as its route's own path under app/[school]/.
  function routes(dir: string, base = ""): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) out.push(...routes(full, `${base}/${entry}`));
      else if (entry === "page.tsx") out.push(base || "/");
    }
    return out;
  }
  const pages = new Set(routes(join(process.cwd(), "app/[school]")));

  it("are all real pages", () => {
    for (const screen of Object.keys(SCREEN_TITLES)) expect(pages, screen).toContain(screen);
    for (const screen of pages) {
      if (titleAbout(screen, "x") !== null) expect(screen, screen).toMatch(/\[[a-zA-Z]+Id\]/);
    }
  });

  it("are every page but Home, a page whose name is in the address, page not found, one Workspace document, meeting or signing, and a page about two records", () => {
    // A visit to a document keeps no record of which document it was, so it cannot be pinned.
    const unpinnable = [...pages].filter((screen) => !canPin(screen, screen.includes("Id]") ? id(1) : null)).sort();
    // A report card stage's page, like an admin area, is named by the part of its address that changes; so is one
    // of the school's documents in School set-up ("Show Rahat your document"), and School set-up is not pinned.
    // A subject's or a test's page of how a Section is doing names the Section and the subject or test, and a
    // Quick link holds one record (hrefFor). Changing one meeting keeps no record of which meeting, as a document,
    // and nor does one conversation in Messages, or one document being signed, which is signed once and done.
    // A month's payslip is named by the month in its address; My pay holds every month. So is a month on
    // Salaries, and one person's month there names two things; Salaries holds every month. Substitutions this month
    // is the principal's and the admin's alone (schools_i_principal(), and the admin), reached from their home page's tile: no place in the menu is
    // theirs alone to hold it, and under Substitution it would show to whoever arranges substitutions, whom it turns away. A plan
    // for a long leave is one person's leave, named by the address's ?who= and ?from=, which a Quick link does not
    // keep; the Leave page lists them. The letter to a child's family about an attendance rule names the child and
    // the rule (?rule=), and is reached from the Class teacher's item and Your Class. A Board rule's shortage list is
    // made once a year for one rule, and is reached from "For your information" and from Attendance rules, which pins.
    // Your time at the school and its pages are for a member of staff in the days after their last day, who has
    // no side menu and no Quick links (the leaving plan, Part 9). A leaver's handover package is reached for a few
    // weeks from the line on its new holder's home page and from the leaver's page in School set-up (L16b). A
    // staff member's page (the memory page plan, P2) is reached from People in the side menu, My details and
    // School set-up; Quick links has no way yet to name the person a pinned one is about, so it is not pinned.
    // One child's attendance is reached from an attendance line on that child's page and names the line (?line=),
    // so, like the attendance letter, it is not pinned (Harsh, 16 December 2026). The page of a house, a club or a
    // team, and the one that chooses its children, are named by the group in their address, which a Quick link has
    // no way yet to hold; the teacher in charge opens it from "Your responsibilities" on her home page, the admin
    // from School set-up.
    // A bus's page is reached from Transport, which pins and lists every bus and route and opens the list of every
    // change. Its Upload sheet page is for the week a school joins, and opens from there too. Bus changes is one day's
    // changes, named by the day in its address (?on=), and is reached from "For your information" that day.
    // Your bus is the driver's and the marshal's, who have no side menu; a teacher put on a bus has it only for those
    // days (Harsh, 22 December 2026).
    // One piece of homework is changed or deleted and done with; Homework, which pins, lists them all.
    // Next year's Sections are arranged for a few weeks before a new school year, and are reached from Home and from Classes.
    expect(unpinnable).toEqual([
      "/",
      "/[...rest]",
      "/admin/[area]",
      "/admin/documents/report-cards/[stage]",
      "/admin/documents/school-documents/[layoutId]",
      "/bus-changes",
      "/calendar/meeting/[meetingId]",
      "/classes/attendance-rules/[ruleId]",
      "/classes/sections/[sectionId]/analytics/subjects/[subjectId]",
      "/classes/sections/[sectionId]/analytics/tests/[testId]",
      "/clubs/[studentGroupId]",
      "/clubs/[studentGroupId]/children",
      "/cover/month",
      "/handover/[staffId]",
      "/homework/[homeworkId]",
      "/leave/plan",
      "/messages/[requestId]",
      "/next-year",
      "/next-year/[classId]",
      "/pay/[month]",
      "/salaries/[month]",
      "/salaries/[month]/[staffId]",
      "/signing/[signingId]",
      "/staff/[staffId]",
      "/students/[studentId]/attendance",
      "/students/[studentId]/attendance-letter",
      "/transport/buses/[busId]",
      "/transport/changes",
      "/transport/children",
      "/transport/children/[studentId]",
      "/transport/routes/[routeId]",
      "/transport/routes/[routeId]/list",
      "/transport/upload",
      "/workspace/[documentId]",
      "/your-bus",
      "/your-time",
      "/your-time/messages/[requestId]",
      "/your-time/pay/[month]",
    ]);
  });

  it("are named as their pages are", () => {
    expect(titleAbout("/sections/[sectionId]/attendance", "7-C")).toBe("7-C register");
    expect(titleAbout("/marks/groups/[groupId]", "Science, 8-B")).toBe("Marks, Science, 8-B");
    expect(titleAbout("/students/[studentId]", "Asha Rao")).toBe("Asha Rao");
    expect(titleAbout("/students", "x")).toBeNull();
    expect(SCREEN_TITLES["/your-class"]).toBe("Your Class");
    expect(SCREEN_TITLES["/classes"]).toBe("Classes");
    expect(titleAbout("/classes/[classId]", "Class 4")).toBe("Class 4");
    expect(titleAbout("/classes/sections/[sectionId]", "4-A")).toBe("4-A");
    expect(titleAbout("/classes/sections/[sectionId]/children", "4-A")).toBe("Children of 4-A");
    expect(titleAbout("/classes/sections/[sectionId]/attendance", "4-A")).toBe("Attendance in 4-A");
    expect(titleAbout("/classes/sections/[sectionId]/term-attendance", "4-A")).toBe("Attendance this term, 4-A");
    expect(titleAbout("/classes/sections/[sectionId]/teachers", "4-A")).toBe("Teachers of 4-A");
    expect(titleAbout("/classes/sections/[sectionId]/coming-up", "4-A")).toBe("Coming up for 4-A");
    expect(titleAbout("/classes/sections/[sectionId]/notices", "4-A")).toBe("Notices to 4-A's families");
    expect(titleAbout("/classes/sections/[sectionId]/analytics", "4-A")).toBe("How 4-A is doing");
    expect(titleAbout("/classes/sections/[sectionId]/remarks", "4-A")).toBe("Remarks for 4-A");
    expect(SCREEN_TITLES["/admissions"]).toBe("Applications");
  });
});

describe("pinKey", () => {
  it("is the key pin_page() gives a page", () => {
    expect(pinKey({ screen: "/students", subjectKind: null, subjectId: null })).toBe("/students");
    expect(pinKey({ screen: "/students/[studentId]", subjectKind: "child", subjectId: id(5) })).toBe(`/students/[studentId]|child:${id(5)}`);
  });
});

describe("MENU_PLACES", () => {
  // The pages Rahat never suggests, because the side menu already holds them
  // (Harsh's choice (a), 1 November 2026): the same list in the menu, here
  // and in the nightly summary.
  it("are the pages the side menu's own links open", () => {
    const menu = readFileSync(join(process.cwd(), "components/app/SideMenu.tsx"), "utf8");
    const opened = [...menu.matchAll(/<MenuLink href=\{`\/\$\{school\}([^`]*)`\}/g)].map((m) => m[1] || "/");
    expect(opened.length).toBeGreaterThan(5);
    expect([...opened].sort()).toEqual([...MENU_PLACES].sort());
  });

  it("are the pages the nightly summary never suggests", () => {
    // The newest migration that sets habits_suggest_links()'s list of the menu's places.
    const dir = join(process.cwd(), "supabase/migrations");
    const newest = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => readFileSync(join(dir, f), "utf8"))
      .filter((sql) => sql.includes("c_menu constant text[]"))
      .at(-1)!;
    const list = newest.match(/c_menu constant text\[\] := array\[([^\]]*)\]/);
    expect(list).not.toBeNull();
    const pages = [...list![1]!.matchAll(/'([^']*)'/g)].map((m) => m[1]);
    expect([...pages].sort()).toEqual([...MENU_PLACES].sort());
  });

  it("are pages a person can still pin, but Home", () => {
    for (const screen of MENU_PLACES) expect(canPin(screen, null), screen).toBe(screen !== "/");
  });
});
