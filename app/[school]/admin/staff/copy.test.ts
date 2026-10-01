import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CLASS_WORDS, SECTION_WORDS } from "@/lib/settings/registry";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { staffCopy } from "./copy";

/**
 * The Staff page's words, under every choice of the school's words for Class
 * and Section: Rahat's calm voice, the school's terms with their capitals,
 * "kind of account" and never "role", and limits that match the fields'.
 */

/** Every string the page can show, with sample values for the ones built from data. */
function allCopy(copy: ReturnType<typeof staffCopy>): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(copy);
  const l = copy.list;
  const d = copy.designations;
  const k = copy.kinds;
  out.push(
    l.added("Asha Verma", "created", true),
    l.added("Asha Verma", "created", false),
    l.added("Asha Verma", "existing", true),
    l.added("Asha Verma", "existing", false),
    l.added("Asha Verma", "none", false),
    l.left("1 April 2026"),
    l.joined("1 April 2026"),
    l.saved("Asha Verma"),
    l.editAria("Asha Verma"),
    l.editHeading("Asha Verma"),
    l.removeAria("Asha Verma"),
    l.removeQuestion("Asha Verma"),
    l.removed("Asha Verma"),
    l.signOutAria("Asha Verma"),
    l.signOutQuestion("Asha Verma"),
    l.signedOut("Asha Verma", 0),
    l.signedOut("Asha Verma", 1),
    l.signedOut("Asha Verma", 3),
    d.added("TGT"),
    d.renamed("TGT"),
    d.renameAria("TGT"),
    d.renameHeading("TGT"),
    d.removeAria("TGT"),
    d.removeQuestion("TGT"),
    d.removed("TGT"),
    d.archiveAria("TGT"),
    d.archived("TGT"),
    d.restoreAria("TGT"),
    d.restored("TGT"),
    k.holders(0),
    k.holders(1),
    k.holders(4),
    k.version(2),
    k.saved("Bus conductor"),
    k.editAria("Bus conductor"),
    k.editHeading("Bus conductor"),
    k.retireAria("Bus conductor"),
    k.retireQuestion("Bus conductor"),
    k.retiredDone("Bus conductor"),
    k.restoreAria("Bus conductor"),
    k.restored("Bus conductor"),
    k.suggested(0),
    k.suggested(1),
    k.suggested(4),
    k.reasonFor("transport.manage"),
    k.approved("Bus conductor"),
    k.ticksNotice(ORIGINALS),
    k.ticksNotice(["Admin"]),
    k.ticksNotice([]),
  );
  const ct = copy.classTeachers;
  const r = copy.responsibilities;
  out.push(
    ct.noSections("2026-27"),
    ct.listLabel("2026-27"),
    ct.since("1 April 2026"),
    ct.between("1 April 2026", "30 September 2026"),
    ct.assignAria("8-B"),
    ct.assignHeading("8-B"),
    ct.assigned("Asha Verma", ct.kinds.class_teacher!, "8-B"),
    ct.endAria("Asha Verma", "8-B"),
    ct.ended("Asha Verma", "30 September 2026"),
    ct.earlier(2),
    r.kinds.added("Head of department"),
    r.kinds.removeAria("Head of department"),
    r.kinds.removeQuestion("Head of department"),
    r.kinds.removed("Head of department"),
    r.list.assigned("Asha Verma", "Head of department"),
    r.list.where(["Head of department", "Mathematics", "from 1 April 2026"]),
    r.list.since("1 April 2026"),
    r.list.between("1 April 2026", "30 September 2026"),
    r.list.endAria("Asha Verma", "Head of department"),
    r.list.ended("Asha Verma", "30 September 2026"),
    r.list.earlier(2),
  );
  return out;
}

/** The five original kinds as a school sees them, Rahat's names. */
const ORIGINALS = ["Admin", "Principal", "Teacher", "Counsellor", "Office"];

const EVERY_TERMS = CLASS_WORDS.flatMap((termForClass) =>
  SECTION_WORDS.map((termForSection) => termsFor({ termForClass, termForSection })),
);

