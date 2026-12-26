import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hrefFor, isScreen, visitFor } from "./screens";

const CHILD = "1f0c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b";
const SECTION = "aaaaaaaa-0000-4000-8000-000000000001";

describe("visitFor: the screen a staff page stands for", () => {
  it("keeps the home page as /", () => {
    expect(visitFor("/sunrise", { school: "sunrise" })).toEqual({ screen: "/", subjectKind: null, subjectId: null });
    expect(visitFor("/sunrise/", { school: "sunrise" })).toEqual({ screen: "/", subjectKind: null, subjectId: null });
  });

  it("keeps a screen with no id as its address below the school", () => {
    expect(visitFor("/sunrise/admissions/entry-level/claims", { school: "sunrise" })).toEqual({
      screen: "/admissions/entry-level/claims",
      subjectKind: null,
      subjectId: null,
    });
  });

  it("keeps the pattern, never the id, and the id as what the screen was about", () => {
    const visit = visitFor(`/sunrise/students/${CHILD}`, { school: "sunrise", studentId: CHILD });
    expect(visit).toEqual({ screen: "/students/[studentId]", subjectKind: "child", subjectId: CHILD });
    expect(visit!.screen).not.toContain(CHILD);
  });

  it("names each kind of record by the route's own param", () => {
    const cases: Array<[string, string, string]> = [
      [`/s/sections/${SECTION}/attendance`, "sectionId", "section"],
      [`/s/admissions/${SECTION}/accept`, "applicationId", "application"],
      [`/s/admin/staff/${SECTION}`, "staffId", "staff"],
      [`/s/admin/subjects/${SECTION}`, "classId", "class"],
      [`/s/marks/groups/${SECTION}`, "groupId", "group"],
      [`/s/marks/tests/${SECTION}`, "testId", "test"],
      [`/s/notices/${SECTION}`, "noticeId", "notice"],
      [`/s/remarks/children/${SECTION}`, "studentId", "child"],
    ];
    for (const [pathname, param, kind] of cases) {
      const visit = visitFor(pathname, { school: "s", [param]: SECTION });
      expect(visit?.subjectKind, pathname).toBe(kind);
      expect(visit?.subjectId).toBe(SECTION);
      expect(visit?.screen).toContain(`[${param}]`);
    }
  });

  it("keeps the page of a house, a club or a team as its pattern, about nothing: it is no teaching group, and the database would refuse the visit", () => {
    expect(visitFor(`/sunrise/clubs/${SECTION}`, { school: "sunrise", studentGroupId: SECTION })).toEqual({
      screen: "/clubs/[studentGroupId]",
      subjectKind: null,
      subjectId: null,
    });
  });

  it("keeps a param that is not an id as its pattern, about nothing", () => {
    expect(visitFor("/sunrise/admin/houses", { school: "sunrise", area: "houses" })).toEqual({
      screen: "/admin/[area]",
      subjectKind: null,
      subjectId: null,
    });
  });

  it("records nothing for the page-not-found route under a school", () => {
    expect(visitFor("/sunrise/clases", { school: "sunrise", rest: ["clases"] })).toBeNull();
  });

  it("records nothing for an address that is not under the school in the params", () => {
    expect(visitFor("/parent", { school: "sunrise" })).toBeNull();
    expect(visitFor("/sunrise/students", {})).toBeNull();
    expect(visitFor("", { school: "sunrise" })).toBeNull();
  });

  it("records nothing that the database would refuse", () => {
    // An unexpected id in a static place would leave an id in the pattern.
    expect(visitFor(`/sunrise/students/${CHILD}`, { school: "sunrise" })).toBeNull();
    // Capitals and odd characters are not a route of Rahat's.
    expect(visitFor("/sunrise/Students", { school: "sunrise" })).toBeNull();
    expect(visitFor("/sunrise/students%20x", { school: "sunrise" })).toBeNull();
  });

  it("matches the school however the address encodes it", () => {
    expect(visitFor("/st%20mary/students", { school: "st mary" })?.screen).toBe("/students");
  });
});

describe("isScreen: the database's own check", () => {
  it("accepts every staff screen Rahat has, as its route file", () => {
    // Every page under app/[school]/ but the not-found catch-all, as the
    // recorder would send it: the route's path with its [params].
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../app/[school]");
    const screens: string[] = [];
    const walk = (dir: string, prefix: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full, `${prefix}/${name}`);
        else if (name === "page.tsx") screens.push(prefix || "/");
      }
    };
    walk(root, "");
    const real = screens.filter((s) => !s.includes("[..."));
    expect(real.length).toBeGreaterThan(40);
    for (const screen of real) expect(isScreen(screen), screen).toBe(true);
  });

  it("refuses an address, an id, or anything long", () => {
    expect(isScreen(`/students/${CHILD}`)).toBe(false);
    expect(isScreen("students")).toBe(false);
    expect(isScreen("/students/")).toBe(false);
    expect(isScreen("/" + "a".repeat(160))).toBe(false);
    expect(isScreen(null)).toBe(false);
  });
});

describe("hrefFor: a screen back into a link", () => {
  it("fills the one id back in, under the school", () => {
    expect(hrefFor("sunrise", "/students/[studentId]", CHILD)).toBe(`/sunrise/students/${CHILD}`);
    expect(hrefFor("sunrise", "/your-class", null)).toBe("/sunrise/your-class");
    expect(hrefFor("sunrise", "/", null)).toBe("/sunrise");
  });

  it("refuses a screen that needs an id it was not given, or the other way round", () => {
    expect(hrefFor("sunrise", "/students/[studentId]", null)).toBeNull();
    expect(hrefFor("sunrise", "/students", CHILD)).toBeNull();
    expect(hrefFor("sunrise", `/students/${CHILD}`, null)).toBeNull();
  });
});
