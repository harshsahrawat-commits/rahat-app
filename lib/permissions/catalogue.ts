/**
 * Rahat's permission catalogue: the one list, the same for every school, that
 * a kind of staff account is built from (docs/staff-kinds.md, section 3).
 *
 * A KIND is a bundle of these codes with a name, a description and a reach.
 * Rahat ships twelve default kinds; a school's admin can change any kind's ticks
 * (and put one of Rahat's back to its default), add its own kind from a plain
 * description, and give one person an ability beyond their kind or take one
 * away. What a kind may hold is limited here: the two codes marked adminOnly
 * are never granted to another kind, whatever a description says.
 *
 * IN FORCE since the access rebuild (#64, #186; migration
 * 20261003180000_access_rule_in_force.sql): the database decides who sees and
 * changes attendance, tests, marks and health from these codes, and the
 * screens ask the database which codes a person holds (my_codes, and
 * codes_for_child for one child). A code whose feature is not built says so
 * (notBuilt), and the Kinds screen shows that beside its tick.
 *
 * Pure: no Supabase, no React. The app, the actions, the proposal route and
 * the tests share it, and the database keeps the same codes as text
 * (permission_code_is_known).
 */

export type Permission = {
  code: string;
  /**
   * One plain sentence, shown to the admin. {Class}, {Classes}, {Section} and
   * {Sections} stand for the school's own words (lib/terms.ts); show it
   * through permissionSentence().
   */
  sentence: string;
  /** Never granted to any kind but Admin. */
  adminOnly?: true;
  /**
   * For a kind whose reach is "own" (the Teacher kind), this code reaches only
   * the children in the person's care: the Section they are Class teacher of,
   * the groups they teach, the Classes they are in charge of. The attendance
   * ticks have no such limit: they read any Section's register, and who
   * takes one the database decides (audit F-046; lib/attendance/takers.ts).
   */
  byReach?: true;
  /**
   * No screen does this yet, so the tick changes nothing anyone can see. Said
   * beside the tick, so the admin is never told a tick works when it cannot.
   */
  notBuilt?: string;
  /**
   * Given to one person, or taken from one, for the whole school only: the
   * admin is never offered some {Classes} or one {Section} for it, and the
   * database refuses one (staff_abilities_pay_whole_school, migration
   * 20261115220000), because the access rule reads a given ability as the
   * whole school's.
   */
  wholeSchool?: true;
  /**
   * Held only by a kind that reaches every child, never by one that reaches
   * only the children in the person's care: the database refuses it there
   * (staff_kinds_fees_whole_school, staff_kinds_transport_whole_school,
   * staff_kinds_library_whole_school).
   */
  everyChild?: true;
};

