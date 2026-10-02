/**
 * Rahat's permission catalogue: the one list, the same for every school, that
 * a kind of staff account is built from (docs/staff-kinds.md, section 3).
 *
 * A KIND is a bundle of these codes with a name and a description. Rahat ships
 * ten default kinds; a school's admin can add its own kind from a plain
 * description, review what Rahat proposes for it, and approve it. What a kind
 * may hold is limited here: the two codes marked adminOnly are never granted
 * to another kind, whatever a description says.
 *
 * "ENFORCED BY" IS HONEST. No page, action or database rule reads a kind's
 * codes yet (#186): can() in ./check.ts is written and tested, and step 5b's
 * rebuilt pages and actions are to call it. Until then what a person can do
 * follows the role word their kind carries (staff.role: the five original
 * kinds keep their own, every other kind derives "custom"), and the database
 * keeps today's rules as the floor until the access rule is rebuilt (#64).
 * So a code says who refuses it today, BY KIND, whatever a kind has ticked;
 * the Kinds screen says so beside every tick (docs/staff-kinds.md, section 3).
 *
 * Pure: no Supabase, no React. The app, the actions, the proposal route and
 * the tests share it, and the database keeps the same codes as text.
 */

/**
 * Who refuses a code today, by kind (never by the tick):
 *   - "both": Rahat's screens and the database keep it to the Admin. Only the
 *     two admin-only codes.
 *   - "database": the database's rules decide who can, by the role word each
 *     kind carries (names and details: every member of staff; health: the
 *     principal and counsellor; records: the five original kinds, since step
 *     5a). Some screens also check the role word.
 *   - "nothing_yet": the feature is not built; the code grants nothing.
 * There is no "app" value: no page or action checks a kind's codes until
 * step 5b wires can() in (#186).
 */
export type EnforcedBy = "database" | "both" | "nothing_yet";

export type Permission = {
  code: string;
  /**
   * One plain sentence, shown to the admin. {Class}, {Classes}, {Section} and
   * {Sections} stand for the school's own words (lib/terms.ts); show it
   * through permissionSentence().
   */
  sentence: string;
  /** Who refuses it today, by kind (see EnforcedBy). */
  enforcedBy: EnforcedBy;
  /** Never granted to any kind but Admin. */
  adminOnly?: true;
  /** The feature this belongs to does not exist yet; the code grants nothing. */
  planned?: true;
};

