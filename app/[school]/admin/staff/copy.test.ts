import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CLASS_WORDS, SECTION_WORDS } from "@/lib/settings/registry";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { staffCopy } from "./copy";

const here = path.dirname(fileURLToPath(import.meta.url));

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
    l.lastDay("31 December 2026"),
    ...["in_charge", "arrangement_in_charge", "leave_approver", "timetable_in_charge", "section_allotment", "a_school_own_code"].map((c) => copy.add.classesHint(c)),
    l.joined("1 April 2026"),
    l.saved("Asha Verma"),
    l.editAria("Asha Verma"),
    l.editHeading("Asha Verma"),
    l.removeAria("Asha Verma"),
    l.removeWhat("Asha Verma"),
    l.removeNote,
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
    d.removeWhat("TGT"),
    d.removeNote,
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
    k.reachLine("school"),
    k.reachLine("own"),
    k.backToDefaultAria("Teacher"),
    k.backToDefaultDone("Teacher"),
  );
  const ct = copy.classTeachers;
  const r = copy.responsibilities;
  out.push(
    ct.noSections("2026-27"),
    ct.listLabel("2026-27"),
    ct.since("1 April 2026"),
    ct.until("1 April 2026", "31 October 2026"),
    ct.between("1 April 2026", "30 September 2026"),
    ct.assignAria("8-B"),
    ct.assignHeading("8-B"),
    ct.assigned("Asha Verma", ct.kinds.class_teacher!, "8-B"),
    ct.endAria("Asha Verma", "8-B"),
    ct.ended("Asha Verma", "30 September 2026"),
    ct.ends("Asha Verma", "31 October 2026"),
    ct.earlier(2),
    r.kinds.added("Head of department"),
    r.kinds.removeAria("Head of department"),
    r.kinds.removeWhat("Head of department"),
    r.kinds.removeNote,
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
    // Ramesh (driver) is added before the school has his address (Harsh, 22 December 2026).
    expect(copy.list.added("Ramesh Test", "later", false)).toBe("Added Ramesh Test. They can sign in once you add their email address, under Edit.");
    for (const signIn of ["created", "existing", "none"] as const) {
      for (const emailed of [true, false]) {
        expect(copy.list.added("Asha Verma", signIn, emailed)).toMatch(/sign-in/);
      }
    }
  });

  it("says what a save did to the sign-in of a driver or a marshal", () => {
    expect(copy.list.busSignIn("created", true)).toBe("Their sign-in is ready, and we have emailed them how to sign in.");
    expect(copy.list.busSignIn("created", false)).toBe("Their sign-in is ready; tell them to sign in with their email address.");
    expect(copy.list.busSignIn("existing", true)).toBe("They already had a Rahat sign-in; it now opens their bus, and we have emailed them.");
    expect(copy.list.busSignIn("taken", false)).toBe("They can no longer sign in to their bus.");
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

  it("keeps Class teacher as Rahat's own words, and says a Class teacher is of one Section", () => {
    expect(copy.classTeachers.kinds).toEqual({ class_teacher: "Class teacher" });
    expect(copy.errors.sectionRequired).toBe("Choose the Section.");
    expect(copy.errors.responsibilityLabelTooLong).toContain(String(FIELD_LIMITS.responsibilityLabel));
  });

  it("says the ticks are in force, and no longer that they are not (#64, #186)", () => {
    const every = allCopy(copy);
    for (const s of every) expect(s, s).not.toMatch(/not in force|whatever is ticked|ticks .* stay as they are/i);
    expect(copy.kinds.intro).toMatch(/what it can do in Rahat/);
    expect(copy.kinds.intro).toMatch(/put Rahat's back/);
    expect(copy.kinds.noneTicked).not.toBe(copy.kinds.nothing);
  });

  it("says whose records a kind reaches, and that attendance is every Section's either way", () => {
    expect(copy.kinds.reachLine("school")).toBe("For every child in the school.");
    expect(copy.kinds.reachLine("own")).toBe("For the children they teach or look after; attendance for every Section.");
    expect(copy.kinds.reachOwnHint).toMatch(/Attendance is every Section's either way\.$/);
  });

  it("keeps School set-up and managing staff with the Admin, in words", () => {
    expect(copy.kinds.neverProposed).toMatch(/Admin/);
    expect(copy.errors.adminOnly).toMatch(/Admin/);
    expect(copy.kinds.adminFixed).toMatch(/cannot be changed/);
    // The admin sees everything (the owner, 3 October 2026), admits children too (#1025), keeps every child's record, takes registers, and sends notices, issues report cards and looks after salaries (#1051).
    // Marks only once published, and never entered or changed (the owner, 5 December 2026, audit F-028, F-073, in place of #1051's marks).
    expect(copy.kinds.adminFixed).toMatch(/sees every record of the school, health included, though a test's marks only once its teacher publishes them/);
    expect(copy.kinds.adminFixed).toMatch(/the work of the staff who admit children/);
    expect(copy.kinds.adminFixed).toMatch(/keeps every child's record too: their details and family, their Section, health, remarks and notes on record/);
    expect(copy.kinds.adminFixed).toMatch(/can take any register too, and sees every published mark but never enters or changes one/);
    expect(copy.kinds.adminFixed).not.toMatch(/enter its marks/);
    expect(copy.kinds.adminFixed).toMatch(/can send notices to parents, issue report cards and certificates and look after salaries/);
    expect(copy.kinds.adminFixed).not.toMatch(/stay with the staff/);
  });
});

describe("the Kinds screen (#186, #64)", () => {
  // SOURCE SCAN, as app/[school]/surviving-screens.test.ts explains: vitest
  // here has no DOM.
  const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "KindsManager.tsx"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

  it("gives every kind but the Admin tick boxes and a reach, and sends what was ticked", () => {
    expect(source).not.toMatch(/ticksPaused|ticksNotice|codesPaused/);
    expect(source).toMatch(/codes: kind\.noSignIn \? \[\] : \[\.\.\.codes\],\s*reach,/);
    expect(source).toMatch(/<ReachChoice copy=\{copy\}/);
  });

  it("offers Restore default only for a default kind that was changed, never the Admin", () => {
    expect(source).toMatch(/const changed = kind\.builtInKey !== null && !kind\.isAdmin && !isRahatsDefault\(kind\);/);
    expect(source).toMatch(/\{changed \? \(\s*<TextButton[\s\S]*?resetKindToDefault\(school, kind\.id\)/);
  });

  it("shows the Admin kind's card in words, with no ticks", () => {
    expect(source).toMatch(/\{kind\.isAdmin \? \(\s*<p[^>]*>\{copy\.kinds\.adminFixed\}<\/p>\s*\) : \(\s*<TickedList/);
  });

  it("no longer has a label for a check in Rahat's screens", () => {
    expect(source).not.toMatch(/enforcedApp|case "app"/);
  });
});

// #1384, #1385: found in the admin walkthrough of 13 December 2026.
describe("what the admin reads when giving a responsibility for some Classes, and about a teacher still serving notice", () => {
  const copy = staffCopy(DEFAULT_TERMS);

  it("tells Anita that only In charge of a part of the school sees what the principal sees, and gives Timetable in Charge its own true line", () => {
    expect(copy.add.classesHint("in_charge")).toBe(copy.add.leadsHint);
    expect(copy.add.classesHint("timetable_in_charge")).toBe("They enter the timetable of these Classes.");
    for (const code of ["arrangement_in_charge", "leave_approver", "timetable_in_charge", "section_allotment", "a_school_own_code"]) {
      expect(copy.add.classesHint(code), code).not.toMatch(/principal/);
    }
    expect(copy.add.classesHint("arrangement_in_charge")).toMatch(/substitutions/);
  });

  it("shows the hint for the chosen responsibility on a person's page, not the same line for every one", () => {
    const manager = readFileSync(path.join(here, "[staffId]/PersonManager.tsx"), "utf8");
    expect(manager).toContain("copy.add.classesHint(chosen.code)");
    expect(manager).not.toContain("copy.add.leadsHint");
    // A screen reader hears "lead" only for In charge of a part of the school.
    expect(manager).toContain('aria-label={chosen.code === "in_charge" ? copy.add.chooseClasses : copy.add.chooseSomeClasses}');
  });

  it("says Last day for Tarun, whose last day is 31 December 2026, until that day has passed, and Left after it", () => {
    expect(copy.list.lastDay("31 December 2026")).toBe("Last day 31 December 2026");
    const manager = readFileSync(path.join(here, "StaffManager.tsx"), "utf8");
    expect(manager).toMatch(/person\.leftOn >= noticeRule\.today \? copy\.list\.lastDay : copy\.list\.left/);
  });
});

describe("Setting a last day on a person's page", () => {
  const words = staffCopy(DEFAULT_TERMS).person;

  it("says Ends on for a day still ahead and Ended on for one that has come", () => {
    expect(words.endedOn("31 October 2026", true)).toBe("Ends on 31 October 2026.");
    expect(words.endedOn("27 October 2026", false)).toBe("Ended on 27 October 2026.");
  });

  it("reads an open row with a last day as from one day until the other", () => {
    expect(words.until("1 June 2026", "31 October 2026")).toBe("from 1 June 2026 until 31 October 2026");
  });
});

// The second reading of #1918: an old take-away still stops her, so the page must say to end that one first.
describe("What Mrs Gupta's Staff page says once her place in the Office has ended", () => {
  const words = staffCopy(DEFAULT_TERMS).abilities;

  it("says to end her old take-away of \"admit children\" first, and leaves that out when she has none", () => {
    expect(words.officeEnded("Mrs Gupta", "Office", "25 Dec 2026", { given: false, taken: true })).toContain(
      "\"Admit children\" is also taken away from them for the whole school. If they still should, end that on their Staff page first and give them",
    );
    expect(words.officeEnded("Mrs Gupta", "Office", "25 Dec 2026", { given: true, taken: true })).toContain(
      "end that on their Staff page, and what they were given by name lets them again",
    );
    expect(words.officeEnded("Mrs Gupta", "Office", "25 Dec 2026", { given: false, taken: false })).not.toContain("taken away");
  });

  it("hands on what was found in her own abilities, not an empty answer", () => {
    const page = readFileSync(path.join(here, "[staffId]", "page.tsx"), "utf8");
    expect(page).toMatch(/copy\.abilities\.officeEnded\(view\.name, officeEnded\.office, [^\n]*, officeEnded\.byName\)/);
  });
});