export const PERMISSIONS = [
  { code: "setup.manage", sentence: "Set up the school: sessions, {Classes}, {Sections}, subjects and settings.", adminOnly: true },
  { code: "staff.manage", sentence: "Add, change and remove staff, and define kinds of account.", adminOnly: true },
  { code: "pupils.details", sentence: "See a child's personal details: date of birth and admission.", byReach: true },
  { code: "pupils.family", sentence: "See a child's family: parents' names, phone numbers and emails.", byReach: true },
  {
    code: "pupils.admit",
    sentence: "Admit a new child and give their parents a sign-in, correct a child's details, and record a child leaving.",
    byReach: true,
  },
  {
    code: "pupils.place",
    sentence: "Put children into {Sections} and move them between {Sections}.",
    byReach: true,
  },
  // Since audit F-046 (8 December 2026) the tick opens no register to mark:
  // its Class teacher takes it, a teacher named for the day, the admin, or
  // the first teacher of the day while nobody has (lib/attendance/takers.ts).
  // It still lets the person read registers, as attendance_read decides.
  { code: "attendance.mark", sentence: "Read any {Section}'s attendance register." },
  { code: "attendance.see", sentence: "See any {Section}'s attendance." },
  { code: "marks.enter", sentence: "Add tests and enter marks for the groups they teach, and publish them.", byReach: true },
  { code: "marks.see_published", sentence: "See marks once the teacher has published them.", byReach: true },
  // Seeing a child's health and recording it are two ticks (audit F-003, 5
  // December 2026; migration 20261222040000). The Principal, Teacher and
  // Counsellor kinds and the admin see it; only the family and the medical
  // room record it.
  { code: "health.see", sentence: "See children's health information.", byReach: true },
  // The medical room's tick: Rahat's own Medical kind, and a place in Medical
  // (schools_i_record_health(), migration 20261221200000). Given to anyone
  // else, it lets them see health and record none.
  { code: "health.manage", sentence: "See children's health information; records it only in Medical.", byReach: true },
  // A teacher's word about a child for the family, written before the
  // parent-teacher meeting and kept as it was once the Class teacher shares it
  // there (docs/school-architecture.md, "Remarks are permanent once shared";
  // the owner, 30 October 2026). The database holds remarks since migration
  // 20261030130000, and the Principal, Teacher and Counsellor kinds hold the
  // tick since 20261030150000; Remarks in the side menu writes them.
  {
    code: "remarks.write",
    sentence: "Write remarks about children for their parent-teacher meetings.",
    byReach: true,
  },
  // Reach follows responsibility (docs/build-plan.md, decision 6): the whole
  // school for a kind that reaches every child, an in-charge's Classes, a
  // Class teacher's Section, the teaching groups a teacher teaches, the houses,
  // clubs and teams a teacher is in charge of, and one child's parents for
  // anyone whose work reaches the child. Since migration 20261029180000;
  // notices to staff need no tick (notice_audiences()).
  // Written on "Write a notice" (app/[school]/notices/new).
  { code: "notices.send", sentence: "Send notices to parents.", byReach: true },
  // The paperwork pipeline these two belong to was parked on 2 October 2026
  // (#210): the screens are gone and the database grants no one its tables.
  {
    code: "documents.capture",
    sentence: "Upload forms and other documents, and read what Rahat found in them.",
    notBuilt: "Not in Rahat yet.",
  },
  {
    code: "tasks.review",
    sentence: "Review the Tasks queue: doubted readings and forms waiting for a decision.",
    notBuilt: "Not in Rahat yet.",
  },
  // One issue tick for each kind of document, so each school chooses who
  // issues what (audit F-123 and F-062, Harsh's answer of 5 December 2026;
  // migration 20261221230000; docs/documents.md, section 4, "Who issues,
  // school by school"). reports.issue covers a Section's report cards (the
  // documents' core, pull request 11); the others each kind of document
  // issued from the Workspace (pull request 10). The admin holds them all,
  // and the Principal kind all but a relieving letter.
  { code: "reports.issue", sentence: "Prepare and issue report cards." },
  { code: "documents.issue_certificates", sentence: "Issue certificates about a child, such as a transfer certificate." },
  { code: "documents.issue_letters", sentence: "Issue letters about a child or from the school." },
  { code: "documents.issue_circulars", sentence: "Issue the school's circulars." },
  { code: "documents.issue_forms", sentence: "Issue forms, such as a consent form." },
  { code: "documents.issue_other", sentence: "Issue the school's other documents." },
  // A letter about a member of staff who leaves (the leaving plan, L11;
  // docs/leaving.md, "The relieving letter"), made and issued by its holder
  // (audit F-062, migration 20261223160000). Staff, not children, so it is
  // given or taken for the whole school only (staff_abilities_relieving_whole_school).
  {
    code: "documents.issue_relieving",
    sentence: "Make and issue relieving letters to staff who leave.",
    wholeSchool: true,
  },
  // Seeing salaries without recording them (docs/pay.md; audit F-017, Harsh,
  // 5 December 2026: whether the principal sees names and amounts is each
  // school's choice): whoever holds it reads every employee's payslips and
  // each month's list on Salaries, and records nothing. No kind holds it by
  // default; the admin gives it, for the whole school only (migration
  // 20261223070000, staff_abilities_pay_see_whole_school).
  {
    code: "pay.see",
    sentence: "See salaries: every employee's payslips, without recording them.",
    wholeSchool: true,
  },
  // Salaries (docs/pay.md; the owner, 15 November 2026): whoever holds it
  // reads every employee's payslips and records each month, from a sheet or
  // by ticking people paid; everyone else reads only their own. Held by the
  // Accounts kind since migration 20261115220000. Staff, not children, so
  // reach does not apply, and it is given or taken for the whole school only.
  {
    code: "pay.manage",
    sentence: "Look after salaries: see every employee's pay and record each month's.",
    wholeSchool: true,
  },
  // The board's circulars (docs/board-circulars.md; the owner, 31 October
  // 2026): each new CBSE circular in two plain lines, in For your
  // information, and in Waiting for you when it asks the school to act by a
  // date, and on the Board circulars page. Held by the Principal kind and the admin since migration
  // 20261128120000; only in a school whose board is CBSE. The school's, not a
  // Section's, so given or taken for the whole school only.
  {
    code: "circulars.receive",
    sentence: "Receive the board's circulars.",
    wholeSchool: true,
  },
  // Fees (20261222010000): the school's fee plan, what each child owes and
  // the payments with their receipts (20261222100000). The school's, not a
  // Section's, so given or taken for the whole school only, and held only by
  // a kind that reaches every child (staff_kinds_fees_whole_school). It
  // reaches every child's fees once the school's fees module is on, and opens
  // the Fees pages, where a payment is recorded (fees parts 2 and 4).
  {
    code: "fees.manage",
    sentence: "Keep fee schedules, charges and payments.",
    wholeSchool: true,
    everyChild: true,
  },
  // Transport (20261223090000; docs/transport.md): the school's buses and
  // which child boards which. The school's, as fees are, so with the same two
  // limits. It opens the Transport pages once the school's transport module is
  // on (transport part 2).
  {
    code: "transport.manage",
    sentence: "Keep routes, vehicles and which children ride which service.",
    wholeSchool: true,
    everyChild: true,
  },
  // The Library (20261223210000, docs/library.md): the school's books and who
  // has them. The school's, not a Section's, so given or taken for the whole
  // school only (staff_kinds_library_whole_school too). Its records are in the
  // database; "not built" goes with the pull request that brings its pages.
  {
    code: "library.manage",
    sentence: "Keep the library's books and loans.",
    wholeSchool: true,
    everyChild: true,
    notBuilt: "Not in Rahat yet.",
  },
] as const satisfies readonly Permission[];

