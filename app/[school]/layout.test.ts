// SOURCE SCAN, as app/sign-up/page.test.ts explains: vitest runs in node with no
// JSX renderer, so a layout's output cannot be asserted here. What this guards
// is a property of the SOURCE, and the source is where the regression would
// come back: someone "tidies" the wrong-school branch into notFound().

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

const layout = stripComments(readFileSync(path.join(HERE, "layout.tsx"), "utf8"));
const boundary = stripComments(readFileSync(path.join(HERE, "not-found.tsx"), "utf8"));

describe("app/[school]/layout — a wrong school in the address", () => {
  it("never raises notFound() from the layout", () => {
    // A notFound() thrown from a layout with no Suspense above it makes Next
    // answer with a bare, stylesheet-less error shell (vercel/next.js #62228).
    expect(layout).not.toMatch(/\bnotFound\b/);
    expect(layout).not.toMatch(/requireSchoolId/);
  });

  it("checks membership of the slug and shows the not-found view in its place", () => {
    expect(layout).toMatch(/schoolBySlug\(school\)/);
    expect(layout).toMatch(/<NotFoundView\b/);
  });

  it("decides before it asks for a role or draws the side menu", () => {
    // The side menu links to /<slug>/students; it must never be built from a
    // slug that is not this person's.
    const check = layout.indexOf("if (!found)");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(layout.indexOf("staffRoleIn("));
    expect(check).toBeLessThan(layout.indexOf("<SideMenu"));
  });

  it("draws the menu as this computer left it, from the cookie, before the page arrives", () => {
    expect(layout).toMatch(/menuCollapsed\(\(await cookies\(\)\)\.get\(MENU_COOKIE\)\?\.value\)/);
    expect(layout).toMatch(/startCollapsed=\{startCollapsed\}/);
  });

  it("tells the side menu who may open Notices by what they can read, not only by whether they may write one (#1682)", () => {
    // Someone whose job of writing notices has ended still opens the ones they
    // sent; menu-reach.test.ts holds who that is.
    expect(layout).toMatch(/const \{[^}]*[,{]\s*opensNotices\s*,[^}]*\} = reach;/);
    expect(layout).toMatch(/opensNotices=\{opensNotices\}/);
  });

  it("gives the way to the parent side to a teacher whose own family pages are closed by a Don't agree: whether they are a parent comes from isParent(), never from the open children alone", () => {
    expect(layout).toMatch(/isAdmin \? Promise\.resolve\(false\) : isParent\(supabase\)/);
    expect(layout).toMatch(/isParent=\{alsoParent\}/);
    expect(layout).not.toMatch(/parent_children_display/);
  });

  it("puts the page beside the menu, with room to shrink, so a wide table cannot push the menu away", () => {
    expect(layout).toMatch(/<main id="main" className="min-w-0 flex-1">/);
  });

  it("tells a person whose last day has passed so, by the school's name, before asking whether the address is a school (#307)", () => {
    // The database shows a leaver nothing of the school, so schoolBySlug()
    // finds nothing; their own row, through my_schools(), still names it.
    const branch = layout.indexOf("if (!found)");
    const left = layout.indexOf("await schoolLeft(school)", branch);
    expect(left).toBeGreaterThan(branch);
    expect(left).toBeLessThan(layout.indexOf("schoolExists(school)", branch));
    expect(layout).toMatch(/s\.slug === slug && s\.hasLeft/);
    expect(layout).toMatch(/why: "left_school", school: left\.name/);
  });

  it("shows Mr Khan, in the days after his last day, Your time at the school only: before the refusal, with no side menu and no Rahat bar (the leaving plan, check 8)", () => {
    const branch = layout.indexOf("if (!found)");
    const days = layout.indexOf("await leaverForPage(school)", branch);
    const refusal = layout.indexOf('why: "left_school"', branch);
    expect(days).toBeGreaterThan(branch);
    expect(days).toBeLessThan(refusal);
    const block = layout.slice(days, refusal);
    expect(block).toMatch(/<YourTimeOnly school=\{school\}>\{children\}<\/YourTimeOnly>/);
    expect(block).not.toMatch(/<SideMenu|<AskRahat|<VisitRecorder|<DueRunner/);
  });

  it("shows Ramesh (driver) and Kavita (marshal) their own bus only: before the farewell and the refusal, with no side menu and no Rahat bar", () => {
    // The database shows them nothing else of the school, so schoolBySlug()
    // finds nothing for them; their own row, through my_bus_schools(), does.
    const branch = layout.indexOf("if (!found)");
    const bus = layout.indexOf("if (await schoolOfMyBus(school))", branch);
    const left = layout.indexOf("await schoolLeft(school)", branch);
    expect(bus).toBeGreaterThan(branch);
    expect(bus).toBeLessThan(left);
    expect(layout).toMatch(/s\.slug === slug && !s\.hasLeft/);
    const block = layout.slice(bus, left);
    expect(block).toMatch(/<YourBusOnly school=\{school\}>\{children\}<\/YourBusOnly>/);
    expect(block).not.toMatch(/<SideMenu|<AskRahat|<VisitRecorder|<DueRunner|<ReminderBar/);
  });

  it("gives the way to the parent side to Ramesh (driver) when his own daughter's family pages are closed by his Don't agree, for his answer is changed there", () => {
    const bus = layout.indexOf("if (await schoolOfMyBus(school))");
    expect(layout.slice(bus, layout.indexOf("await schoolLeft(school)", bus))).toMatch(/<OnePageHeader parentSide=\{await isParent\(supabase\)\} \/>/);
  });

  it("tells a driver or a marshal whose last day has passed so too, by the school's name", () => {
    expect(layout).toMatch(/\[\.\.\.\(await mySchools\(\)\), \.\.\.\(await myBusSchools\(\)\)\]\.find\(\(s\) => s\.slug === slug && s\.hasLeft\)/);
  });

  it("asks for the admin role in the school from the address, not any school", () => {
    expect(layout).toMatch(/staffRoleIn\(found\.id\)/);
  });

  it("signs nobody out for having no email — an account made from a phone number has none", () => {
    // `!user.email` here sent such an account to /sign-in, and the middleware
    // sends a signed-in person straight back: a redirect loop.
    expect(layout).toMatch(/if \(!user\) \{\s*redirect\("\/sign-in"\)/);
    expect(layout).not.toMatch(/!user\.email/);
  });

  it("keeps the product out of search engines, found or not", () => {
    expect(layout).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*false/);
  });
});

