// The side menu down the left of every page, staff and parent alike (the
// owner, 7 and 26 October 2026; docs/product-look.md, "The side menu"). Its
// rules are read from side-menu.ts; what the components do with them is a
// property of their source, scanned here because vitest in this repository has
// no DOM (see app/sign-up/page.test.ts). Which parent page raises which row is
// tested with parentPlace in app/parent/parent-view.test.ts.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { currentPlace, ICON_MOVES, iconClass, MENU_COOKIE, MENU_COPY, menuCollapsed, menuCookie, MENU_SHADOW_ROOM, rowClass, scrollToShow, TIP } from "./side-menu";

const here = path.dirname(fileURLToPath(import.meta.url));

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
}

const frame = stripComments(readFileSync(path.join(here, "MenuFrame.tsx"), "utf8"));
const menu = stripComments(readFileSync(path.join(here, "SideMenu.tsx"), "utf8"));
const parentMenu = stripComments(readFileSync(path.join(here, "../../app/parent/ParentSideMenu.tsx"), "utf8"));
const layouts = ["../../app/[school]/layout.tsx", "../../app/parent/layout.tsx"].map((file) =>
  stripComments(readFileSync(path.join(here, file), "utf8")),
);
// Which places a member of staff has, read for the layout and for Rahat's bar alike.
const reach = stripComments(readFileSync(path.join(here, "../../app/[school]/menu-reach.ts"), "utf8"));
const row = stripComments(readFileSync(path.join(here, "MenuRow.tsx"), "utf8"));
const signOut = stripComments(readFileSync(path.join(here, "SignOutButton.tsx"), "utf8"));
const bell = stripComments(readFileSync(path.join(here, "Bell.tsx"), "utf8"));
const quickLinks = stripComments(readFileSync(path.join(here, "QuickLinks.tsx"), "utf8"));

