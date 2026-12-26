import { describe, expect, it } from "vitest";
import type { MySchool } from "@/lib/supabase/access";
import { entryFor } from "./entry";

/**
 * The /app fork. This entry point is the only thing standing between a
 * signed-in user and a surface: staff go to their school, and anyone with no
 * school membership is a parent.
 *
 * The rule under test is a LOOP, not a preference. Middleware redirects a
 * signed-in user off /sign-in, so sending a school-less user there from here
 * bounces them straight back to /app — forever. The destination for "no school"
 * has to be a real surface.
 *
 * destinationFor (lib/redirects) is deliberately NOT mocked: these prove the
 * fork wires the real rule to the person's schools. The rule's own edge cases
 * are in lib/redirects.test.ts; the page itself is checked in page.test.ts.
 */

/** One of the person's schools, as mySchools() answers it. */
function school(slug: string, role = "principal", leftOn: string | null = null): MySchool {
  return { id: `id-${slug}`, slug, name: slug, role, leftOn, hasLeft: leftOn !== null };
}
const SUNRISE = school("sunrise");

/** Where the person is sent; fails the test if they are asked to choose. */
function destination(schools: MySchool[], next?: string): string {
  const entry = entryFor(next, schools);
  if (!("goTo" in entry)) throw new Error("the person was asked to choose");
  return entry.goTo;
}

describe("/app — the entry fork", () => {
  it("sends a staff member to their school", () => {
    expect(destination([SUNRISE])).toBe("/sunrise");
  });

  it("sends an admin to the school's set-up area", () => {
    const admin = [school("sunrise", "admin")];
    expect(destination(admin)).toBe("/sunrise/admin");
    expect(destination(admin, "/sunrise/students")).toBe("/sunrise/students");
    expect(destination(admin, "/login")).toBe("/sunrise/admin");
  });

  it("sends a user with no school membership to /parent, never back to /sign-in", () => {
    const dest = destination([]);
    expect(dest).toBe("/parent");
    // Named explicitly: /sign-in is the destination that loops, because
    // middleware sends a signed-in person straight back here.
    expect(dest).not.toBe("/sign-in");
  });
});

describe("/app — a remembered address", () => {
  it("honours an address beneath the person's own school, query intact", () => {
    expect(destination([SUNRISE], "/sunrise/classes/c1/attendance?day=2026-09-01")).toBe(
      "/sunrise/classes/c1/attendance?day=2026-09-01",
    );
  });

  it("sends /login, a typo, and another school's address home", () => {
    expect(destination([SUNRISE], "/login")).toBe("/sunrise");
    expect(destination([SUNRISE], "/sunrse")).toBe("/sunrise");
    expect(destination([SUNRISE], "/moonrise/classes/c1")).toBe("/sunrise");
  });

  it("delivers an invited parent to /parent", () => {
    expect(destination([], "/parent")).toBe("/parent");
  });

  it("sends a person with no school to /parent when a school address was remembered", () => {
    expect(destination([], "/sunrise/classes/c1")).toBe("/parent");
  });

  it("ignores an outside website", () => {
    expect(destination([SUNRISE], "https://evil.example.com")).toBe("/sunrise");
    expect(destination([SUNRISE], "//evil.example.com")).toBe("/sunrise");
  });

  it("cannot be pointed back at itself: /app?next=/app goes home", () => {
    expect(destination([SUNRISE], "/app?next=/app")).toBe("/sunrise");
  });
});

// #312: never "the first school", which was whichever row the database
// answered first.
describe("/app — a person on the staff of several schools", () => {
  it("asks which school, listing only those they still work at", () => {
    const entry = entryFor(undefined, [school("moonrise", "admin"), school("oldtown", "teacher", "2026-05-31"), SUNRISE]);
    expect("choose" in entry && entry.choose.map((s) => s.slug)).toEqual(["moonrise", "sunrise"]);
  });

  it("goes straight to the school a remembered address names, as that school's account kind", () => {
    const both = [school("moonrise", "admin"), SUNRISE];
    expect(destination(both, "/sunrise/students")).toBe("/sunrise/students");
    expect(destination(both, "/MOONRISE/admin/staff")).toBe("/moonrise/admin/staff");
    expect(destination(both, "/moonrise")).toBe("/moonrise");
  });

  it("asks rather than guess when the address names none of them", () => {
    const both = [school("moonrise", "admin"), SUNRISE];
    for (const next of [undefined, "/login", "/oldtown/students", "//evil.example.com"]) {
      expect("choose" in entryFor(next, both), String(next)).toBe(true);
    }
  });
});

