import { describe, expect, it } from "vitest";
import { SCREEN_TITLES, titleAbout, type QuickLinkReach } from "@/lib/habits/quick-links";
import { hrefFor } from "@/lib/habits/screens";
import { matchPage, PAGE_WORDS, pageWords } from "./pages";

const SECTIONS = [
  { id: "s-4a", label: "4-A" },
  { id: "s-4b", label: "4-B" },
  { id: "s-8b", label: "8-B" },
  { id: "s-9", label: "Class 9" },
  { id: "s-5ah", label: "5-अ" },
];

const NONE: QuickLinkReach = {
  isAdmin: false,
  runsAdmissions: false,
  isClassTeacher: false,
  seesClasses: false,
  usesMarks: false,
  writesRemarks: false,
  writesNotices: false,
};
const TEACHER: QuickLinkReach = { ...NONE, isClassTeacher: true, usesMarks: true, writesRemarks: true };
const PRINCIPAL: QuickLinkReach = { ...NONE, seesClasses: true, writesNotices: true, runsAdmissions: true };
const ADMIN: QuickLinkReach = { ...NONE, isAdmin: true, seesClasses: true, runsAdmissions: true };

const match = (question: string, reach: QuickLinkReach) => matchPage(question, { school: "dev-school", sections: SECTIONS, reach });

describe("going to a page with no model", () => {
  it("opens a Section's register, however the Section is written", () => {
    const register = { screen: "/sections/[sectionId]/attendance", href: "/dev-school/sections/s-8b/attendance", title: "8-B register" };
    expect(match("Open 8-B's register", TEACHER)).toEqual(register);
    expect(match("open 8B’s register", TEACHER)).toEqual(register);
    expect(match("take me to class 8 b register", TEACHER)).toEqual(register);
    expect(match("Show me the attendance register of 8-B please", TEACHER)).toEqual(register);
    expect(match("open 5-अ register", TEACHER)).toMatchObject({ href: "/dev-school/sections/s-5ah/attendance", title: "5-अ register" });
  });

  it("opens the person's own pages by their names", () => {
    expect(match("take me to the notices page", PRINCIPAL)).toEqual({ screen: "/notices", href: "/dev-school/notices", title: "Notices" });
    expect(match("Show me School set-up", ADMIN)).toEqual({ screen: "/admin", href: "/dev-school/admin", title: "School set-up" });
    expect(match("school setup", ADMIN)).toMatchObject({ screen: "/admin" });
    expect(match("Home", NONE)).toEqual({ screen: "/", href: "/dev-school", title: "Home" });
    expect(match("open my class", TEACHER)).toEqual({ screen: "/your-class", href: "/dev-school/your-class", title: "Your Class" });
    expect(match("the calendar", NONE)).toMatchObject({ screen: "/calendar", title: "School calendar" });
    expect(match("open marks", TEACHER)).toMatchObject({ screen: "/marks", title: "Marks" });
  });

  it("opens a Section's own pages for whoever reaches them", () => {
    expect(match("open 8-B", PRINCIPAL)).toEqual({ screen: "/classes/sections/[sectionId]", href: "/dev-school/classes/sections/s-8b", title: "8-B" });
    expect(match("open class 9", PRINCIPAL)).toMatchObject({ href: "/dev-school/classes/sections/s-9", title: "Class 9" });
    expect(match("4-A children", PRINCIPAL)).toMatchObject({ title: "Children of 4-A" });
    // The principal reaches a Section's results through Classes.
    expect(match("8-B marks", PRINCIPAL)).toMatchObject({ screen: "/marks/sections/[sectionId]", title: "Results, 8-B" });
  });

  it("leaves a page the person's menu does not lead to for the model to answer", () => {
    expect(match("take me to the notices page", TEACHER)).toBeNull();
    expect(match("Show me School set-up", PRINCIPAL)).toBeNull();
    expect(match("open 8-B", TEACHER)).toBeNull();
    expect(match("open my class", NONE)).toBeNull();
    expect(match("admissions", TEACHER)).toBeNull();
  });

  it("leaves anything that asks for more than one page to the model", () => {
    expect(match("open 4-A and 4-B register", TEACHER)).toBeNull();
    expect(match("open the register and mark Aarav absent", TEACHER)).toBeNull();
    expect(match("who is absent in 4-A today", TEACHER)).toBeNull();
    expect(match("open 7-C register", TEACHER)).toBeNull();
    expect(match("open", TEACHER)).toBeNull();
    expect(match("register", TEACHER)).toBeNull();
    expect(match("please can you open the 4-A attendance register page now", TEACHER)).toBeNull();
    expect(match("", TEACHER)).toBeNull();
  });

  it("reads a question as words, keeping a Section's label whole", () => {
    expect(pageWords("Open 8-B's register!")).toEqual(["open", "8-b", "register"]);
    expect(pageWords("the teachers' list, please")).toEqual(["the", "teachers", "list", "please"]);
    expect(pageWords("  -- 5-अ -- ")).toEqual(["5-अ"]);
  });

  it("names every page once in each kind, by its Quick links title and address", () => {
    for (const aboutSection of [false, true]) {
      const words = PAGE_WORDS.filter((p) => Boolean(p.aboutSection) === aboutSection).flatMap((p) => p.words);
      expect(new Set(words).size).toBe(words.length);
    }
    for (const p of PAGE_WORDS) {
      const title = p.aboutSection ? titleAbout(p.screen, "4-A") : p.screen === "/" ? "Home" : SCREEN_TITLES[p.screen];
      expect(title, p.screen).toBeTruthy();
      expect(hrefFor("dev-school", p.screen, p.aboutSection ? "s-4a" : null), p.screen).not.toBeNull();
    }
  });
});