describe("which place the menu raises as the current page", () => {
  it("raises Home on the school's home page, with or without a closing slash", () => {
    expect(currentPlace("/dev-school", "dev-school")).toBe("home");
    expect(currentPlace("/dev-school/", "dev-school")).toBe("home");
  });

  it("raises Home on a register too, which a teacher opens from her home page", () => {
    expect(currentPlace("/dev-school/sections/0b7c/attendance", "dev-school")).toBe("home");
  });

  it("raises each place on its own page and every page beneath it", () => {
    expect(currentPlace("/dev-school/students", "dev-school")).toBe("students");
    expect(currentPlace("/dev-school/students/9f2a", "dev-school")).toBe("students");
    expect(currentPlace("/dev-school/staff", "dev-school")).toBe("staff");
    expect(currentPlace("/dev-school/staff/7b31", "dev-school")).toBe("staff");
    expect(currentPlace("/dev-school/your-class", "dev-school")).toBe("yourClass");
    expect(currentPlace("/dev-school/classes", "dev-school")).toBe("classes");
    expect(currentPlace("/dev-school/classes/4c1d", "dev-school")).toBe("classes");
    expect(currentPlace("/dev-school/classes/sections/4a", "dev-school")).toBe("classes");
    expect(currentPlace("/dev-school/marks", "dev-school")).toBe("marks");
    expect(currentPlace("/dev-school/marks/tests/5c1d", "dev-school")).toBe("marks");
    expect(currentPlace("/dev-school/marks/sections/4a", "dev-school")).toBe("marks");
    expect(currentPlace("/dev-school/remarks", "dev-school")).toBe("remarks");
    expect(currentPlace("/dev-school/remarks/children/9f2a", "dev-school")).toBe("remarks");
    expect(currentPlace("/dev-school/notices", "dev-school")).toBe("notices");
    expect(currentPlace("/dev-school/notices/new", "dev-school")).toBe("notices");
    expect(currentPlace("/dev-school/calendar", "dev-school")).toBe("calendar");
    expect(currentPlace("/dev-school/workspace", "dev-school")).toBe("workspace");
    expect(currentPlace("/dev-school/workspace/9f2a", "dev-school")).toBe("workspace");
    // School set-up's own Calendar belongs to School set-up.
    expect(currentPlace("/dev-school/admin/calendar", "dev-school")).toBe("setUp");
    expect(currentPlace("/dev-school/admissions/entry-level/draws", "dev-school")).toBe("admissions");
    expect(currentPlace("/dev-school/admin", "dev-school")).toBe("setUp");
    expect(currentPlace("/dev-school/admin/classes/4a", "dev-school")).toBe("setUp");
    expect(currentPlace("/dev-school/fit", "dev-school")).toBe("fit");
    expect(currentPlace("/dev-school/me", "dev-school")).toBe("me");
    expect(currentPlace("/dev-school/memory", "dev-school")).toBe("memory");
    expect(currentPlace("/dev-school/chats", "dev-school")).toBe("chats");
    expect(currentPlace("/dev-school/pay", "dev-school")).toBe("pay");
    expect(currentPlace("/dev-school/pay/2026-10", "dev-school")).toBe("pay");
    expect(currentPlace("/dev-school/feedback", "dev-school")).toBe("feedback");
    expect(currentPlace("/dev-school/library", "dev-school")).toBe("library");
    expect(currentPlace("/dev-school/salaries", "dev-school")).toBe("salaries");
    expect(currentPlace("/dev-school/salaries/2026-10/9f2a", "dev-school")).toBe("salaries");
    expect(currentPlace("/dev-school/transport", "dev-school")).toBe("transport");
    expect(currentPlace("/dev-school/transport/buses/9f2a", "dev-school")).toBe("transport");
    expect(currentPlace("/dev-school/cover", "dev-school")).toBe("cover");
    expect(currentPlace("/dev-school/timetable", "dev-school")).toBe("timetable");
    expect(currentPlace("/dev-school/timetable/sections/9a", "dev-school")).toBe("timetable");
    // School set-up's own Timetable stays under School set-up.
    expect(currentPlace("/dev-school/admin/timetable", "dev-school")).toBe("setUp");
  });

  it("raises Classes on a Section's report cards for whoever issues them, which Classes holds rather than a row of their own", () => {
    expect(currentPlace("/dev-school/report-cards", "dev-school")).toBe("classes");
    expect(currentPlace("/dev-school/report-cards/4a", "dev-school")).toBe("classes");
    // A Class teacher's own report cards stay in Your Class.
    expect(currentPlace("/dev-school/your-class/report-cards", "dev-school")).toBe("yourClass");
  });

  it("raises nothing for a page that belongs to no place, or an address that only starts like one", () => {
    expect(currentPlace("/dev-school/no-such-page", "dev-school")).toBeNull();
    expect(currentPlace("/dev-school/studentship", "dev-school")).toBeNull();
    expect(currentPlace("/dev-school-two", "dev-school")).toBeNull();
  });
});

describe("remembering a collapsed menu on this computer", () => {
  it("stores the choice for a year, for every page of Rahat on this computer", () => {
    expect(menuCookie(true)).toBe(`${MENU_COOKIE}=collapsed; path=/; max-age=31536000; samesite=lax`);
  });

  it("clears it on expanding, because expanded is how the menu opens anyway", () => {
    expect(menuCookie(false)).toBe(`${MENU_COOKIE}=; path=/; max-age=0; samesite=lax`);
  });

  it("opens expanded unless the stored choice says collapsed", () => {
    expect(menuCollapsed("collapsed")).toBe(true);
    expect(menuCollapsed(undefined)).toBe(false);
    expect(menuCollapsed("")).toBe(false);
    expect(menuCollapsed("anything else")).toBe(false);
  });

  it("writes the choice when the person collapses or expands it, and the menu starts from what the layout read", () => {
    expect(frame).toMatch(/document\.cookie = menuCookie\(next\)/);
    expect(frame).toMatch(/useState\(startCollapsed\)/);
  });

  it("is read by both layouts, so the menu arrives as it was left on either side", () => {
    for (const layout of layouts) {
      expect(layout).toMatch(/menuCollapsed\(\(await cookies\(\)\)\.get\(MENU_COOKIE\)\?\.value\)/);
      expect(layout).toMatch(/startCollapsed=\{startCollapsed\}/);
    }
  });
});