describe("the Staff page's words", () => {
  for (const terms of EVERY_TERMS) {
    const strings = allCopy(staffCopy(terms));
    const label = `${terms.Class} and ${terms.Section}`;

    it(`keeps Rahat's calm voice (${label})`, () => {
      for (const s of strings) {
        expect(s, s).not.toMatch(/!/);
        expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(s, s).not.toMatch(/&rsquo;|&apos;|’/);
        expect(s, s).not.toMatch(/\berror:/i);
        expect(s, s).not.toMatch(/—/);
      }
    });

    it(`says "kind of account", never "role" (${label})`, () => {
      for (const s of strings) expect(s, s).not.toMatch(/\broles?\b/i);
    });

    it(`never shows an internal name or the hidden split (${label})`, () => {
      for (const s of strings) {
        const withoutTerm = terms.Section === "Division" ? s.replace(/\bDivisions?\b/g, "") : s;
        expect(withoutTerm, s).not.toMatch(/\b(division|primary|secondary)\b/i);
        expect(s, s).not.toMatch(/staff_kinds|staff_designations|kind_id|designation_id|built_in_key|no_sign_in|joined_on|left_on|user_id/);
      }
    });

    it(`writes the school's words for Class and Section with capitals (${label})`, () => {
      for (const s of strings) {
        expect(s, s).not.toMatch(/\bsections?\b/);
        expect(s, s).not.toMatch(/(?<![Cc]o-)\bclass(es)?\b/);
      }
    });

    it(`uses the school's own word for a Section, and keeps Class teacher (${label})`, () => {
      const copy = staffCopy(terms);
      expect(copy.intro).toContain(`Class teacher of each ${terms.Section}`);
    });
  }
});

