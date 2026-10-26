// The side menu down the left of every staff page (the owner, 7 October 2026;
// docs/product-look.md, "The side menu"). Its rules are read from
// side-menu.ts; what the components do with them is a property of their
// source, scanned here because vitest in this repository has no DOM (see
// app/sign-up/page.test.ts).

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { currentPlace, ICON_MOVES, iconClass, MENU_COOKIE, MENU_COPY, menuCollapsed, menuCookie, rowClass, TIP } from "./side-menu";

const here = path.dirname(fileURLToPath(import.meta.url));

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
}

const menu = stripComments(readFileSync(path.join(here, "SideMenu.tsx"), "utf8"));
const row = stripComments(readFileSync(path.join(here, "MenuRow.tsx"), "utf8"));
const signOut = stripComments(readFileSync(path.join(here, "SignOutButton.tsx"), "utf8"));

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
    expect(currentPlace("/dev-school/admissions/entry-level/draws", "dev-school")).toBe("admissions");
    expect(currentPlace("/dev-school/admin", "dev-school")).toBe("setUp");
    expect(currentPlace("/dev-school/admin/classes/4a", "dev-school")).toBe("setUp");
    expect(currentPlace("/dev-school/me", "dev-school")).toBe("me");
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
    expect(menu).toMatch(/document\.cookie = menuCookie\(next\)/);
    expect(menu).toMatch(/useState\(startCollapsed\)/);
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
    expect(menu).toMatch(/e\.key !== "Escape"/);
    expect(menu).toMatch(/row\.setAttribute\("data-hush", ""\)/);
    expect(menu).toMatch(/row\.removeAttribute\("data-hush"\)/);
  });

  it("is shown on screen only: a screen reader hears the row's own word", () => {
    expect(row).toMatch(/collapsed \? "sr-only"/);
    expect(row).toMatch(/<span aria-hidden="true" className=\{TIP\}>/);
  });
});

describe("what the menu holds", () => {
  it("shows only the places a person can use", () => {
    expect(menu).toMatch(/\{runsAdmissions \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/admissions`\}/);
    expect(menu).toMatch(/\{isAdmin \? \(\s*<li>\s*<MenuLink href=\{`\/\$\{school\}\/admin`\}/);
  });

  it("offers the parent side to someone who is both, and never to the admin", () => {
    expect(menu).toMatch(/\{isParent && !isAdmin \? \(\s*<li>\s*<MenuLink href="\/parent"/);
  });

  it("marks the current page for a screen reader too", () => {
    expect(menu).toMatch(/aria-current=\{current \? "page" : undefined\}/);
  });

  it("ends with Sign out, whose panel opens beside the menu", () => {
    expect(menu).toMatch(/<SignOutButton inMenu=\{row\} \/>/);
    expect(signOut).toMatch(/inMenu \? "left-full bottom-0 ml-\[31px\]"/);
  });

  it("is named for a screen reader, and stays off a printed page", () => {
    expect(menu).toMatch(/aria-label=\{MENU_COPY\.label\}/);
    expect(menu).toMatch(/print:hidden/);
  });

  it("says what its collapse button will do", () => {
    expect(menu).toMatch(/aria-label=\{collapsed \? MENU_COPY\.expand : MENU_COPY\.collapse\}/);
  });

  it("carries no exclamation marks, no emoji and no curly apostrophes", () => {
    const strings = Object.values(MENU_COPY);
    expect(strings.filter((s) => s.includes("!"))).toEqual([]);
    expect(strings.filter((s) => /\p{Extended_Pictographic}/u.test(s))).toEqual([]);
    expect(strings.filter((s) => /[‘’“”]/.test(s))).toEqual([]);
  });
});