export type PermissionCode = (typeof PERMISSIONS)[number]["code"];

export const PERMISSION_CODES: readonly PermissionCode[] = PERMISSIONS.map((p) => p.code);

const BY_CODE = new Map<string, Permission>(PERMISSIONS.map((p) => [p.code, p]));

/** The words for Class and Section a sentence is written with. */
export type SentenceTerms = { Class: string; Classes: string; Section: string; Sections: string };

/** A permission's sentence in the school's own words. */
export function permissionSentence(p: Pick<Permission, "sentence">, terms: SentenceTerms): string {
  return p.sentence.replace(/\{(Class|Classes|Section|Sections)\}/g, (_, word: keyof SentenceTerms) => terms[word]);
}

export function permission(code: string): Permission | null {
  return BY_CODE.get(code) ?? null;
}

export function isPermissionCode(code: string): code is PermissionCode {
  return BY_CODE.has(code);
}

/** Whether an ability for this code is given or taken for the whole school only (Permission.wholeSchool). */
export function isWholeSchoolOnly(code: string): boolean {
  const p = BY_CODE.get(code);
  return p !== undefined && "wholeSchool" in p;
}

/** Whether only a kind that reaches every child may hold this code (Permission.everyChild). */
export function needsEveryChild(code: string): boolean {
  const p = BY_CODE.get(code);
  return p !== undefined && "everyChild" in p;
}

/** The codes only the Admin kind may hold. */
export const ADMIN_ONLY_CODES: readonly PermissionCode[] = PERMISSIONS.filter((p) => "adminOnly" in p).map((p) => p.code);

/**
 * Whose records a kind's ticks reach: every child ("school"), or only the
 * children in the person's care ("own"; see Permission.byReach).
 */