export const PERMISSIONS = [
  { code: "setup.manage", sentence: "Set up the school: sessions, {Classes}, {Sections}, subjects and settings.", enforcedBy: "both", adminOnly: true },
  { code: "staff.manage", sentence: "Add, change and remove staff, and define kinds of account.", enforcedBy: "both", adminOnly: true },
  { code: "pupils.read_names", sentence: "See every child's name and {Section}, across the school.", enforcedBy: "database" },
  { code: "pupils.read_details", sentence: "See a child's personal details and their parents' contacts.", enforcedBy: "database" },
  { code: "pupils.write_details", sentence: "Correct a child's details; place, move and withdraw children.", enforcedBy: "database" },
  { code: "attendance.own_sections", sentence: "Mark and see attendance for the {Sections} they are responsible for.", enforcedBy: "database" },
  { code: "attendance.all", sentence: "Mark and see attendance for every {Section}.", enforcedBy: "database" },
  { code: "marks.own_groups", sentence: "Enter and see tests and marks for the groups they teach.", enforcedBy: "database" },
  { code: "marks.all", sentence: "Enter and see tests and marks for every group.", enforcedBy: "database" },
  { code: "health.read", sentence: "See children's health information.", enforcedBy: "database" },
  { code: "health.write", sentence: "Record and change children's health information.", enforcedBy: "database" },
  // The paperwork pipeline these two belong to was parked on 2 October 2026
  // (#210): the screens are gone and the database grants no one its tables.
  { code: "documents.capture", sentence: "Upload forms and other documents, and read what Rahat found in them.", enforcedBy: "nothing_yet", planned: true },
  { code: "tasks.review", sentence: "Review the Tasks queue: doubted readings and forms waiting for a decision.", enforcedBy: "nothing_yet", planned: true },
  { code: "reports.issue", sentence: "Prepare and issue report cards and certificates.", enforcedBy: "nothing_yet", planned: true },
  { code: "fees.manage", sentence: "Keep fee schedules, charges and payments.", enforcedBy: "nothing_yet", planned: true },
  { code: "transport.manage", sentence: "Keep routes, vehicles and which children ride which service.", enforcedBy: "nothing_yet", planned: true },
  { code: "library.manage", sentence: "Keep the library's books and loans.", enforcedBy: "nothing_yet", planned: true },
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

/** The codes only the Admin kind may hold. */
export const ADMIN_ONLY_CODES: readonly PermissionCode[] = PERMISSIONS.filter((p) => "adminOnly" in p).map((p) => p.code);

/**
 * A default kind: the key the database knows it by, the name a school sees,
 * what it is for, the designations it usually covers, and its codes. The
 * built-in key is also what staff.role is derived from, so the existing
 * database rules keep working until #64 (docs/staff-kinds.md, section 7).
 */
export type DefaultKind = {
  key: string;
  /** What staff.role becomes for people on this kind. */
  role: "admin" | "principal" | "teacher" | "office" | "counselor" | "custom";
  name: string;
  description: string;
  codes: readonly PermissionCode[];
  /** A kind with no sign-in: on record only. */
  noSignIn?: true;
};

export const DEFAULT_KINDS: readonly DefaultKind[] = [
  {
    key: "admin",
    role: "admin",
    name: "Admin",
    description: "The school's control centre in Rahat: sets the school up and manages staff.",
    codes: PERMISSION_CODES,
  },
  {
    key: "principal",
    role: "principal",
    name: "Principal",
    description: "Principal, Vice Principal, Headmistress and stage in-charges: every child, every record, health read only.",
    codes: [
      "pupils.read_names",
      "pupils.read_details",
      "pupils.write_details",
      "attendance.all",
      "marks.all",
      "health.read",
      "documents.capture",
      "tasks.review",
      "reports.issue",
    ],
  },
  {
    key: "teacher",
    role: "teacher",
    name: "Teacher",
    description: "PGT, TGT, PRT, pre-primary and physical education teachers: their own Sections and groups.",
    codes: ["pupils.read_names", "pupils.read_details", "attendance.own_sections", "marks.own_groups", "documents.capture"],
  },
  {
    key: "counselor",
    role: "counselor",
    name: "Counsellor",
    description: "Counsellor and wellness teacher, career counsellor, special educator: children's details and health, no marks entry.",
    codes: ["pupils.read_names", "pupils.read_details", "health.read", "health.write", "attendance.all"],
  },
  {
    key: "office",
    role: "office",
    name: "Office",
    description: "Administrative officer, clerks, admissions and personnel: children's records, documents and the Tasks queue; no marks, no health.",
    codes: ["pupils.read_names", "pupils.read_details", "pupils.write_details", "attendance.all", "documents.capture", "tasks.review"],
  },
  {
    key: "accounts",
    role: "custom",
    name: "Accounts",
    description: "Accountant and fee clerk: children's names and, when fees are built, the fee ledger.",
    codes: ["pupils.read_names", "fees.manage"],
  },
  {
    key: "medical",
    role: "custom",
    name: "Medical",
    description: "Nurse and doctor: children's names and health information.",
    codes: ["pupils.read_names", "health.read", "health.write"],
  },
  {
    key: "library_lab",
    role: "custom",
    name: "Library and laboratory",
    description: "Librarian and laboratory staff: children's names and, when built, the library.",
    codes: ["pupils.read_names", "library.manage"],
  },
  {
    key: "transport",
    role: "custom",
    name: "Transport",
    description: "Transport in-charge, drivers and conductors: children's names and, when built, routes and who rides them.",
    codes: ["pupils.read_names", "transport.manage"],
  },
  {
    key: "support",
    role: "custom",
    name: "Support, no access",
    description: "Housekeeping, security, estate and other staff who never use Rahat: on the school's record only.",
    codes: [],
    noSignIn: true,
  },
];

export const DEFAULT_KIND_KEYS: readonly string[] = DEFAULT_KINDS.map((k) => k.key);

/**
 * The five original kinds (Admin, Principal, Teacher, Counsellor, Office):
 * the defaults that keep their own role word, the ones the database's
 * has_original_kind() admits. Until step 5b checks a kind's codes (#186),
 * these keep the access Rahat has always given them and every other kind gets
 * what "custom" gets, whatever is ticked; the Kinds screen names them.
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