describe("what the page pins", () => {
  const copy = staffCopy(DEFAULT_TERMS);

  it("is titled Staff", () => {
    expect(copy.title).toBe("Staff");
  });

  it("says what happened to the sign-in whenever someone is added", () => {
    expect(copy.list.added("Asha Verma", "created", true)).toBe(
      "Added Asha Verma. Their sign-in is ready, and we have emailed them how to sign in.",
    );
    expect(copy.list.added("Asha Verma", "created", false)).toBe(
      "Added Asha Verma. Their sign-in is ready; tell them to sign in with their email address.",
    );
    expect(copy.list.added("Asha Verma", "existing", true)).toMatch(/already had a Rahat sign-in/);
    expect(copy.list.added("Asha Verma", "none", false)).toBe("Added Asha Verma. This kind of account has no sign-in.");
    for (const signIn of ["created", "existing", "none"] as const) {
      for (const emailed of [true, false]) {
        expect(copy.list.added("Asha Verma", signIn, emailed)).toMatch(/sign-in/);
      }
    }
  });

  it("counts devices and people in the singular and the plural", () => {
    expect(copy.list.signedOut("Asha Verma", 0)).toBe("Asha Verma was not signed in anywhere.");
    expect(copy.list.signedOut("Asha Verma", 1)).toBe("Signed Asha Verma out of one device.");
    expect(copy.list.signedOut("Asha Verma", 3)).toBe("Signed Asha Verma out of 3 devices.");
    expect(copy.kinds.holders(0)).toBe("Nobody on it");
    expect(copy.kinds.holders(1)).toBe("1 person on it");
    expect(copy.kinds.holders(4)).toBe("4 people on it");
  });

  it("states the same limits the fields enforce", () => {
    expect(copy.errors.nameTooLong).toContain(String(FIELD_LIMITS.fullName));
    expect(copy.errors.designationTooLong).toContain(String(FIELD_LIMITS.designationName));
    expect(copy.errors.kindNameTooLong).toContain(String(FIELD_LIMITS.kindName));
    expect(copy.errors.descriptionTooLong).toContain(String(FIELD_LIMITS.kindDescription));
  });

  it("keeps Class teacher and co-class teacher as Rahat's own words, and says a Class teacher is of one Section", () => {
    expect(copy.classTeachers.kinds).toEqual({ class_teacher: "Class teacher", co_class_teacher: "Co-class teacher" });
    expect(copy.errors.sectionRequired).toBe("Choose the Section.");
    expect(copy.errors.responsibilityLabelTooLong).toContain(String(FIELD_LIMITS.responsibilityLabel));
  });

  it("says the ticks are not in force yet, once under the intro (#186)", () => {
    expect(copy.kinds.ticksNotice(ORIGINALS)).toBe(
      "The ticks are not in force yet. For now Rahat decides what a person can do from their kind alone: Admin, Principal, Teacher, Counsellor and Office keep the access Rahat has always given them, and every other kind, including the ones you add, gets the same limited access, whatever is ticked. Ticking or unticking takes effect when the pages your staff use are rebuilt.",
    );
    expect(copy.kinds.ticksNotice(["Admin"])).toMatch(/^The ticks are not in force yet\. .*Admin keeps the access Rahat has always given it,/);
    expect(copy.kinds.ticksNotice([])).toMatch(/^The ticks are not in force yet\./);
    // No date is promised.
    for (const names of [ORIGINALS, []]) expect(copy.kinds.ticksNotice(names)).not.toMatch(/\b(20\d\d|January|February|March|April|May|June|July|August|September|October|November|December|week|month)\b/);
  });

  it("promises no check that does not happen: no tick is 'checked by Rahat's screens' (#186)", () => {
    const every = allCopy(copy);
    for (const s of every) expect(s, s).not.toMatch(/Checked by Rahat's screens|Checked by both|^Can do$/);
    expect(copy.kinds).not.toHaveProperty("enforcedApp");
    expect(copy.kinds.enforcedDatabase).toMatch(/^Not in force yet: .*by kind, whatever is ticked$/);
    expect(copy.kinds.enforcedBoth).toMatch(/^Only the Admin/);
    expect(copy.kinds.enforcedNothing).toBe("Not built yet: grants nothing today");
    expect(copy.kinds.intro).not.toMatch(/what they can do|can do in Rahat/);
  });

  it("gives one reason for keeping a default kind's ticks, on the screen and from the action (#186)", () => {
    expect(copy.kinds.codesPaused).toBe(copy.errors.builtInCodesPaused);
    expect(copy.kinds.codesPaused).toMatch(/Rahat's default kinds/);
    expect(copy.kinds.noneTicked).not.toBe(copy.kinds.nothing);
  });

  it("keeps School set-up and managing staff with the Admin, in words", () => {
    expect(copy.kinds.neverProposed).toMatch(/Admin/);
    expect(copy.errors.adminOnly).toMatch(/Admin/);
    expect(copy.kinds.adminFixed).toMatch(/cannot be changed/);
  });
});

describe("the Kinds screen (#186)", () => {
  // SOURCE SCAN, as app/[school]/surviving-screens.test.ts explains: vitest
  // here has no DOM.
  const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "KindsManager.tsx"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

  it("shows the notice under the intro, named with the school's own names for the original kinds", () => {
    expect(source).toMatch(/\{copy\.kinds\.intro\}<\/p>\s*<p[^>]*>\s*\{copy\.kinds\.ticksNotice\(originals\)\}/);
    expect(source).toMatch(/ORIGINAL_KIND_KEYS\.includes\(k\.builtInKey\)\)\.map\(\(k\) => k\.name\)/);
  });

  it("gives Rahat's default kinds no tick boxes when changed, and sends their ticks back as they are", () => {
    expect(source).toMatch(/const ticksPaused = kind\.builtInKey !== null;/);
    expect(source).toMatch(/ticksPaused \? \[\.\.\.kind\.codes\] : \[\.\.\.codes\]/);
    expect(source).toMatch(/\) : ticksPaused \? \(\s*<div>\s*<TickedList copy=\{copy\} kind=\{kind\} \/>\s*<p[^>]*>\{copy\.kinds\.codesPaused\}<\/p>/);
  });

  it("no longer has a label for a check in Rahat's screens", () => {
    expect(source).not.toMatch(/enforcedApp|case "app"/);
  });
});
