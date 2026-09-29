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
  );
  return out;
}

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
        expect(s, s).not.toMatch(/(?<!co-)\bclass(es)?\b/);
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

  it("keeps School set-up and managing staff with the Admin, in words", () => {
    expect(copy.kinds.neverProposed).toMatch(/Admin/);
    expect(copy.errors.adminOnly).toMatch(/Admin/);
    expect(copy.kinds.adminFixed).toMatch(/cannot be changed/);
  });
});