// #307: the database shows a leaver nothing of the school, so the school's own
// address is where its page tells them their time there has ended.
describe("/app — a person whose last day has passed", () => {
  it("goes to the school they left, never its set-up area, when they work nowhere else", () => {
    expect(destination([school("oldtown", "admin", "2026-05-31")])).toBe("/oldtown");
  });

  it("goes to the school they still work at", () => {
    expect(destination([school("oldtown", "teacher", "2026-05-31"), SUNRISE])).toBe("/sunrise");
  });

  it("goes to the school they left last, when they left several", () => {
    expect(destination([school("eastgate", "teacher", "2026-08-31"), school("oldtown", "teacher", "2026-05-31")])).toBe(
      "/eastgate",
    );
  });
});

// Harsh, 22 December 2026: the driver and the marshal are two user types of
// their own, and Your bus is the only page of the school they have.
describe("/app — a driver or a marshal", () => {
  const RAMESH = school("sunrise", "driver");
  const KAVITA = school("sunrise", "marshal");

  it("goes to Your bus, whatever page of the school was remembered", () => {
    for (const next of [undefined, "/sunrise", "/sunrise/students", "/sunrise/your-bus", "/moonrise/classes/c1", "//evil.example.com"]) {
      expect(destination([RAMESH], next), String(next)).toBe("/sunrise/your-bus");
      expect(destination([KAVITA], next), String(next)).toBe("/sunrise/your-bus");
    }
  });

  it("goes to the parent side when that was the address remembered, because Ramesh (driver) may be a parent too", () => {
    expect(destination([RAMESH], "/parent")).toBe("/parent");
  });

  it("goes to the school's farewell once the last day has passed, not to Your bus", () => {
    expect(destination([school("sunrise", "driver", "2026-12-20")])).toBe("/sunrise");
  });

  it("chooses when the same person is a marshal at one school and a teacher at another, and lands on the right page of each", () => {
    const both = [school("moonrise", "teacher"), KAVITA];
    expect("choose" in entryFor(undefined, both)).toBe(true);
    expect(destination(both, "/sunrise/students")).toBe("/sunrise/your-bus");
    expect(destination(both, "/moonrise/students")).toBe("/moonrise/students");
  });
});

// Rahat's own people are on no school's staff (docs/adapting-plan.md, section
// 5.1): the page asks the database about them only when no school answers.
describe("/app — a member of the Rahat team", () => {
  it("goes to the team's area, never to /parent", () => {
    expect(entryFor(undefined, [], true)).toEqual({ goTo: "/team" });
  });

  it("goes to a remembered address only beneath the team's area", () => {
    expect(entryFor("/team/schools/x?tab=notes", [], true)).toEqual({ goTo: "/team/schools/x?tab=notes" });
    for (const next of ["/parent", "/sunrise/students", "/teamwork", "/login", "//evil.example.com", "/team/%2e%2e/sunrise"]) {
      expect(entryFor(next, [], true), next).toEqual({ goTo: "/team" });
    }
  });

  it("goes to the team's area rather than the farewell of a school they once worked at", () => {
    expect(entryFor(undefined, [school("oldtown", "teacher", "2026-05-31")], true)).toEqual({ goTo: "/team" });
  });

  it("someone still on a school's staff goes to their school: the page never asks about them", () => {
    expect(entryFor(undefined, [SUNRISE], true)).toEqual({ goTo: "/sunrise" });
    expect(entryFor("/team", [SUNRISE])).toEqual({ goTo: "/sunrise" });
  });

  it("nobody else is ever sent to the team's area", () => {
    expect(entryFor("/team", [])).toEqual({ goTo: "/parent" });
  });
});