export type KindReach = "school" | "own";

/**
 * A default kind: the key the database knows it by, the name a school sees,
 * what it is for, its codes and their reach. The built-in key is also what
 * staff.role is derived from, which the rules not yet rebuilt (a child's
 * whole row, the family, places) still read until the tidy-up
 * (docs/staff-kinds.md, section 7).
 */
export type DefaultKind = {
  key: string;
  /** What staff.role becomes for people on this kind. */
  role: "admin" | "principal" | "teacher" | "office" | "counselor" | "custom";
  name: string;
  description: string;
  codes: readonly PermissionCode[];
  reach: KindReach;
  /**
   * A kind that never signs in to the school's own pages and can hold no
   * permission: on record only, or, a driver and a marshal, signed in to their
   * own bus alone (staff.bus_user_id; docs/transport.md).
   */
  noSignIn?: true;
};

/**
 * Rahat's twelve defaults (the owner, 3 October 2026, #64; "Send notices to
 * parents" added to the Principal, Teacher and Office kinds on 29 October
 * 2026; "Write remarks about children" to the Principal, Teacher and
 * Counsellor kinds on 30 October 2026; "Look after salaries" to the Accounts
 * kind on 15 November 2026; Driver and Marshal as user types of their own on 22
 * December 2026). The database seeds the same rows into
 * every school (seed_default_staff_kinds), and "Back to Rahat's default" on the Kinds
 * screen writes these codes and reach back.
 *
 * The Admin's ticks are set-up and staff only: the admin reads every record
 * of the school by being the admin (the database's schools_i_admin()), a
 * test's marks only once published, and holds every other code but "enter
 * marks" by being the admin too (admin_holds(), #1025, #1051; audit F-028,
 * F-073): children's admissions and records, registers, published marks,
 * notices, report cards, salaries and the work not built yet. No tick could
 * say more.
 */
