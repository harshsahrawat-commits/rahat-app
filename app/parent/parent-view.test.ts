import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  childPath,
  deniedScreen,
  failedHeading,
  gateDecision,
  groupChildren,
  groupPending,
  guideParts,
  homeModel,
  menuChildren,
  opensAfterConfirming,
  parentPlace,
  pendingCard,
  schoolForBar,
  rahatOn,
  leftSchool,
  uploadedOn,
  type ChildRow,
  type GuideSchool,
  type Loaded,
  type PendingRow,
} from "./parent-view";
import { PARENT_COPY } from "./copy";
import type { Consent, ConsentChild } from "@/lib/parent/consent";
import { TEST_WORDS_EN } from "@/lib/test-utils/consent-words";

/**
 * The parent surface has no component tests because it cannot: this repo's
 * vitest has no JSX transform (tsconfig keeps Next's `jsx: "preserve"` and no
 * react plugin is configured), so importing a `.tsx` file containing JSX fails
 * at parse time. Adding a transform means adding a dependency, which this slice
 * does not do.
 *
 * So every rule the screens are answerable for lives in this module as a plain
 * function, and the components are forbidden from deciding anything the
 * functions could have decided. The source scan at the bottom of this file is
 * what holds that line for the one rule a function cannot enforce on its own.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

const SCHOOL_A = { schoolId: "school-a", schoolName: "Sunrise Public School" };
const SCHOOL_B = { schoolId: "school-b", schoolName: "Gyan Bharti Vidyalaya" };

function pendingRow(over: Partial<PendingRow> = {}): PendingRow {
  return {
    ...SCHOOL_A,
    studentId: "child-1",
    studentFullName: "Aarav Sharma",
    classLabel: "Class 5 · A",
    ...over,
  };
}

function childRow(over: Partial<ChildRow> = {}): ChildRow {
  return {
    id: "child-1",
    fullName: "Aarav Sharma",
    schoolId: SCHOOL_A.schoolId,
    schoolName: SCHOOL_A.schoolName,
    classLabel: "Class 5 · A",
    identityConfirmed: true,
    identityConfirmedAt: "2026-08-01T00:00:00Z",
    lastDay: null,
    readsUntil: null,
    atSchool: true,
    ...over,
  };
}

/** No consent words in force: the state until they are put in (20261225030000). */
const NOTHING_ASKED: Loaded<Consent> = { ok: true, value: { languages: [], children: [] } };
const WORDS = { version: 1, language: "en", revision: 1, words: TEST_WORDS_EN };
function consentChild(over: Partial<ConsentChild> = {}): ConsentChild {
  return {
    studentId: "child-1",
    studentName: "Aarav Sharma",
    schoolId: SCHOOL_A.schoolId,
    schoolName: SCHOOL_A.schoolName,
    people: [{ id: "g-1", name: "Meena Sharma", relation: "mother" }],
    contact: null,
    needsAnswer: true,
    answer: null,
    ...over,
  };
}
const consentOf = (...children: ConsentChild[]): Loaded<Consent> => ({ ok: true, value: { languages: [WORDS], children } });
const SAID_NO = { needsAnswer: false, answer: { agreed: false, at: "2027-06-03T05:00:00Z", byName: "Meena Sharma", byRelation: "mother" } };