describe("how a row looks", () => {
  it("raises the current page on the deeper wine tint, in bold", () => {
    expect(rowClass(true, false)).toMatch(/\bbg-current-page shadow-current-page font-semibold\b/);
    expect(iconClass("hop", true)).toMatch(/\btext-primary\b/);
  });

  it("tints an idle row at 6% on hover and 12% when pressed, and leaves the current page's tint alone", () => {
    expect(rowClass(false, false)).toMatch(/hover:bg-text\/\[0\.06\] active:bg-text\/\[0\.12\]/);
    expect(rowClass(true, false)).not.toMatch(/hover:/);
  });

  it("never marks a row with a coloured bar along an edge", () => {
    for (const current of [true, false]) {
      for (const collapsed of [true, false]) {
        expect(rowClass(current, collapsed)).not.toMatch(/\bborder-[lrbt]\b|\bborder-[lrbt]-\d|\bborder-primary\b/);
      }
    }
  });

  it("moves an icon only when the computer has not asked for less motion", () => {
    for (const move of Object.values(ICON_MOVES)) {
      for (const cls of move.split(" ")) expect(cls).toMatch(/^motion-safe:group-hover\/row:/);
    }
  });
});

describe("the name beside an icon when the menu is collapsed", () => {
  it("appears after 0.3 seconds, on hover and on keyboard focus", () => {
    expect(TIP).toMatch(/group-hover\/row:visible/);
    expect(TIP).toMatch(/group-focus-visible\/row:visible/);
    expect(TIP).toMatch(/group-hover\/row:delay-300/);
    expect(TIP).toMatch(/group-focus-visible\/row:delay-300/);
  });

  it("can be hovered, so it stays while the pointer is on it", () => {
    expect(TIP).toMatch(/group-hover\/row:pointer-events-auto/);
  });

  it("hides on Escape, and comes back when the pointer or the keyboard next arrives", () => {
    expect(TIP).toMatch(/group-data-\[hush\]\/row:invisible!/);
    expect(frame).toMatch(/e\.key !== "Escape"/);
    expect(frame).toMatch(/row\.setAttribute\("data-hush", ""\)/);
    expect(frame).toMatch(/row\.removeAttribute\("data-hush"\)/);
  });

  it("is shown on screen only: a screen reader hears the row's own word", () => {
    expect(row).toMatch(/collapsed \? "sr-only"/);
    expect(row).toMatch(/<span aria-hidden="true" className=\{TIP\}>/);
  });
});

