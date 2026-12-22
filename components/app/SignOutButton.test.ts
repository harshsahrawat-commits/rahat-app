// The sign-out choice (issue #61). Its words are read from sign-out-copy.ts;
// what the component does with them is a property of its source, scanned here
// because vitest in this repository has no DOM (see app/sign-up/page.test.ts).

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SIGN_OUT_COPY } from "./sign-out-copy";

const here = path.dirname(fileURLToPath(import.meta.url));

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
}

const code = stripComments(readFileSync(path.join(here, "SignOutButton.tsx"), "utf8"));

describe("the sign-out choice's words", () => {
  const strings: string[] = Object.values(SIGN_OUT_COPY);

  // Harsh's rule of 8 December 2026: a button is one or two words.
  it("offers the two answers the owner chose, in the short words of the 8 December 2026 rule", () => {
    expect(SIGN_OUT_COPY.here).toBe("This device");
    expect(SIGN_OUT_COPY.others).toBe("Other devices");
  });

  it("lets a screen reader hear Sign out with each answer, and the words on the button inside it", () => {
    expect(SIGN_OUT_COPY.hereAria).toMatch(/^Sign out /);
    expect(SIGN_OUT_COPY.othersAria).toMatch(/^Sign out /);
    expect(SIGN_OUT_COPY.hereAria.toLowerCase()).toContain(SIGN_OUT_COPY.here.toLowerCase());
    expect(SIGN_OUT_COPY.othersAria.toLowerCase()).toContain(SIGN_OUT_COPY.others.toLowerCase());
    expect(code).toMatch(/<button type="submit" aria-label=\{COPY\.hereAria\}/);
    expect(code).toMatch(/aria-label=\{pending \? undefined : COPY\.othersAria\}/);
  });

  it("says plainly that the person stays signed in here", () => {
    expect(SIGN_OUT_COPY.othersHint).toMatch(/stay signed in here/);
    expect(SIGN_OUT_COPY.othersDone).toMatch(/still signed in here/);
  });

  it("carries no exclamation marks, no emoji and no curly apostrophes", () => {
    expect(strings.filter((s) => s.includes("!"))).toEqual([]);
    expect(strings.filter((s) => /\p{Extended_Pictographic}/u.test(s))).toEqual([]);
    expect(strings.filter((s) => /[‘’“”]/.test(s))).toEqual([]);
  });
});

describe("the sign-out choice", () => {
  it("signs out this device through the existing form action", () => {
    expect(code).toMatch(/<form action=\{signOut\}>/);
  });

  it("signs out the other devices through their own server action", () => {
    expect(code).toMatch(/await signOutOtherDevices\(\)/);
  });

  it("reports a dropped connection as a failure, never as done", () => {
    expect(code).toMatch(/catch \{\s*setResult\("failed"\);/);
    expect(code).toMatch(/outcome\?\.ok \? "done" : "failed"/);
  });

  it("is a disclosure that says whether it is open", () => {
    expect(code).toMatch(/aria-expanded=\{open\}/);
    expect(code).toMatch(/aria-controls=\{panelId\}/);
    expect(code).toMatch(/hidden=\{!open\}/);
  });

  it("closes on Escape and hands the focus back to its button", () => {
    expect(code).toMatch(/e\.key !== "Escape"/);
    expect(code).toMatch(/triggerRef\.current\?\.focus\(\)/);
  });

  it("keeps the keyboard's place while busy: aria-disabled, never disabled", () => {
    expect(code).toMatch(/aria-disabled=\{pending \|\| undefined\}/);
    expect(code).not.toMatch(/(?<![-\w])disabled=\{/);
  });

  it("announces the answer in a region that is always in the page", () => {
    expect(code).toMatch(/<div role="status">/);
  });
});