// ── The rule this whole surface exists to keep ───────────────────────────────
// A child's DATE OF BIRTH appears at NO stage before the parent confirms
// (founder ruling, 2026-08-05). It is identity-fraud sensitive and adds nothing
// to a parent recognising their own child, and a misdirected invitation is a
// stranger reading the screen. `/api/parent/pending` holds it back today — the
// guard below is for the day a payload widens and nobody remembers why.
describe("the pre-confirmation card — what a stranger may read", () => {
  const LEAKY = {
    ...pendingRow(),
    // Fields the endpoint does not return. If one ever arrives, it must die here.
    dateOfBirth: "2014-03-09",
    fatherName: "Rakesh Sharma",
    admissionNo: "ADM-2019-0142",
  } as unknown as PendingRow;

  it("renders exactly three fields and no others", () => {
    expect(Object.keys(pendingCard(LEAKY)).sort()).toEqual([
      "classLabel",
      "fullName",
      "studentId",
    ]);
  });

  it("carries no date of birth, whatever the payload holds", () => {
    const serialised = JSON.stringify(pendingCard(LEAKY));
    expect(serialised).not.toContain("2014-03-09");
    expect(serialised.toLowerCase()).not.toContain("dateofbirth");
  });

  it("carries no other personal detail either", () => {
    const serialised = JSON.stringify(pendingCard(LEAKY));
    expect(serialised).not.toContain("Rakesh Sharma");
    expect(serialised).not.toContain("ADM-2019-0142");
  });

  it("keeps the whole grouped payload clean, not just one card", () => {
    expect(JSON.stringify(groupPending([LEAKY]))).not.toContain("2014-03-09");
  });

  it("renders the name alone when a child is between enrolments", () => {
    expect(pendingCard(pendingRow({ classLabel: null }))).toEqual({
      studentId: "child-1",
      fullName: "Aarav Sharma",
      classLabel: null,
    });
  });
});

