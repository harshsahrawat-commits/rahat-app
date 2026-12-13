// The capture script (capture.mjs) needs Chrome and the local stack, so it
// runs by hand. What it concludes from a visit does not: these checks keep
// the address-to-screen matching and the reading of a visit honest, because
// a slip there would mark a screen as matching the map when it does not.

import { describe, expect, it } from "vitest";
import { userAgent } from "next/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REFUSAL_PATTERN, refusalWords } from "../../lib/school/refusal";
import { PHONE_PAGES, phonePageFor } from "../../lib/website-design";
import { PHONE_WINDOW, REFUSAL, SAMPLE_PEOPLE, openingOf, outcomeOf, screenOf, visitsFor } from "./capture.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const words: { people: { id: string }[]; screens: { route: string }[] } = JSON.parse(
  readFileSync(path.join(ROOT, "docs/product-map/screens.json"), "utf8"),
);
const routes = words.screens.map((s) => s.route);
const at = (p: string) => `http://localhost:3000${p}`;

describe("an address is matched to its screen", () => {
  it("prefers the screen with the most fixed words over the catch-all", () => {
    expect(screenOf("/dev-school", routes)).toBe("/[school]");
    expect(screenOf("/dev-school/admin", routes)).toBe("/[school]/admin");
    expect(screenOf("/dev-school/admin/classes", routes)).toBe("/[school]/admin/classes");
    expect(screenOf("/dev-school/admin/no-such-area", routes)).toBe("/[school]/admin/[area]");
    expect(screenOf("/dev-school/no/such/page", routes)).toBe("/[school]/[...rest]");
  });

  it("matches fixed pages, the home page and a trailing slash", () => {
    expect(screenOf("/", routes)).toBe("/");
    expect(screenOf("/sign-in", routes)).toBe("/sign-in");
    expect(screenOf("/parent/", routes)).toBe("/parent");
    expect(screenOf("/parent/children/abc", routes)).toBe("/parent/children/[studentId]");
  });
});

describe("a visit is read in screens.json's words", () => {
  it("names the first place a screen sends a person, not where they end up", () => {
    expect(outcomeOf([at("/sign-in"), at("/app"), at("/dev-school")], "", routes)).toBe("redirect:/app");
    expect(outcomeOf([at("/dev-school/students"), at("/sign-in?next=%2Fdev-school%2Ftasks")], "", routes)).toBe(
      "redirect:/sign-in",
    );
  });

  it("ignores a change that keeps the same page, such as an added query", () => {
    expect(outcomeOf([at("/dev-school/admin/subjects/x"), at("/dev-school/admin/subjects/x?session=y")], "", routes)).toBe(
      "opens",
    );
  });

  it("tells the not-found message, an error and an opened screen apart", () => {
    expect(outcomeOf([at("/dev-school/x")], "This page doesn’t exist.", routes)).toBe("not-found");
    expect(outcomeOf([at("/dev-school/x")], "This page doesn't exist.", routes)).toBe("not-found");
    expect(outcomeOf([at("/dev-school/students/x")], "Something went wrong loading your data.", routes)).toBe("error");
    expect(outcomeOf([at("/dev-school")], "Good morning", routes)).toBe("opens");
  });
});