export const DEFAULT_KINDS: readonly DefaultKind[] = [
  {
    key: "admin",
    role: "admin",
    name: "Admin",
    description: "The school's control centre in Rahat: sets the school up, manages staff and can do any of the school's work. Sees every record.",
    codes: ["setup.manage", "staff.manage"],
    reach: "school",
  },
  {
    key: "principal",
    role: "principal",
    name: "Principal",
    description:
      "Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child's details, family, attendance, published marks and health; takes a Section's attendance and enters and publishes the marks of the groups they teach; receives the board's circulars; an in-charge for their Classes only.",
    // A principal is a teacher with more responsibilities, and some teach
    // (the owner, 27 November 2026; CBSE Affiliation Bye-Laws 9.2.25), so
    // the kind takes registers and keeps the marks of the groups she teaches
    // (migration 20261128000000; groups_i_mark() reaches only those).
    codes: [
      "pupils.details",
      "pupils.family",
      "attendance.mark",
      "attendance.see",
      "marks.enter",
      "marks.see_published",
      "health.see",
      "remarks.write",
      "notices.send",
      "documents.capture",
      "tasks.review",
      "reports.issue",
      // Every kind of document but a relieving letter (migration 20261221230000).
      "documents.issue_certificates",
      "documents.issue_letters",
      "documents.issue_circulars",
      "documents.issue_forms",
      "documents.issue_other",
      // The board's circulars, for the principal, the vice principal and the
      // in-charges (migration 20261128120000).
      "circulars.receive",
    ],
    reach: "school",
  },
  {
    key: "teacher",
    role: "teacher",
    name: "Teacher",
    description:
      "PGT, TGT, PRT, NTT and PET: takes any Section's attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.",
    codes: [
      "pupils.details",
      "pupils.family",
      "attendance.mark",
      "attendance.see",
      "marks.enter",
      "health.see",
      "remarks.write",
      "notices.send",
      "documents.capture",
    ],
    reach: "own",
  },
  {
    key: "counselor",
    role: "counselor",
    name: "Counsellor",
    description:
      "Counsellor and wellness teacher, career counsellor, special educator: every child's details, family, attendance, published marks and health; no marks entry.",
    codes: ["pupils.details", "pupils.family", "attendance.see", "marks.see_published", "health.see", "remarks.write"],
    reach: "school",
  },
  {
    key: "office",
    role: "office",
    name: "Office",
    description:
      "Administrative officer, clerks, admissions and personnel: admits children; every child's details, family, attendance and published marks; no health.",
    codes: [
      "pupils.details",
      "pupils.family",
      "pupils.admit",
      "attendance.see",
      "marks.see_published",
      "notices.send",
      "documents.capture",
      "tasks.review",
    ],
    reach: "school",
  },
  {
    key: "accounts",
    role: "custom",
    name: "Accounts",
    description: "Accountant and fee clerk: looks after salaries, finds any child and, when fees are built, keeps the fee ledger.",
    codes: ["pay.manage", "fees.manage"],
    reach: "school",
  },
  {
    key: "medical",
    role: "custom",
    name: "Medical",
    description: "Nurse and doctor: finds any child, and sees and records every child's health information.",
    codes: ["health.manage"],
    reach: "school",
  },
  {
    key: "library_lab",
    role: "custom",
    name: "Library and laboratory",
    description: "Librarian and laboratory staff: finds any child and, when built, keeps the library.",
    codes: ["library.manage"],
    reach: "school",
  },
  {
    key: "transport",
    role: "custom",
    name: "Transport",
    description: "Transport in-charge: finds any child, and keeps the buses, their routes and stops, and who rides them.",
    codes: ["transport.manage"],
    reach: "school",
  },
  {
    key: "driver",
    role: "custom",
    name: "Driver",
    description:
      "Drives a school bus: signs in to see their own bus of the day, its stops with the times, and which child gets on and off where. Opens nothing else of the school.",
    codes: [],
    reach: "school",
    noSignIn: true,
  },
  {
    key: "marshal",
    role: "custom",
    name: "Marshal",
    description:
      "Bus marshal, conductor and bus attendant, who looks after the children on a school bus: signs in to see their own bus of the day, its stops with the times, and which child gets on and off where. Opens nothing else of the school.",
    codes: [],
    reach: "school",
    noSignIn: true,
  },
  {
    key: "support",
    role: "custom",
    name: "Support, no access",
    description: "Housekeeping, security, estate and other staff who never use Rahat: on the school's record only.",
    codes: [],
    reach: "school",
    noSignIn: true,
  },
];

export const DEFAULT_KIND_KEYS: readonly string[] = DEFAULT_KINDS.map((k) => k.key);

/** One of Rahat's default kinds, by its built-in key. */
export function defaultKind(key: string | null | undefined): DefaultKind | null {
  return DEFAULT_KINDS.find((k) => k.key === key) ?? null;
}

/**
 * The five original kinds (Admin, Principal, Teacher, Counsellor, Office):
 * the defaults that keep their own role word. Since the access rule's tidy-up
 * (20261003230000) a child's records follow the access rule alone; a few
 * older rules still ask the role words (parent sign-ins, consents, editing
 * staff names, #239).
 */
export const ORIGINAL_KIND_KEYS: readonly string[] = DEFAULT_KINDS.filter((k) => k.role !== "custom").map((k) => k.key);

/**
 * Whether a proposed set of codes is one a kind may hold: every code exists,
 * and none is admin-only unless the kind is the Admin kind. Returns the codes
 * cleaned (unique, catalogue order) or the reason.
 */
export function checkKindCodes(
  codes: readonly string[],
  options: { isAdminKind?: boolean } = {},
): { ok: true; codes: PermissionCode[] } | { ok: false; reason: "unknown_code" | "admin_only"; code: string } {
  const seen = new Set<string>();
  for (const code of codes) {
    if (!isPermissionCode(code)) return { ok: false, reason: "unknown_code", code };
    if (!options.isAdminKind && (ADMIN_ONLY_CODES as readonly string[]).includes(code)) {
      return { ok: false, reason: "admin_only", code };
    }
    seen.add(code);
  }
  return { ok: true, codes: PERMISSION_CODES.filter((c) => seen.has(c)) };
}