describe("what the staff menu holds", () => {
  it("shows only the places a person can use", () => {
    expect(menu).toMatch(/\{isClassTeacher \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/your-class`\}/);
    expect(menu).toMatch(/\{classes \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/classes`\}[^>]*label=\{classes\}/);
    expect(menu).toMatch(/\{usesMarks \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/marks`\}/);
    expect(menu).toMatch(/\{writesRemarks \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/remarks`\}/);
    expect(menu).toMatch(/\{writesNotices \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/notices`\}/);
    expect(menu).toMatch(/\{runsAdmissions \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/admissions`\}/);
    expect(menu).toMatch(/\{isAdmin \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/admin`\}/);
    expect(menu).toMatch(/\{looksAfterSalaries \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/salaries`\}/);
  });

  it("gives every employee People, the staff list, right after Students, whatever their job (Harsh's answer (a), 14 December 2026)", () => {
    expect(menu).toMatch(/<MenuLink href=\{`\/\$\{school\}\/staff`\}[^>]*label=\{MENU_COPY\.staff\}/);
    const students = menu.indexOf("/students`");
    expect(menu.indexOf("/staff`")).toBeGreaterThan(students);
    // Nothing between the two rows, and no condition around Staff's: everyone has it, as everyone has Students.
    const between = menu.slice(students, menu.indexOf("<MenuLink href={`/${school}/staff`}"));
    expect(between).not.toMatch(/MenuLink|\? \(/);
    expect(MENU_COPY.staff).toBe("People");
  });

  it("gives whoever arranges cover at this school Cover, after Workspace and before Admissions, as the Cover page answers it", () => {
    expect(menu).toMatch(/\{arrangesCover \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/cover`\}/);
    expect(menu.indexOf("/cover`")).toBeGreaterThan(menu.indexOf("/workspace`"));
    expect(menu.indexOf("/cover`")).toBeLessThan(menu.indexOf("/admissions`"));
    expect(reach).toMatch(/arrangesCoverAt\(supabase, schoolId\)/);
    expect(layouts[0]).toMatch(/arrangesCover=\{arrangesCover\}/);
  });

  it("gives Mr Dev, Timetable in Charge for Classes 9 to 12, Timetable after Substitution, and nobody without the job (audit F-250)", () => {
    expect(menu).toMatch(/\{entersTimetable \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/timetable`\}/);
    expect(menu.indexOf("/timetable`")).toBeGreaterThan(menu.indexOf("/cover`"));
    expect(menu.indexOf("/timetable`")).toBeLessThan(menu.indexOf("/leave`"));
    expect(reach).toMatch(/entersTimetableAt\(supabase, schoolId\)/);
    expect(layouts[0]).toMatch(/entersTimetable=\{entersTimetable\}/);
  });

  // Whoever the admin gives "See salaries" has the row too (should-have b22, audit F-017; schools_i_see_pay()
  // answers both ticks, migration 20261223070000).
  it("gives whoever looks after or sees salaries Salaries, after Admissions and before School set-up, as the database answers it", () => {
    expect(menu.indexOf("/salaries`")).toBeGreaterThan(menu.indexOf("/admissions`"));
    expect(menu.indexOf("/salaries`")).toBeLessThan(menu.indexOf("/admin`"));
    expect(reach).toMatch(/supabase\.rpc\("schools_i_see_pay"\)/);
    expect(reach).toMatch(/const looksAfterSalaries = !paying\.error && \(paying\.data \?\? \[\]\)\.includes\(schoolId\);/);
    expect(layouts[0]).toMatch(/looksAfterSalaries=\{looksAfterSalaries\}/);
  });

  it("gives whoever sets homework today Homework, after Marks and before Remarks, as the database answers it (the owner, 22 December 2026)", () => {
    expect(menu).toMatch(/\{setsHomework \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/homework`\}[^>]*label=\{MENU_COPY\.homework\}/);
    expect(menu.indexOf("/homework`")).toBeGreaterThan(menu.indexOf("/marks`"));
    expect(menu.indexOf("/homework`")).toBeLessThan(menu.indexOf("/remarks`"));
    expect(reach).toMatch(/setsHomeworkAt\(supabase, schoolId\)/);
    expect(layouts[0]).toMatch(/setsHomework=\{setsHomework\}/);
    expect(MENU_COPY.homework).toBe("Homework");
    expect(currentPlace("/dev/homework", "dev")).toBe("homework");
    expect(currentPlace("/dev/homework/piece-1", "dev")).toBe("homework");
  });

  it("gives whoever keeps fees, and the admin, Fees after Salaries and before School set-up, as the database answers it (the owner, 21 December 2026)", () => {
    expect(menu).toMatch(/\{keepsFees \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/fees`\}[^>]*label=\{MENU_COPY\.fees\}/);
    expect(menu.indexOf("/fees`")).toBeGreaterThan(menu.indexOf("/salaries`"));
    expect(menu.indexOf("/fees`")).toBeLessThan(menu.indexOf("/admin`"));
    expect(reach).toMatch(/supabase\.rpc\("schools_i_keep_fees"\)/);
    expect(reach).toMatch(/const keepsFees = !keeping\.error && \(keeping\.data \?\? \[\]\)\.includes\(schoolId\);/);
    expect(layouts[0]).toMatch(/keepsFees=\{keepsFees\}/);
    expect(MENU_COPY.fees).toBe("Fees");
  });

  it("gives the admin alone Fit my school, right after School set-up, where she asks Rahat for a change in her own words (decision card D-0010)", () => {
    expect(menu).toMatch(/\{isAdmin \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/fit`\}[^>]*label=\{MENU_COPY\.fit\}/);
    expect(menu.indexOf("/fit`")).toBeGreaterThan(menu.indexOf("/admin`"));
    expect(MENU_COPY.fit).toBe("Fit my school");
  });

  it("gives whoever keeps transport, and the admin, Transport after Fees and before School set-up, as the database answers it (the owner, 22 December 2026)", () => {
    expect(menu).toMatch(/\{keepsTransport \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/transport`\}[^>]*label=\{MENU_COPY\.transport\}/);
    expect(menu.indexOf("/transport`")).toBeGreaterThan(menu.indexOf("/fees`"));
    expect(menu.indexOf("/transport`")).toBeLessThan(menu.indexOf("/admin`"));
    expect(reach).toMatch(/supabase\.rpc\("schools_i_keep_transport"\)/);
    expect(reach).toMatch(/const keepsTransport = !transporting\.error && \(transporting\.data \?\? \[\]\)\.includes\(schoolId\);/);
    expect(layouts[0]).toMatch(/keepsTransport=\{keepsTransport\}/);
    expect(MENU_COPY.transport).toBe("Transport");
  });

  it("gives whoever keeps the library, and the admin, Library after Fees and before School set-up, as the database answers it (the owner, 22 December 2026)", () => {
    expect(menu).toMatch(/\{keepsLibrary \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/library`\}[^>]*label=\{MENU_COPY\.library\}/);
    expect(menu.indexOf("/library`")).toBeGreaterThan(menu.indexOf("/fees`"));
    expect(menu.indexOf("/library`")).toBeLessThan(menu.indexOf("/admin`"));
    expect(reach).toMatch(/supabase\.rpc\("schools_i_keep_library"\)/);
    expect(reach).toMatch(/const keepsLibrary = !lending\.error && \(lending\.data \?\? \[\]\)\.includes\(schoolId\);/);
    expect(layouts[0]).toMatch(/keepsLibrary=\{keepsLibrary\}/);
    expect(MENU_COPY.library).toBe("Library");
  });

  it("gives the medical room and the admin Medical room after Library and before School set-up, as the database answers it (Harsh, 22 December 2026)", () => {
    expect(menu).toMatch(/\{opensMedicalRoom \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/medical-room`\}[^>]*label=\{MENU_COPY\.medicalRoom\}/);
    expect(menu.indexOf("/medical-room`")).toBeGreaterThan(menu.indexOf("/library`"));
    expect(menu.indexOf("/medical-room`")).toBeLessThan(menu.indexOf("/admin`"));
    expect(reach).toMatch(/supabase\.rpc\("schools_i_record_health"\)/);
    expect(layouts[0]).toMatch(/opensMedicalRoom=\{opensMedicalRoom\}/);
    expect(MENU_COPY.medicalRoom).toBe("Medical room");
    expect(currentPlace("/nextgen/medical-room", "nextgen")).toBe("medicalRoom");
  });

  it("gives everyone My pay at the foot, after My memory and before My details", () => {
    // Not behind a condition: the comment before it is stripped to {}.
    expect(menu).toMatch(/<\/li>\s*\{\}\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/pay`\}/);
    expect(menu.indexOf("/pay`")).toBeGreaterThan(menu.indexOf("/memory`"));
    expect(menu.indexOf("/pay`")).toBeLessThan(menu.indexOf("/me`"));
  });

  it("gives everyone Feedback and ideas at the foot, after My pay and before My details (docs/adapting-plan.md, section 5.8)", () => {
    // Not behind a condition: the comment before it is stripped to {}.
    expect(menu).toMatch(/<\/li>\s*\{\}\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/feedback`\}/);
    expect(menu.indexOf("/feedback`")).toBeGreaterThan(menu.indexOf("/pay`"));
    expect(menu.indexOf("/feedback`")).toBeLessThan(menu.indexOf("/me`"));
  });

  it("gives the principal and the admin Classes, under Home, in the school's own word for its Classes", () => {
    expect(menu.indexOf("/classes`")).toBeGreaterThan(menu.indexOf("/your-class`"));
    expect(menu.indexOf("/classes`")).toBeLessThan(menu.indexOf("/students`"));
    expect(reach).toMatch(/const seesClasses = classesFor\(role\);/);
    expect(layouts[0]).toMatch(/classes=\{seesClasses \? \(words\?\.terms\.Classes \?\? DEFAULT_TERMS\.Classes\) : null\}/);
  });

  it("gives the principal and the admin Marks only when they keep a group's marks, since Classes holds every Section's results", () => {
    expect(reach).toMatch(/const usesMarks = keepsMarks \|\| \(seesResults && !seesClasses\);/);
    // A Section's results opened from Classes raise Classes for someone with no Marks row.
    expect(menu).toMatch(/const place = found === "marks" && !usesMarks && classes \? "classes" : found;/);
  });

  it("gives everyone Messages, after Notices", () => {
    // Not behind a condition: the comment before it is stripped to {}.
    expect(menu).toMatch(/\) : null\}\s*\{\}\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/messages`\}/);
    expect(menu.indexOf("/messages`")).toBeGreaterThan(menu.indexOf("/notices`"));
    expect(currentPlace("/dev-school/messages", "dev-school")).toBe("messages");
    expect(currentPlace("/dev-school/messages/new", "dev-school")).toBe("messages");
    expect(currentPlace("/dev-school/messages/9f2a", "dev-school")).toBe("messages");
  });

  it("gives everyone the Calendar, after Messages", () => {
    expect(menu).toMatch(/<\/li>\s*\{\}\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/calendar`\}/);
    expect(menu.indexOf("/calendar`")).toBeGreaterThan(menu.indexOf("/messages`"));
  });

  it("gives everyone the Workspace, after the Calendar and before Admissions", () => {
    expect(menu).toMatch(/<\/li>\s*\{\}\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/workspace`\}/);
    expect(menu.indexOf("/workspace`")).toBeGreaterThan(menu.indexOf("/calendar`"));
    expect(menu.indexOf("/workspace`")).toBeLessThan(menu.indexOf("/admissions`"));
  });

  it("gives everyone School rules, after Leave and before Admissions (audit F-045; Harsh's answer a, 8 December 2026)", () => {
    expect(menu).toMatch(/<\/li>\s*\{\}\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/rules`\} icon=\{ScrollText\}/);
    expect(menu.indexOf("/rules`")).toBeGreaterThan(menu.indexOf("/leave`"));
    expect(menu.indexOf("/rules`")).toBeLessThan(menu.indexOf("/admissions`"));
    expect(MENU_COPY.rules).toBe("School rules");
    expect(currentPlace("/dev-school/rules", "dev-school")).toBe("rules");
  });

  it("offers the parent side to someone who is both, and never to the admin", () => {
    expect(menu).toMatch(/\{isParent && !isAdmin \? \(\s*<li>\s*<MenuLink href="\/parent"/);
  });

  it("leads home from the Rahat name", () => {
    expect(menu).toMatch(/home=\{`\/\$\{school\}`\}/);
  });
});