describe("a phone screen is photographed the way a phone sees it (#346)", () => {
  // The middleware shows a phone screen only at the website's own address, to a phone
  // (lib/website-design.ts); opened at its own address it sends the visitor on.
  const phoneRoutes = routes.filter((r) => r === PHONE_PAGES || r.startsWith(`${PHONE_PAGES}/`));

  it("opens each phone screen at the address the middleware shows it at, in the phone window", () => {
    expect(phoneRoutes).toHaveLength(6);
    const device = userAgent({ headers: new Headers({ "user-agent": PHONE_WINDOW.userAgent }) }).device.type;
    for (const route of phoneRoutes) {
      const opening = openingOf(route, route);
      expect(opening.window, route).toBe("phone");
      expect(phonePageFor(opening.address, device), route).toBe(route);
    }
    expect(openingOf("/marketing/phone", "/marketing/phone").address).toBe("/");
    expect(openingOf("/marketing/phone/trust", "/marketing/phone/trust").address).toBe("/trust");
  });

  it("opens every other screen at its own address, in the 1440 desktop window", () => {
    for (const route of routes.filter((r) => !phoneRoutes.includes(r))) {
      expect(openingOf(route, `${route}?sample`), route).toEqual({ address: `${route}?sample`, window: "desktop" });
    }
  });

  it("uses a window Next.js reads as a phone, 360 by 800", () => {
    expect(PHONE_WINDOW.viewport).toEqual({ width: 360, height: 800 });
    expect(userAgent({ headers: new Headers({ "user-agent": PHONE_WINDOW.userAgent }) }).device.type).toBe("mobile");
  });
});

describe("there is a sample person for every kind of person on the map", () => {
  it("SAMPLE_PEOPLE names exactly the people screens.json knows", () => {
    expect(Object.keys(SAMPLE_PEOPLE).sort()).toEqual(words.people.map((p) => p.id).sort());
  });
});

describe("an honest refusal is read as one (#228)", () => {
  it("uses the app's own pattern, and finds every refusal the app can show", () => {
    expect(REFUSAL.source).toBe(REFUSAL_PATTERN.source);
    expect(REFUSAL.flags).toBe(REFUSAL_PATTERN.flags);
    const who = { as: "staff", name: "Priya", kind: "Principal" } as const;
    for (const reason of [
      { why: "staff_only" },
      { why: "other_school" },
      { why: "admin_only" },
      { why: "register_takers_only" },
      { why: "admitters_only" },
      { why: "admissions_only" },
      { why: "notice_senders_only" },
      { why: "warning_writers_only" },
      { why: "left_school", school: "Dev School", lastDay: "2 October 2026" },
    ] as const) {
      const words = refusalWords(reason, who);
      expect(outcomeOf([at("/dev-school/admin")], `${words.title} ${words.body}`, routes), reason.why).toBe("refused");
    }
    expect(outcomeOf([at("/dev-school/nope")], "This page doesn't exist.", routes)).toBe("not-found");
  });
});

// #1388: the run opened the literal address /handover/[staffId] and reported a difference that was not one,
// and it stopped on a Sunday, when the teacher's home page has no attendance link to take her Section from.
describe("every screen the photo run opens has a real address", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const ids = {
    classAddress: `/dev-school/admin/classes/${id(1)}`,
    subjectsAddress: `/dev-school/admin/subjects/${id(2)}`,
    staffId: id(3),
    sectionId: id(4),
    groupId: id(5),
    childId: id(6),
    studentId: id(6),
    otherStudentId: id(7),
    applicationId: id(8),
    payMonth: "2026-11",
    classPageAddress: `/dev-school/classes/${id(9)}`,
  };

  it("fills in every changing part of every screen's address, the leaving teacher's handover included", () => {
    const visits = visitsFor(routes, ids) as { route: string; address: string }[];
    const unfilled = visits.filter((v) => /\[/.test(v.address ?? "")).map((v) => `${v.route} -> ${v.address}`);
    expect(unfilled).toEqual([]);
    expect(visits.find((v) => v.route === "/[school]/handover/[staffId]")?.address).toBe(`/dev-school/handover/${id(3)}`);
  });

  it("takes the teacher's Section from its Class's page, which lists it every day, not from her home page's attendance link", () => {
    const script = readFileSync(path.join(ROOT, "scripts/product-map/capture.mjs"), "utf8");
    const sample = script.slice(script.indexOf("async function sampleIds"), script.indexOf("export function visitsFor"));
    expect(sample).not.toMatch(/sections\\\/\[0-9a-f-\]\{36\}\\\/attendance/);
    expect(sample).toMatch(/ids\.sectionId = section\.split\("\/"\)\.pop\(\)/);
    expect(sample).toMatch(/\/\\b4-A\\b\/\.test\(l\.text\)/);
  });
});