describe("app/[school]/not-found — a missing page inside the school", () => {
  it("shows the shared view and nothing else, so the side menu beside it stays", () => {
    expect(boundary).toMatch(/<NotFoundView\b/);
    expect(boundary).not.toMatch(/layout\/Header|layout\/Footer|NotFoundHeader|<main\b/);
  });
});

describe("app/[school]/layout — habits' recorder", () => {
  it("draws the recorder only after the check that the person is staff of this school", () => {
    // The recorder reports visits to /api/habits/visit; drawn before the
    // membership check it would at least try to record a refused page.
    const check = layout.indexOf("if (!found)");
    const recorder = layout.indexOf("<VisitRecorder");
    expect(recorder).toBeGreaterThan(check);
    expect(layout).toMatch(/<VisitRecorder schoolId=\{found\.id\} \/>/);
  });
});

describe("app/[school]/layout — the Ask Rahat box", () => {
  it("draws the box across the top of the page, above it in the main column, only after the check that the person is staff here, with its microphone only where the server can hear", () => {
    const check = layout.indexOf("if (!found)");
    const box = layout.indexOf("<AskRahat");
    expect(box).toBeGreaterThan(check);
    expect(layout).toMatch(/<main id="main" className="min-w-0 flex-1">\s*(\{\}\s*)?(<div className="sticky top-0 z-20 print:hidden">[\s\S]*?<\/div>\s*)?(\{\}\s*)?<AskRahat\s+ask=\{\{ endpoint: "\/api\/rahat", body: \{ school \} \}\}\s+chats=\{`\/\$\{school\}\/chats`\}\s+voice=\{speechIsOn\(\) \? \{ schoolId: found\.id, side: "staff" \} : null\}\s*\/>\s*\{children\}/);
  });

  it("draws the person's due reminders above the box, only after the check that the person is staff here", () => {
    const check = layout.indexOf("if (!found)");
    const bar = layout.indexOf("<ReminderBar");
    expect(bar).toBeGreaterThan(check);
    expect(bar).toBeGreaterThan(layout.indexOf('<main id="main"'));
    expect(bar).toBeLessThan(layout.indexOf("<AskRahat"));
  });

  it("draws a meeting starting soon above the reminders, in the same place kept at the top", () => {
    const meeting = layout.indexOf("<MeetingSoonBar");
    expect(meeting).toBeGreaterThan(layout.indexOf("if (!found)"));
    expect(meeting).toBeGreaterThan(layout.indexOf('<div className="sticky top-0 z-20 print:hidden">'));
    expect(meeting).toBeLessThan(layout.indexOf("<ReminderBar"));
  });
});