describe("the frame both sides share", () => {
  it("marks the current page for a screen reader too", () => {
    expect(frame).toMatch(/aria-current=\{current \? "page" : undefined\}/);
  });

  it("ends with Sign out, whose panel opens beside the menu, 16px clear of it", () => {
    expect(frame).toMatch(/<SignOutButton collapsed=\{collapsed\} \/>/);
    expect(signOut).toMatch(/className="absolute left-full bottom-0 z-50 ml-\[31px\]/);
  });

  it("is named for a screen reader, and stays off a printed page", () => {
    expect(frame).toMatch(/aria-label=\{MENU_COPY\.label\}/);
    expect(frame).toMatch(/print:hidden/);
  });

  it("says what its collapse button will do", () => {
    expect(frame).toMatch(/aria-label=\{collapsed \? MENU_COPY\.expand : MENU_COPY\.collapse\}/);
  });
  it("scrolls the places and the Quick links together when open on a short screen, never the Quick links in a box of their own, and never when collapsed", () => {
    // A 723-pixel-high window hid a suggestion's Keep and Remove inside the
    // Quick links' own scrolling box (the habits browser check, 1 November
    // 2026). Collapsed, the names beside the icons sit outside the menu, where
    // a scrolling box would clip them, and so do the bell's and Sign out's
    // panels, which stay outside it.
    expect(frame).toMatch(/className=\{collapsed \? "contents" : "menu-scroll [^"]*\bmin-h-0\b[^"]*\boverflow-y-auto\b[^"]*"\}>\s*<ul className="flex flex-col gap-1">\{places\}<\/ul>\s*\{quickLinks\}\s*<\/div>/);
    expect(quickLinks).not.toMatch(/overflow-y-auto/);
    expect(frame.indexOf("menu-scroll")).toBeGreaterThan(frame.indexOf("{bell}"));
    expect(frame.indexOf("menu-scroll")).toBeLessThan(frame.indexOf("<SignOutButton"));
  });
});

describe("the bell beside the Rahat name (the owner, 26 October 2026)", () => {
  it("sits beside the Rahat name on the staff side, and under the expand button when the menu is collapsed", () => {
    expect(menu).toMatch(/bell=\{<Bell list=\{bell\} information=\{information\} home=\{`\/\$\{school\}`\} school=\{school\} \/>\}/);
    expect(frame).toMatch(/\{collapsed \? \(\s*bell\s*\) : \(\s*<div className="flex items-center gap-1">\s*\{bell\}\s*\{toggleButton\}/);
  });

  it("is read for the bell after the school in the address is known to be the person's, and a failed read shows Couldn't load, never nothing waiting", () => {
    const layout = layouts[0]!;
    const read = layout.lastIndexOf("staffWaiting(school).catch(() => null),");
    expect(read).toBeGreaterThan(layout.indexOf("if (!found)"));
    expect(layout.lastIndexOf("staffInformation(school).catch(() => null),")).toBeGreaterThan(layout.indexOf("if (!found)"));
    expect(layout).toMatch(/bell=\{waiting\}\s*information=\{information\}/);
    expect(bell).toMatch(/aria-label=\{list \? BELL_COPY\.label\(count\) : BELL_COPY\.labelFailed\}/);
    expect(bell).toMatch(/\{!list \? \(\s*<p[^>]*>\{BELL_COPY\.failed\}/);
  });

  it("lists For your information under what is waiting, never in the count, and says when it couldn't be read", () => {
    expect(bell).toMatch(/\{!information \? \(\s*<p[^>]*>\{INFO_COPY\.failed\}/);
    expect(bell).toMatch(/isNew=\{showDay \? false : isNewTo\(item, information\.newSince\)\}/);
    expect(bell).not.toMatch(/bellCount\([^)]*information/);
  });

  it("counts only what has reached its start-by day, and lists those, with the number of the rest", () => {
    expect(bell).toMatch(/bellCount\(list\.items, list\.today\)/);
    expect(bell).toMatch(/list\.items\.filter\(\(i\) => inBell\(i, list\.today\)\)/);
    expect(bell).toMatch(/BELL_COPY\.later\(later\)/);
  });

  it("opens its panel beside the menu, 16px clear of it, and Escape or a press outside closes it", () => {
    expect(bell).toMatch(/aria-expanded=\{open\}/);
    expect(bell).toMatch(/absolute left-full top-0 z-50 ml-\[31px\]/);
    expect(bell).toMatch(/e\.key !== "Escape"/);
    expect(bell).toMatch(/document\.addEventListener\("pointerdown", onPointer\)/);
  });

  it("puts the count before the tab title on every staff page", () => {
    expect(layouts[0]).toMatch(/template: BELL_COPY\.title\(count, "%s"\)/);
  });
});

describe("what the parents' menu holds", () => {
  it("leads home to /parent, and lists each child by name, each leading to their own page", () => {
    expect(parentMenu).toMatch(/home="\/parent"/);
    expect(parentMenu).toMatch(/family\.children\.map\(\(child\) => \(\s*<li key=\{child\.id\}>\s*<MenuLink\s+href=\{childPath\(child\.id\)\}/);
    expect(parentMenu).toMatch(/label=\{child\.fullName\}/);
    expect(parentMenu).toMatch(/current=\{place\?\.kind === "child" && place\.id === child\.id\}/);
  });

  it("offers the School calendar and the Welcome guide once there is a child, and the staff side only to someone who is also staff", () => {
    expect(parentMenu).toMatch(/\{family\.children\.length > 0 \? \(\s*<li>\s*<MenuLink href=\{CALENDAR_PATH\}/);
    expect(parentMenu).toMatch(/\{family\.children\.length > 0 \? \(\s*<li>\s*<MenuLink href=\{GUIDE_PATH\}/);
    expect(parentMenu).toMatch(/\{family\.staff \? \(\s*<li>\s*<MenuLink href="\/app"/);
  });

  // Once there is a child still at a school: send_feedback() takes a parent's feedback only while a child of
  // theirs is still there, and a family whose children have all left keeps 90 days of reading without Rahat
  // (docs/leaving-plan.md, Part 8).
  it("offers Feedback and ideas once there is a child still at a school, after My memory and before My details (docs/adapting-plan.md, section 5.8)", () => {
    expect(parentMenu).toMatch(/\{rahatOn\(family\.children\) \? \(\s*<li>\s*<MenuLink href=\{FEEDBACK_PATH\}/);
    expect(parentMenu.indexOf("href={FEEDBACK_PATH}")).toBeGreaterThan(parentMenu.indexOf("href={MEMORY_PATH}"));
    expect(parentMenu.indexOf("href={FEEDBACK_PATH}")).toBeLessThan(parentMenu.indexOf('href="/parent/me"'));
  });

  it("learns the family only from the parent endpoint, takes every read a page makes, and keeps what it shows when a read fails", () => {
    expect(parentMenu).toMatch(/window\.addEventListener\(FAMILY_READ, onRead\)/);
    expect(parentMenu).toMatch(/void fetchChildren\(\)/);
    expect(parentMenu).toMatch(/if \(read\.ok\) setFamily\(/);
  });

  it("shows each item of a parent's list by the day it arrived, with no New tag, since no visit of theirs is recorded (F-076)", () => {
    const family = stripComments(readFileSync(path.join(here, "../../app/parent/FamilyLists.tsx"), "utf8"));
    expect(family).toMatch(/<InformationCard[^>]*\bshowDay\b/);
    expect(family).not.toMatch(/isNewTo|newSince/);
  });

  it("carries the bell too, read with the page's own lists, each item showing its day and no New tag, cleared through the parent endpoint", () => {
    expect(parentMenu).toMatch(/const \{ lists \} = useParentLists\(\)/);
    expect(parentMenu).toMatch(/lists === null \? null : \(\s*<Bell/);
    expect(parentMenu).toMatch(/information=\{read \? \{ newSince: null, items: read\.information \} : null\}\s*showDay/);
    expect(parentMenu).not.toMatch(/isNewTo/);
    expect(parentMenu).toMatch(/clearFor=\{\(item\) => \(\s*<ListClearButton/);
  });

  it("carries no exclamation marks, no emoji and no curly apostrophes", () => {
    const strings = Object.values(MENU_COPY);
    expect(strings.filter((s) => s.includes("!"))).toEqual([]);
    expect(strings.filter((s) => /\p{Extended_Pictographic}/u.test(s))).toEqual([]);
    expect(strings.filter((s) => /[‘’“”]/.test(s))).toEqual([]);
  });
});

// #1383: at 1440 x 900 the admin's menu list is 481 px tall and its rows need
// 589, so School set-up, the last place, sat out of sight on its own pages.
describe("the chosen row on a screen too short for every row", () => {
  const box = { top: 100, bottom: 581 };

  it("brings School set-up into view on Anita's School set-up page, when it sits below the menu's bottom edge", () => {
    const row = { top: 640, bottom: 684 };
    const scrolled = scrollToShow(box, row, 0);
    expect(row.bottom - scrolled).toBeLessThanOrEqual(box.bottom - MENU_SHADOW_ROOM);
    expect(row.top - scrolled).toBeGreaterThanOrEqual(box.top);
  });

  it("leaves the menu where it is when the chosen row is already in view, as Home is", () => {
    expect(scrollToShow(box, { top: 120, bottom: 164 }, 0)).toBe(0);
    expect(scrollToShow(box, { top: 300, bottom: 344 }, 40)).toBe(40);
  });

  it("scrolls back up to a row above the top edge, and never past the top", () => {
    expect(scrollToShow(box, { top: 60, bottom: 104 }, 100)).toBe(60);
    expect(scrollToShow(box, { top: 60, bottom: 104 }, 10)).toBe(0);
  });

  it("is done by the menu's frame for the open menu on each page it opens, scrolling only the menu's own list", () => {
    expect(frame).toMatch(/usePathname\(\)/);
    expect(frame).toMatch(/querySelector<HTMLElement>\('\[aria-current="page"\]'\)/);
    expect(frame).toMatch(/box!\.scrollTop = scrollToShow\(/);
    expect(frame).toMatch(/\[pathname, collapsed\]/);
    expect(frame).not.toMatch(/scrollIntoView/);
  });

  it("waits for rows that arrive after the page, as a parent's children do, and stops watching once the chosen row is shown", () => {
    expect(frame).toMatch(/new MutationObserver\(/);
    expect(frame).toMatch(/if \(show\(\)\) watch\.disconnect\(\)/);
    expect(frame).toMatch(/return \(\) => watch\.disconnect\(\)/);
  });
});