describe("grouping pending invitations by school", () => {
  it("keeps one school's children together", () => {
    const groups = groupPending([
      pendingRow({ studentId: "c1", studentFullName: "Aarav Sharma" }),
      pendingRow({ studentId: "c2", studentFullName: "Diya Sharma" }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]!.schoolName).toBe(SCHOOL_A.schoolName);
    expect(groups[0]!.children.map((c) => c.fullName)).toEqual([
      "Aarav Sharma",
      "Diya Sharma",
    ]);
  });

  it("keeps two schools apart, in the order they arrived", () => {
    const groups = groupPending([
      pendingRow({ ...SCHOOL_B, studentId: "c3" }),
      pendingRow({ studentId: "c1" }),
      pendingRow({ ...SCHOOL_B, studentId: "c4" }),
    ]);

    expect(groups.map((g) => g.schoolId)).toEqual(["school-b", "school-a"]);
    expect(groups[0]!.children).toHaveLength(2);
  });
});

describe("the home state machine", () => {
  const noPending: Loaded<PendingRow[]> = { ok: true, value: [] };
  const noChildren: Loaded<ChildRow[]> = { ok: true, value: [] };

  it("puts a pending confirmation ahead of everything else", () => {
    // Nothing about the family shows next to the confirmation — the parent has
    // not yet said this family is theirs.
    const model = homeModel(
      { ok: true, value: [pendingRow()] },
      { ok: true, value: [childRow({ id: "other" })] },
      NOTHING_ASKED,
    );

    expect(model.kind).toBe("confirm");
    if (model.kind !== "confirm") throw new Error("unreachable");
    expect(model.school.schoolId).toBe(SCHOOL_A.schoolId);
    expect(JSON.stringify(model)).not.toContain("other");
  });

  it("takes one school at a time when several are waiting", () => {
    const model = homeModel(
      { ok: true, value: [pendingRow({ ...SCHOOL_B }), pendingRow()] },
      noChildren,
      NOTHING_ASKED,
    );

    expect(model.kind).toBe("confirm");
    if (model.kind !== "confirm") throw new Error("unreachable");
    expect(model.school.schoolId).toBe(SCHOOL_B.schoolId);
  });

  it("shows the children once nothing is pending", () => {
    const model = homeModel(noPending, { ok: true, value: [childRow()] }, NOTHING_ASKED);

    expect(model.kind).toBe("children");
    if (model.kind !== "children") throw new Error("unreachable");
    expect(model.total).toBe(1);
    expect(model.groups[0]!.children[0]!.fullName).toBe("Aarav Sharma");
  });

  it("falls to the calm empty state when both lists are empty", () => {
    expect(homeModel(noPending, noChildren, NOTHING_ASKED)).toEqual({ kind: "empty" });
  });

  it("sends a member of staff with no family here to their own home (#202)", () => {
    expect(homeModel(noPending, noChildren, NOTHING_ASKED, true)).toEqual({ kind: "staff" });
    expect(gateDecision(homeModel(noPending, noChildren, NOTHING_ASKED, true))).toEqual({ kind: "staff" });
  });

  it("gives a member of staff who is also a parent their own children, or the question first", () => {
    expect(homeModel(noPending, { ok: true, value: [childRow()] }, NOTHING_ASKED, true).kind).toBe("children");
  });

  it("reports the pending endpoint's own words when it fails", () => {
    const model = homeModel(
      { ok: false, error: "Couldn't load right now. Try again in a moment." },
      noChildren,
      NOTHING_ASKED,
    );

    expect(model).toEqual({
      kind: "failed",
      message: "Couldn't load right now. Try again in a moment.",
    });
  });

  it("reports the children endpoint's own words when it fails", () => {
    const model = homeModel(noPending, { ok: false, error: "Sign in again." }, NOTHING_ASKED);
    expect(model).toEqual({ kind: "failed", message: "Sign in again." });
  });

  it("never shows a family when a read failed — a failure is not an empty list", () => {
    // The trap: treating "couldn't load" as "no children" and rendering the
    // empty state, which tells a parent their child is not on the register.
    const model = homeModel(noPending, { ok: false, error: "Sign in again." }, NOTHING_ASKED);
    expect(model.kind).not.toBe("empty");
    expect(model.kind).not.toBe("children");
  });
});

// ── Whether the school may keep the child's record ───────────────────────────
// Harsh, 22 December 2026, option A: the first time any parent signs in they
// see one page and answer it (docs/parents-consent.md).
describe("the consent page on the parent's home", () => {
  const noPending: Loaded<PendingRow[]> = { ok: true, value: [] };
  const aarav: Loaded<ChildRow[]> = { ok: true, value: [childRow()] };

  it("Meena Sharma, mother of Aarav, sees it before Aarav's pages, and no link to them goes round it", () => {
    const model = homeModel(noPending, aarav, consentOf(consentChild()));
    expect(model.kind).toBe("consent");
    if (model.kind !== "consent") throw new Error("unreachable");
    expect(model.group.children.map((c) => c.studentName)).toEqual(["Aarav Sharma"]);
    expect(gateDecision(model)).toEqual({ kind: "home" });
  });

  it("she first says that Aarav is her child", () => {
    expect(homeModel({ ok: true, value: [pendingRow({ ...SCHOOL_B })] }, aarav, consentOf(consentChild())).kind).toBe("confirm");
  });

  it("once she has agreed she goes to Aarav, with nothing closed", () => {
    const model = homeModel(noPending, aarav, consentOf(consentChild({ needsAnswer: false, answer: { ...SAID_NO.answer, agreed: true } })));
    expect(model).toMatchObject({ kind: "children", total: 1, closed: null });
    expect(gateDecision(model).kind).toBe("family");
  });

  it("a read of it that fails is never taken for 'answered'", () => {
    const model = homeModel(noPending, aarav, { ok: false, error: "Couldn't load right now." });
    expect(model).toEqual({ kind: "failed", message: "Couldn't load right now." });
  });

  it("after a Don't agree that closed Aarav's pages her home still names him, with the way back, and there is no family page to open", () => {
    const model = homeModel(noPending, { ok: true, value: [] }, consentOf(consentChild(SAID_NO)));
    if (model.kind !== "children") throw new Error(model.kind);
    expect(model.total).toBe(0);
    expect(model.closed?.children.map((c) => c.studentName)).toEqual(["Aarav Sharma"]);
    expect(gateDecision(model)).toEqual({ kind: "home" });
  });

  it("a brother whose pages are open stays open beside him, and a no that closes nothing names nobody as closed", () => {
    const model = homeModel(noPending, { ok: true, value: [childRow({ id: "child-2", fullName: "Vihaan Sharma" })] }, consentOf(consentChild(SAID_NO)));
    expect(model).toMatchObject({ kind: "children", total: 1, closed: { children: [{ studentId: "child-1" }] } });
    expect(gateDecision(model)).toMatchObject({ kind: "family", total: 1 });
    expect(homeModel(noPending, aarav, consentOf(consentChild(SAID_NO)))).toMatchObject({ closed: null });
  });
});

// ── The gate in front of a child's page ──────────────────────────────────────
// A child's page has its own address now, so it can be opened directly. The
// home's rules must survive that: a pending confirmation renders alone, and a
// link to a child is not a way round it.
describe("the family gate", () => {
  const noPending: Loaded<PendingRow[]> = { ok: true, value: [] };
  const noChildren: Loaded<ChildRow[]> = { ok: true, value: [] };

  it("opens for a family the parent has confirmed, and hands the list on", () => {
    const decision = gateDecision(homeModel(noPending, { ok: true, value: [childRow()] }, NOTHING_ASKED));

    expect(decision.kind).toBe("family");
    if (decision.kind !== "family") throw new Error("unreachable");
    expect(decision.total).toBe(1);
    expect(decision.groups[0]!.children[0]!.id).toBe("child-1");
  });

  it("sends a pending confirmation back to the home, even beside confirmed children", () => {
    // The deep link is to a child who IS confirmed; a sibling at another school
    // is still waiting. The question comes first, as it does on the home.
    const decision = gateDecision(
      homeModel(
        { ok: true, value: [pendingRow({ ...SCHOOL_B, studentId: "child-2" })] },
        { ok: true, value: [childRow()] },
        NOTHING_ASKED,
      ),
    );

    expect(decision).toEqual({ kind: "home" });
  });

  it("sends a sign-in with no children back to the home", () => {
    expect(gateDecision(homeModel(noPending, noChildren, NOTHING_ASKED))).toEqual({ kind: "home" });
  });

  it("stays put on a failed read and says so in the endpoint's words", () => {
    // Going home would only fail there instead, one screen further from where
    // the parent was trying to get to.
    const decision = gateDecision(
      homeModel(noPending, { ok: false, error: "Sign in again." }, NOTHING_ASKED),
    );
    expect(decision).toEqual({ kind: "failed", message: "Sign in again." });
  });

  it("builds a child's address without trusting the id's characters", () => {
    expect(childPath("11111111-2222-3333-4444-555555555555")).toBe(
      "/parent/children/11111111-2222-3333-4444-555555555555",
    );
    expect(childPath("../pending/deny")).toBe("/parent/children/..%2Fpending%2Fdeny");
  });
});

describe("grouping confirmed children by school", () => {
  it("groups a two-school family under each school name", () => {
    const groups = groupChildren([
      childRow({ id: "c1" }),
      childRow({
        id: "c2",
        schoolId: SCHOOL_B.schoolId,
        schoolName: SCHOOL_B.schoolName,
      }),
    ]);

    expect(groups.map((g) => g.schoolName)).toEqual([
      SCHOOL_A.schoolName,
      SCHOOL_B.schoolName,
    ]);
  });

  it("leaves the label off rather than inventing one when the school is unknown", () => {
    const groups = groupChildren([childRow({ schoolName: null })]);
    expect(groups[0]!.schoolName).toBeNull();
  });
});

describe("the side menu", () => {
  it("raises Home, the Welcome guide and My details on their own pages, with or without a closing slash", () => {
    expect(parentPlace("/parent")).toEqual({ kind: "home" });
    expect(parentPlace("/parent/")).toEqual({ kind: "home" });
    expect(parentPlace("/parent/guide")).toEqual({ kind: "guide" });
    expect(parentPlace("/parent/calendar")).toEqual({ kind: "calendar" });
    expect(parentPlace("/parent/me")).toEqual({ kind: "me" });
    expect(parentPlace("/parent/memory")).toEqual({ kind: "memory" });
    expect(parentPlace("/parent/chats")).toEqual({ kind: "chats" });
    expect(parentPlace("/parent/feedback")).toEqual({ kind: "feedback" });
    expect(parentPlace("/parent/feedback/")).toEqual({ kind: "feedback" });
  });

  it("raises Notices on the family's notices and on each notice's own page (#448)", () => {
    expect(parentPlace("/parent/notices")).toEqual({ kind: "notices" });
    expect(parentPlace("/parent/notices/")).toEqual({ kind: "notices" });
    expect(parentPlace("/parent/notices/dddddddd-0000-4000-8000-000000000001")).toEqual({ kind: "notices" });
    expect(parentPlace("/parent/noticesx")).toBeNull();
  });

  it("raises Messages on the family's list, a conversation and New message (requests, R5)", () => {
    expect(parentPlace("/parent/messages")).toEqual({ kind: "messages" });
    expect(parentPlace("/parent/messages/new")).toEqual({ kind: "messages" });
    expect(parentPlace("/parent/messages/dddddddd-0000-4000-8000-000000000001")).toEqual({ kind: "messages" });
    expect(parentPlace("/parent/messagesx")).toBeNull();
  });

  it("raises a child on their own page, by the id in its address", () => {
    expect(parentPlace(childPath("c1"))).toEqual({ kind: "child", id: "c1" });
    expect(parentPlace(childPath("a b/c"))).toEqual({ kind: "child", id: "a b/c" });
    // Choosing the child's clubs is still that child's page.
    expect(parentPlace(`${childPath("c1")}/clubs`)).toEqual({ kind: "child", id: "c1" });
  });

  it("raises nothing for a page that belongs to no place, or an address it cannot read", () => {
    expect(parentPlace("/parent/children")).toBeNull();
    expect(parentPlace("/parent/children/c1/more")).toBeNull();
    expect(parentPlace("/parent/children/%E0%A4")).toBeNull();
    expect(parentPlace("/parents")).toBeNull();
  });

  it("lists the children in the family list's order: grouped by school", () => {
    const rows = [
      childRow({ id: "c1" }),
      childRow({ id: "c2", schoolId: SCHOOL_B.schoolId, schoolName: SCHOOL_B.schoolName }),
      childRow({ id: "c3" }),
    ];
    expect(menuChildren(rows).map((c) => c.id)).toEqual(["c1", "c3", "c2"]);
  });
});

describe("the screen a denial ends on", () => {
  it("shows the endpoint's own message, unchanged", () => {
    const message = "Done. Nothing about this family is visible to you. The school's office will see your answer and check the email they hold.";
    expect(deniedScreen(message).message).toBe(message);
  });

  it("offers one way off it, and that way is out", () => {
    // A denial ends the session. Nothing on this screen returns to the family.
    const screen = deniedScreen("anything");
    expect(screen.action.kind).toBe("sign-out");
    expect(Object.keys(screen)).toEqual(["message", "action"]);
  });
});

// ── The school's welcome guide (docs/admissions.md, step 11) ────────────────
describe("the welcome guide", () => {
  const WRITTEN = { timings: " 7:45 am to 2 pm. ", firstDay: "", uniform: "Shah Uniforms.", contacts: "  ", updatedAt: "2026-10-06T07:00:00Z" };
  const LIST = { uploadedAt: "2026-10-05T20:00:00Z", pages: [{ n: 1, type: "application/pdf", url: "https://files.test/1" }] };
  const school = (over: Partial<GuideSchool> = {}): GuideSchool => ({
    schoolId: SCHOOL_A.schoolId,
    schoolName: SCHOOL_A.schoolName,
    guide: WRITTEN,
    children: [{ id: "child-1", fullName: "Aarav Sharma", classLabel: "4-A", className: "Class IV", classTeacher: "Kavita Rao", bookList: null }],
    ...over,
  });
  const ok = (value: GuideSchool[]): Loaded<GuideSchool[]> => ({ ok: true, value });

  it("shows the parts the school wrote, in the admin's order, and leaves an empty part out", () => {
    expect(guideParts(WRITTEN)).toEqual([
      { label: "School timings", text: "7:45 am to 2 pm." },
      { label: "Uniform", text: "Shah Uniforms." },
    ]);
    expect(guideParts(null)).toEqual([]);
  });

  it("opens by itself after a yes when the school has written something for that child", () => {
    expect(opensAfterConfirming(ok([school()]), ["child-1"])).toBe(true);
  });

  it("opens for the child's book list alone, when the school has written nothing", () => {
    const listOnly = school({ guide: null, children: [{ ...school().children[0]!, bookList: LIST }] });
    expect(opensAfterConfirming(ok([listOnly]), ["child-1"])).toBe(true);
  });

  it("does not open when there is nothing to read, or nothing was just confirmed, or the read failed", () => {
    expect(opensAfterConfirming(ok([school({ guide: null })]), ["child-1"])).toBe(false);
    expect(opensAfterConfirming(ok([school({ guide: { ...WRITTEN, timings: "", uniform: "" } })]), ["child-1"])).toBe(false);
    expect(opensAfterConfirming(ok([school()]), [])).toBe(false);
    expect(opensAfterConfirming({ ok: false, error: "Couldn't load right now." }, ["child-1"])).toBe(false);
  });

  it("looks only at the school of the children just confirmed", () => {
    // A brother at another school with a written guide doesn't open it for this child.
    const other = school({ schoolId: SCHOOL_B.schoolId, schoolName: SCHOOL_B.schoolName, children: [{ ...school().children[0]!, id: "child-2" }] });
    expect(opensAfterConfirming(ok([school({ guide: null }), other]), ["child-1"])).toBe(false);
    expect(opensAfterConfirming(ok([school({ guide: null }), other]), ["child-1", "child-2"])).toBe(true);
  });

  it("dates a book list by India's day, the way an Indian parent reads it", () => {
    // 8:00 pm UTC on 5 October is 1:30 am on 6 October in India.
    expect(uploadedOn("2026-10-05T20:00:00Z")).toBe("6 Oct 2026");
    expect(uploadedOn(null)).toBeNull();
    expect(uploadedOn("not a time")).toBeNull();
  });
});

// ── Voice, as an acceptance criterion rather than a review note ──────────────
describe("the microcopy", () => {
  const strings = Object.values(PARENT_COPY).flatMap(function collect(
    value: unknown,
  ): string[] {
    if (typeof value === "string") return [value];
    if (typeof value === "object" && value !== null) {
      return Object.values(value).flatMap(collect);
    }
    return [];
  });

  it("covers the whole surface", () => {
    expect(strings.length).toBeGreaterThan(15);
  });

  it("carries no exclamation marks", () => {
    expect(strings.filter((s) => s.includes("!"))).toEqual([]);
  });

  it("carries no emoji", () => {
    expect(strings.filter((s) => /\p{Extended_Pictographic}/u.test(s))).toEqual([]);
  });

  it("says the two things the rulings fix word for word", () => {
    expect(strings).toContain(
      "This sign-in isn't linked to a child yet. Ask your school's office.",
    );
    expect(strings).toContain(
      "You won't see anything about this family. Please tell the school's office, so they can correct the email they have for you.",
    );
  });
});

// ── The line a function cannot hold on its own ───────────────────────────────
// `pendingCard` decides what a pre-confirmation card carries, but only if the
// components actually go through it. This scan is what stops a future edit
// reaching past the model and reading the raw row.
describe("the confirmation flow's source", () => {
  const CONFIRMATION_FILES = ["ConfirmationFlow.tsx", "DeniedScreen.tsx"];

  /**
   * Comments stripped first. These files EXPLAIN the birth-date rule at length,
   * and a guard that forces you to delete the reason it exists is a guard
   * somebody eventually deletes instead. Only executable source is scanned.
   * (Naive: a string literal containing "//" would be truncated. Neither file
   * has one, and the failure mode is a false pass on the truncated tail, which
   * the reviewer's eyes cover.)
   */
  function code(file: string): string {
    return readFileSync(path.join(HERE, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");
  }

  it("never names a date of birth, in any spelling", () => {
    for (const file of CONFIRMATION_FILES) {
      expect(
        /date[_ ]?of[_ ]?birth|dateOfBirth|\bdob\b/i.test(code(file)),
        file,
      ).toBe(false);
    }
  });

  it("ends the denial by signing the parent out", () => {
    const source = readFileSync(path.join(HERE, "DeniedScreen.tsx"), "utf8");
    expect(source).toContain('from "@/app/actions/auth"');
    expect(source).toContain("signOut");
  });
});

/**
 * Does this source call the database? Comments are stripped first (a file may
 * explain the rule it follows), and a `.from(` straight after a capitalised
 * name is a built-in such as `Array.from(` or `Buffer.from(`, not a query.
 * Supabase clients are held in lower-case variables, so `supabase.from(`,
 * `(await client).from(` and a bare `.from("students")` are all still caught.
 * The `//` rule skips `://`, so a URL in a string does not hide the rest of
 * its line.
 */
function queriesDatabase(source: string): boolean {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  return /(?<!\b[A-Z]\w*)\.from\(|\.rpc\(/.test(code);
}

describe("the guard that finds database calls", () => {
  it("allows the built-in .from( helpers and words in comments", () => {
    expect(queriesDatabase("const days = Array.from(rows, (r) => r.day);")).toBe(false);
    expect(queriesDatabase('const bytes = Buffer.from("abc");')).toBe(false);
    expect(queriesDatabase("// never call supabase.from() here\nconst a = 1;")).toBe(false);
    expect(queriesDatabase("/* the endpoint does .rpc(...) for us */ const a = 1;")).toBe(false);
  });

  it("still catches a Supabase query, however the client is held", () => {
    expect(queriesDatabase('await supabase.from("students").select("id");')).toBe(true);
    expect(queriesDatabase('x.from("students")')).toBe(true);
    expect(queriesDatabase("(await createClient()).from(table)")).toBe(true);
    expect(queriesDatabase('mySupabase.from("students")')).toBe(true);
    expect(queriesDatabase('await db.rpc("parent_confirm_child")')).toBe(true);
    expect(queriesDatabase('fetch("https://example.test"); supabase.from("x")')).toBe(true);
  });
});

// ── API-first, enforced rather than reviewed ─────────────────────────────────
// The /api/parent/* endpoints are the contract Android will reuse. A page
// that reaches past them into Postgres forks that contract on day one, and the
// fork is invisible until the two surfaces disagree about what a parent may
// see. So the rule is checked here rather than remembered in review.
//
// ONE EXCEPTION, NAMED: app/parent/layout.tsx re-fetches the auth user, the
// same belt-and-braces check the staff layout does, so a component downstream
// can assume a session exists. That is an AUTH read, not a data read — it
// touches no domain table and answers no question about a family. The two
// cases below split exactly along that line: nothing anywhere may read the
// database, and only the layout may hold a Supabase client at all.
describe("the parent surface's data path", () => {
  function sourcesUnder(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return sourcesUnder(full);
      return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
        ? [full]
        : [];
    });
  }

  const files = sourcesUnder(HERE);

  it("has files to check", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it("never queries the database, anywhere, including the layout", () => {
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(queriesDatabase(source), `${file} queries the database`).toBe(false);
    }
  });

  it("never names a table or an RPC the endpoints own", () => {
    const owned = [
      "students",
      "guardians",
      "student_guardians",
      "enrollments",
      "attendance",
      "classes",
      "parent_child_attendance",
      "parent_pending_confirmations",
      "parent_children_display",
      "parent_confirm_child",
      "parent_deny_links",
      "cleared_items",
      "person_state",
      "note_visit",
      "assessments",
      "marks",
      "assessment_releases",
      "parent_child_results",
      // Not "remarks" itself: that is also the remarks section's anchor (#remarks).
      "parent_child_remarks",
      "parent_child_homework",
      "homework_files",
      "parent_child_handed_in",
      "hand_in_homework",
      "homework_handed_in",
      "parent_child_documents",
      "issued_documents",
    ];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const name of owned) {
        expect(source.includes(`"${name}"`), `${file} names ${name}`).toBe(false);
      }
    }
  });

  it("holds a Supabase client in exactly one file, and only for the session", () => {
    const holders = files
      .filter((file) => /@\/lib\/supabase|@supabase\//.test(readFileSync(file, "utf8")))
      .map((file) => path.basename(file));

    expect(holders).toEqual(["layout.tsx"]);
    expect(readFileSync(path.join(HERE, "layout.tsx"), "utf8")).toContain(
      "auth.getUser()",
    );
  });
});

describe("the school a parent's question to Rahat is asked at", () => {
  const kid = (id: string, schoolId: string, schoolName: string, fullName: string): ChildRow => ({
    id,
    fullName,
    schoolId,
    schoolName,
    classLabel: null,
    identityConfirmed: true,
    identityConfirmedAt: null,
    lastDay: null,
    readsUntil: null,
    atSchool: true,
  });
  const family = [kid("k-1", "school-b", "Bright School", "Kabir Mehta"), kid("k-2", "school-a", "Bright School", "Aarav Mehta"), kid("k-3", "school-c", "Other School", "Riya Mehta")];

  it("is the school of the child whose page is open", () => {
    expect(schoolForBar(family, "/parent/children/k-3")).toBe("school-c");
  });

  it("is the first child's school, in the family list's order, anywhere else", () => {
    expect(schoolForBar(family, "/parent")).toBe(menuChildren(family)[0]!.schoolId);
    expect(schoolForBar(family, "/parent/children/someone-else")).toBe(menuChildren(family)[0]!.schoolId);
  });

  it("is none for a person with no confirmed child", () => {
    expect(schoolForBar([], "/parent")).toBeNull();
  });

  // docs/leaving-plan.md, Part 8: the Rahat bar is off from the day after a child's last day.
  const leftOn15Dec = { lastDay: "2026-12-15", readsUntil: "2027-03-15", atSchool: false };

  it("is none once Aarav has left on 15 December and he was the family's only child", () => {
    const aarav = { ...kid("k-2", "school-a", "Bright School", "Aarav Mehta"), ...leftOn15Dec };
    expect(schoolForBar([aarav], "/parent/children/k-2")).toBeNull();
    expect(rahatOn([aarav])).toBe(false);
  });

  it("is Diya's school on Aarav's page when his sister Diya is still at that school", () => {
    const aarav = { ...kid("k-2", "school-a", "Bright School", "Aarav Mehta"), ...leftOn15Dec };
    const diya = kid("k-4", "school-a", "Bright School", "Diya Mehta");
    expect(schoolForBar([aarav, diya], "/parent/children/k-2")).toBe("school-a");
    expect(rahatOn([aarav, diya])).toBe(true);
  });

  it("is the school of a child still there when the open page is of a child who left another school", () => {
    const aarav = { ...kid("k-2", "school-a", "Bright School", "Aarav Mehta"), ...leftOn15Dec };
    const riya = kid("k-3", "school-c", "Other School", "Riya Mehta");
    expect(schoolForBar([aarav, riya], "/parent/children/k-2")).toBe("school-c");
  });
});

describe("what a child's page says once he has left the school", () => {
  it("says nothing while Aarav is at the school, his last day included", () => {
    expect(leftSchool(childRow())).toBeNull();
    expect(leftSchool(childRow({ lastDay: "2026-12-15", readsUntil: "2027-03-15", atSchool: true }))).toBeNull();
  });

  it("gives Aarav's last day, 15 December 2026, and the last day his family reads the page, 15 March 2027", () => {
    expect(leftSchool(childRow({ lastDay: "2026-12-15", readsUntil: "2027-03-15", atSchool: false }))).toEqual({
      lastDay: "15 Dec 2026",
      readsUntil: "15 Mar 2027",
    });
  });
});

// #419: a page that simply isn't the family's is not a failure.
describe("the heading over a page that did not open", () => {
  it("says the page is not for the family when the endpoint answered that it isn't theirs", () => {
    expect(failedHeading({ ok: false, error: "That notice wasn't sent to your family.", notYours: true })).toBe("Not on your list");
  });

  it("keeps \"Couldn't load\" for a read that really failed", () => {
    expect(failedHeading({ ok: false, error: "Couldn't load right now. Try again in a moment." })).toBe("Couldn't load");
  });
});
