/**
 * The public admission form's rules, the pure part (docs/admissions.md,
 * step 3): what the page is given, what the parent fills in, the checks each
 * step makes, the child's age against the Class's rule, and the application
 * as it is sent. The page uses these to say what is missing before moving on;
 * the server route uses checkApplication on whatever arrives; the database
 * (submit_admission_application, migration 20261005160000) checks again and
 * has the last word. An entry Class in a published scheme adds a "Your
 * points" step (step 14; the claims themselves are in ./entry-claims.ts).
 */

import { canonicalizePhone, EMAIL_REGEX, PHONE_REGEX } from "@/lib/contact";
import { isValidISODate } from "@/lib/dates";
import {
  asksLocality,
  checkEntry,
  claimsAsked,
  DETAILS,
  emptyEntryDraft,
  entryLocality,
  groupChoices,
  isClaimed,
  restoreEntryDraft,
  toEntry,
  TYPED,
  type EntryDraft,
  type PublicEntryClass,
  type PublicEntryScheme,
  type SentEntry,
} from "./entry-claims";
import { ageInMonths } from "./settings";

// ─── what the page is given (admission_public_page) ─────────────────────────

export type FormKind = "application" | "waiting_list";
/** Why a Class opens the waiting list: every seat taken (or the school switched it), seats not set yet, or no session taking applications. */
export type WaitReason = "full" | "not_yet" | "closed";

export type AgeRule = { reference_date: string; min_months: number; max_months: number | null; relaxation_days: number };

export type PublicClass = {
  id: string;
  name: string;
  level: number | null;
  form: FormKind;
  reason: WaitReason | null;
  transfer_only: boolean;
  streams: string[] | null;
  age: AgeRule | null;
  /** Nursery, KG or Class I in a published entry-level scheme (step 14): its seats and groups. */
  entry?: PublicEntryClass | null;
  /** The session's scheme, joined on by chosenClass for an entry Class. */
  scheme?: PublicEntryScheme | null;
};

export type PublicSession = {
  id: string;
  name: string;
  taking: boolean;
  note: string | null;
  classes: PublicClass[];
  /** Offered only for its entry-level scheme: only its entry Classes are shown. */
  entry_only?: boolean;
  /** Its published entry-level scheme, as parents see it. */
  entry?: PublicEntryScheme | null;
};

export type PublicPage = {
  school: { name: string; slug: string };
  /** The school's words for Class and Section, as school_settings rows (lib/settings/registry.ts). */
  settings: { key: string; value: unknown }[];
  sessions: PublicSession[];
};

// ─── what the parent fills in ───────────────────────────────────────────────

export const RELATIONS = ["father", "mother", "guardian"] as const;
export type Relation = (typeof RELATIONS)[number];

export const GENDERS = ["girl", "boy", "transgender"] as const;
export type Gender = (typeof GENDERS)[number];

/** The boards a parent picks from; "Other" lets them type one. */
export const BOARDS = ["CBSE", "ICSE / ISC", "State board", "IB", "Cambridge (IGCSE)", "NIOS", "Other"] as const;

export type DraftPerson = { name: string; guardianRelation: string; phone: string; email: string };

export type Draft = {
  sessionId: string;
  classId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: Gender | "";
  people: Record<Relation, DraftPerson>;
  /** The main contact, and whose email signs the family in to Rahat. */
  main: Relation | "";
  signIn: Relation | "";
  address: string;
  locality: string;
  pincode: string;
  firstTime: "yes" | "no" | "";
  previousSchool: string;
  previousBoard: string;
  previousClass: string;
  previousResult: string;
  tcStatus: "issued" | "later" | "";
  latestRecord: string;
  classXBoard: string;
  classXRollNo: string;
  classXMarks: string;
  stream: string;
  transferReason: string;
  apaarId: string;
  apaarDeclined: boolean;
  pen: string;
  penDeclined: boolean;
  aadhaar: string;
  aadhaarDeclined: boolean;
  declared: boolean;
  /** The "Your points" step of an entry-level form. */
  entry: EntryDraft;
};

const NOBODY: DraftPerson = { name: "", guardianRelation: "", phone: "", email: "" };

export function emptyDraft(): Draft {
  return {
    sessionId: "",
    classId: "",
    firstName: "",
    lastName: "",
    dateOfBirth: "",
    gender: "",
    people: { father: { ...NOBODY }, mother: { ...NOBODY }, guardian: { ...NOBODY } },
    main: "",
    signIn: "",
    address: "",
    locality: "",
    pincode: "",
    firstTime: "",
    previousSchool: "",
    previousBoard: "",
    previousClass: "",
    previousResult: "",
    tcStatus: "",
    latestRecord: "",
    classXBoard: "",
    classXRollNo: "",
    classXMarks: "",
    stream: "",
    transferReason: "",
    apaarId: "",
    apaarDeclined: false,
    pen: "",
    penDeclined: false,
    aadhaar: "",
    aadhaarDeclined: false,
    declared: false,
    entry: emptyEntryDraft(),
  };
}

/**
 * A draft read back from the phone's storage, kept only where its shape is
 * right; anything else starts empty. Stored data can be old or edited by hand.
 */
export function restoreDraft(stored: unknown): Draft {
  const draft = emptyDraft();
  if (!stored || typeof stored !== "object") return draft;
  const s = stored as Record<string, unknown>;
  for (const key of Object.keys(draft) as (keyof Draft)[]) {
    if (key === "people" || key === "entry") continue;
    const value = s[key];
    if (typeof value === typeof draft[key]) (draft as Record<string, unknown>)[key] = value;
  }
  const people = s.people;
  if (people && typeof people === "object") {
    for (const relation of RELATIONS) {
      const p = (people as Record<string, unknown>)[relation];
      if (!p || typeof p !== "object") continue;
      for (const field of Object.keys(NOBODY) as (keyof DraftPerson)[]) {
        const v = (p as Record<string, unknown>)[field];
        if (typeof v === "string") draft.people[relation][field] = v;
      }
    }
  }
  draft.entry = restoreEntryDraft(s.entry);
  if (!(GENDERS as readonly string[]).includes(draft.gender)) draft.gender = "";
  if (!(RELATIONS as readonly string[]).includes(draft.main)) draft.main = "";
  if (!(RELATIONS as readonly string[]).includes(draft.signIn)) draft.signIn = "";
  if (!["yes", "no"].includes(draft.firstTime)) draft.firstTime = "";
  if (!["issued", "later"].includes(draft.tcStatus)) draft.tcStatus = "";
  draft.declared = false;
  return draft;
}

// ─── the steps and their checks ─────────────────────────────────────────────

export const STEPS = ["class", "child", "family", "home", "schooling", "points", "documents", "finish"] as const;
export type Step = (typeof STEPS)[number];

/** Whether a Class takes the entry-level form: in a published scheme, with the scheme joined on. */
export const isEntry = (klass: PublicClass | null): klass is PublicClass & { entry: PublicEntryClass; scheme: PublicEntryScheme } =>
  Boolean(klass?.entry && klass.scheme);

/** The steps of the chosen Class's form: "Your points" only for an entry-level form. */
export function stepsFor(klass: PublicClass | null): Step[] {
  return STEPS.filter((s) => s !== "points" || isEntry(klass));
}

/** Each kind of problem a field can have; the page's copy says it in words. */
export type Problem =
  | "required"
  | "choose"
  | "tooLong"
  | "date"
  | "dateFuture"
  | "dateOld"
  | "phone"
  | "email"
  | "pincode"
  | "digits12"
  | "digits11"
  | "personName"
  | "noPerson"
  | "mainNeedsPhone"
  | "signInNeedsEmail"
  | "stream"
  | "declare"
  | "notOpen"
  | "year";

export type Field =
  | "class"
  | "firstName"
  | "lastName"
  | "dateOfBirth"
  | "gender"
  | `${Relation}Name`
  | `${Relation}Relation`
  | `${Relation}Phone`
  | `${Relation}Email`
  | "people"
  | "main"
  | "signIn"
  | "address"
  | "locality"
  | "pincode"
  | "firstTime"
  | "previousSchool"
  | "previousBoard"
  | "previousClass"
  | "previousResult"
  | "tcStatus"
  | "latestRecord"
  | "classXBoard"
  | "classXRollNo"
  | "classXMarks"
  | "stream"
  | "transferReason"
  | "apaarId"
  | "pen"
  | "aadhaar"
  | "declared"
  | "entryLocality"
  | "entryLocalityTyped"
  | "entryGroup"
  | `claim-${string}`;

export type Problems = Partial<Record<Field, Problem>>;

/** The longest each free-text field may be, the same as the database's. */
export const MAX = {
  firstName: 80,
  lastName: 80,
  personName: 120,
  guardianRelation: 40,
  address: 300,
  locality: 100,
  previousSchool: 150,
  previousBoard: 60,
  previousClass: 40,
  previousResult: 200,
  latestRecord: 500,
  classXBoard: 60,
  classXRollNo: 30,
  classXMarks: 100,
  stream: 60,
  transferReason: 300,
} as const;

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
const digits = (s: string) => s.replace(/[\s-]/g, "");

/** The people the parent has named, in the form's order. */
export function namedPeople(draft: Draft): Relation[] {
  return RELATIONS.filter((r) => tidy(draft.people[r].name) !== "");
}

/** The Class the draft is for, in the session it names, with the session's scheme joined on for an entry Class. */
export function chosenClass(page: PublicPage, draft: Draft): { session: PublicSession; klass: PublicClass } | null {
  const session = page.sessions.find((s) => s.id === draft.sessionId);
  const klass = session?.classes.find((c) => c.id === draft.classId);
  if (!session || !klass) return null;
  return { session, klass: klass.entry && session.entry ? { ...klass, scheme: session.entry } : { ...klass, scheme: null } };
}

/** Whether a Class asks for Class X details and a stream (Class XI). */
export const asksClassX = (klass: PublicClass | null) => klass?.level === 11;

function text(problems: Problems, field: Field, value: string, max: number, required: boolean) {
  const v = tidy(value);
  if (!v) {
    if (required) problems[field] = "required";
  } else if (v.length > max) problems[field] = "tooLong";
}

/**
 * The problems on one step, given the chosen Class (for its streams and
 * whether it takes only transferred families) and today's date in India.
 */
export function checkStep(step: Step, draft: Draft, klass: PublicClass | null, today: string): Problems {
  const problems: Problems = {};
  switch (step) {
    case "class":
      if (!klass) problems.class = "choose";
      // Outside the scheme's window the page shows the dates, not the form (the owner, 6 October 2026).
      else if (isEntry(klass) && klass.scheme.stage !== "open") problems.class = "notOpen";
      break;
    case "child": {
      text(problems, "firstName", draft.firstName, MAX.firstName, true);
      text(problems, "lastName", draft.lastName, MAX.lastName, false);
      const dob = draft.dateOfBirth;
      if (!dob) problems.dateOfBirth = "required";
      else if (!isValidISODate(dob)) problems.dateOfBirth = "date";
      else if (dob > today) problems.dateOfBirth = "dateFuture";
      else if (dob < `${Number(today.slice(0, 4)) - 30}${today.slice(4)}`) problems.dateOfBirth = "dateOld";
      if (!draft.gender) problems.gender = "choose";
      break;
    }
    case "family": {
      for (const relation of RELATIONS) {
        const p = draft.people[relation];
        const name = tidy(p.name);
        const phone = p.phone.trim();
        const email = p.email.trim();
        if (!name) {
          if (phone || email || (relation === "guardian" && tidy(p.guardianRelation))) problems[`${relation}Name`] = "personName";
          continue;
        }
        if (name.length > MAX.personName) problems[`${relation}Name`] = "tooLong";
        if (relation === "guardian") text(problems, "guardianRelation", p.guardianRelation, MAX.guardianRelation, true);
        if (phone && !PHONE_REGEX.test(phone)) problems[`${relation}Phone`] = "phone";
        if (email && (!EMAIL_REGEX.test(email) || email.length > 254)) problems[`${relation}Email`] = "email";
      }
      const named = namedPeople(draft);
      if (named.length === 0) {
        problems.people = "noPerson";
        break;
      }
      if (!draft.main || !named.includes(draft.main)) problems.main = "choose";
      else if (!draft.people[draft.main].phone.trim()) problems.main = "mainNeedsPhone";
      if (!draft.signIn || !named.includes(draft.signIn)) problems.signIn = "choose";
      else if (!draft.people[draft.signIn].email.trim()) problems.signIn = "signInNeedsEmail";
      break;
    }
    case "home": {
      text(problems, "address", draft.address, MAX.address, true);
      // An entry-level form asks the locality on "Your points", from the school's list.
      if (!(isEntry(klass) && asksLocality(klass.scheme))) text(problems, "locality", draft.locality, MAX.locality, false);
      const pin = digits(draft.pincode);
      if (!pin) problems.pincode = "required";
      else if (!/^[1-9][0-9]{5}$/.test(pin)) problems.pincode = "pincode";
      break;
    }
    case "schooling": {
      if (!draft.firstTime) problems.firstTime = "choose";
      if (draft.firstTime === "no") {
        text(problems, "previousSchool", draft.previousSchool, MAX.previousSchool, true);
        text(problems, "previousBoard", draft.previousBoard, MAX.previousBoard, false);
        text(problems, "previousClass", draft.previousClass, MAX.previousClass, false);
        text(problems, "previousResult", draft.previousResult, MAX.previousResult, false);
        if (!draft.tcStatus) problems.tcStatus = "choose";
      }
      text(problems, "latestRecord", draft.latestRecord, MAX.latestRecord, false);
      if (asksClassX(klass)) {
        text(problems, "classXBoard", draft.classXBoard, MAX.classXBoard, true);
        text(problems, "classXRollNo", draft.classXRollNo, MAX.classXRollNo, false);
        text(problems, "classXMarks", draft.classXMarks, MAX.classXMarks, false);
        if (klass?.streams?.length) {
          if (!draft.stream) problems.stream = "choose";
          else if (!klass.streams.includes(draft.stream)) problems.stream = "stream";
        } else text(problems, "stream", draft.stream, MAX.stream, false);
      }
      if (klass?.transfer_only) text(problems, "transferReason", draft.transferReason, MAX.transferReason, true);
      break;
    }
    case "points":
      if (isEntry(klass)) checkPoints(problems, draft, klass, today);
      break;
    case "documents":
      // Every document is optional, and a file the bucket wouldn't take is
      // refused as it is chosen (lib/admissions/documents.ts).
      break;
    case "finish": {
      if (draft.apaarId.trim() && !draft.apaarDeclined && !/^[0-9]{12}$/.test(digits(draft.apaarId))) problems.apaarId = "digits12";
      if (draft.pen.trim() && !draft.penDeclined && !/^[0-9]{11}$/.test(digits(draft.pen))) problems.pen = "digits11";
      if (draft.aadhaar.trim() && !draft.aadhaarDeclined && !/^[0-9]{12}$/.test(digits(draft.aadhaar))) problems.aadhaar = "digits12";
      if (!draft.declared) problems.declared = "declare";
      break;
    }
  }
  return problems;
}

/** "Your points": the locality, each claim's details, and the group when the child qualifies for one. */
function checkPoints(problems: Problems, draft: Draft, klass: PublicClass & { entry: PublicEntryClass; scheme: PublicEntryScheme }, today: string) {
  const { scheme, entry: seats } = klass;
  const e = draft.entry;
  if (asksLocality(scheme)) {
    if (e.localityId === TYPED) text(problems, "entryLocalityTyped", e.localityTyped, MAX.locality, true);
    else if (!scheme.localities.some((l) => l.id === e.localityId)) problems.entryLocality = "choose";
  }
  const named = namedPeople(draft);
  for (const { kind, criterion } of claimsAsked(scheme, seats)) {
    if (!isClaimed(e, kind, criterion)) continue;
    for (const d of DETAILS[kind] ?? []) {
      const field: Field = `claim-${kind}-${d.key}`;
      const value = tidy(e.claims[kind]?.details[d.key] ?? "");
      if (d.key === "parent") {
        if (!named.includes(value as Relation)) problems[field] = "choose";
      } else if (d.key === "year") {
        if (!value) problems[field] = "required";
        else if (!/^(19|20)[0-9]{2}$/.test(value) || value > today.slice(0, 4)) problems[field] = "year";
      } else text(problems, field, value, d.max, d.required);
    }
  }
  const open = groupChoices(scheme, seats, e);
  if (open.length > 1 && !(e.group && open.includes(e.group))) problems.entryGroup = "choose";
}

/** The first step with a problem, and its problems; null when the whole form is ready to send. */
export function firstProblem(draft: Draft, klass: PublicClass | null, today: string): { step: Step; problems: Problems } | null {
  for (const step of stepsFor(klass)) {
    const problems = checkStep(step, draft, klass, today);
    if (Object.keys(problems).length > 0) return { step, problems };
  }
  return null;
}

// ─── the child's age ────────────────────────────────────────────────────────

/**
 * The child's age on the Class's reference date, and whether it is outside
 * the rule (from the youngest age up to the oldest, not reached). Null when
 * the Class has no age rule or the date of birth is not a date.
 */
export function ageAgainstRule(dateOfBirth: string, rule: AgeRule | null): { months: number; outside: boolean } | null {
  if (!rule || !isValidISODate(dateOfBirth) || dateOfBirth > rule.reference_date) return null;
  const months = ageInMonths(dateOfBirth, rule.reference_date);
  const outside = months < rule.min_months || (rule.max_months !== null && months >= rule.max_months);
  return { months, outside };
}

// ─── what is sent ───────────────────────────────────────────────────────────

export type ApplicationPerson = {
  relation: Relation;
  guardian_relation: string | null;
  full_name: string;
  phone: string | null;
  email: string | null;
  is_primary: boolean;
  for_sign_in: boolean;
};

/** The application as the route receives it and the database saves it. */
export type Application = {
  session_id: string;
  class_level_id: string;
  first_name: string;
  last_name: string | null;
  date_of_birth: string;
  gender: Gender;
  address: string;
  locality: string | null;
  pincode: string;
  first_time_in_school: boolean;
  previous_school: string | null;
  previous_board: string | null;
  previous_class: string | null;
  previous_result: string | null;
  tc_status: "issued" | "later" | null;
  latest_record: string | null;
  apaar_id: string | null;
  apaar_declined: boolean;
  pen: string | null;
  pen_declined: boolean;
  aadhaar: string | null;
  aadhaar_declined: boolean;
  class_x_board: string | null;
  class_x_roll_no: string | null;
  class_x_marks: string | null;
  stream: string | null;
  transfer_reason: string | null;
  declared: boolean;
  people: ApplicationPerson[];
  /** The group and claims of an entry-level form; null otherwise. */
  entry: SentEntry | null;
};

const orNull = (s: string) => tidy(s) || null;

/** The draft as it is sent: tidied, phones as ten digits, emails in lower case, and only what the Class asks for. */
export function toApplication(draft: Draft, klass: PublicClass): Application {
  const firstTime = draft.firstTime === "yes";
  const classX = asksClassX(klass);
  const identifier = (value: string, declined: boolean) => (declined ? null : digits(value) || null);
  return {
    session_id: draft.sessionId,
    class_level_id: draft.classId,
    first_name: tidy(draft.firstName),
    last_name: orNull(draft.lastName),
    date_of_birth: draft.dateOfBirth,
    gender: draft.gender as Gender,
    address: tidy(draft.address),
    locality: isEntry(klass) && asksLocality(klass.scheme) ? entryLocality(klass.scheme, draft.entry) : orNull(draft.locality),
    pincode: digits(draft.pincode),
    first_time_in_school: firstTime,
    previous_school: firstTime ? null : orNull(draft.previousSchool),
    previous_board: firstTime ? null : orNull(draft.previousBoard),
    previous_class: firstTime ? null : orNull(draft.previousClass),
    previous_result: firstTime ? null : orNull(draft.previousResult),
    tc_status: firstTime || !draft.tcStatus ? null : draft.tcStatus,
    latest_record: orNull(draft.latestRecord),
    apaar_id: identifier(draft.apaarId, draft.apaarDeclined),
    apaar_declined: draft.apaarDeclined,
    pen: identifier(draft.pen, draft.penDeclined),
    pen_declined: draft.penDeclined,
    aadhaar: identifier(draft.aadhaar, draft.aadhaarDeclined),
    aadhaar_declined: draft.aadhaarDeclined,
    class_x_board: classX ? orNull(draft.classXBoard) : null,
    class_x_roll_no: classX ? orNull(draft.classXRollNo) : null,
    class_x_marks: classX ? orNull(draft.classXMarks) : null,
    stream: classX ? orNull(draft.stream) : null,
    transfer_reason: klass.transfer_only ? orNull(draft.transferReason) : null,
    declared: draft.declared,
    people: namedPeople(draft).map((relation) => {
      const p = draft.people[relation];
      const phone = p.phone.trim();
      const email = p.email.trim().toLowerCase();
      return {
        relation,
        guardian_relation: relation === "guardian" ? orNull(p.guardianRelation) : null,
        full_name: tidy(p.name),
        phone: phone ? canonicalizePhone(phone) : null,
        email: email || null,
        is_primary: draft.main === relation,
        for_sign_in: draft.signIn === relation,
      };
    }),
    entry: isEntry(klass) ? toEntry(klass.scheme, klass.entry, draft.entry) : null,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What the server accepts from the open internet: the shape and every rule
 * that does not depend on the Class (the database checks those). Returns the
 * application as given, or null.
 */
export function checkApplication(input: unknown, today: string): Application | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const a = input as Record<string, unknown>;
  const str = (k: string, max: number, required: boolean) => {
    const v = a[k];
    if (v === null || v === undefined) return !required;
    return typeof v === "string" && v === tidy(v) && v.length >= 1 && v.length <= max;
  };
  const bool = (k: string) => typeof a[k] === "boolean";
  const ok =
    typeof a.session_id === "string" &&
    UUID.test(a.session_id) &&
    typeof a.class_level_id === "string" &&
    UUID.test(a.class_level_id) &&
    str("first_name", MAX.firstName, true) &&
    str("last_name", MAX.lastName, false) &&
    typeof a.date_of_birth === "string" &&
    isValidISODate(a.date_of_birth) &&
    a.date_of_birth <= today &&
    typeof a.gender === "string" &&
    (GENDERS as readonly string[]).includes(a.gender) &&
    str("address", MAX.address, true) &&
    str("locality", MAX.locality, false) &&
    typeof a.pincode === "string" &&
    /^[1-9][0-9]{5}$/.test(a.pincode) &&
    bool("first_time_in_school") &&
    str("previous_school", MAX.previousSchool, false) &&
    str("previous_board", MAX.previousBoard, false) &&
    str("previous_class", MAX.previousClass, false) &&
    str("previous_result", MAX.previousResult, false) &&
    (a.tc_status === null || a.tc_status === "issued" || a.tc_status === "later") &&
    a.first_time_in_school === (a.previous_school === null) &&
    str("latest_record", MAX.latestRecord, false) &&
    (a.apaar_id === null || (typeof a.apaar_id === "string" && /^[0-9]{12}$/.test(a.apaar_id))) &&
    (a.pen === null || (typeof a.pen === "string" && /^[0-9]{11}$/.test(a.pen))) &&
    (a.aadhaar === null || (typeof a.aadhaar === "string" && /^[0-9]{12}$/.test(a.aadhaar))) &&
    bool("apaar_declined") &&
    bool("pen_declined") &&
    bool("aadhaar_declined") &&
    !(a.apaar_id !== null && a.apaar_declined) &&
    !(a.pen !== null && a.pen_declined) &&
    !(a.aadhaar !== null && a.aadhaar_declined) &&
    str("class_x_board", MAX.classXBoard, false) &&
    str("class_x_roll_no", MAX.classXRollNo, false) &&
    str("class_x_marks", MAX.classXMarks, false) &&
    str("stream", MAX.stream, false) &&
    str("transfer_reason", MAX.transferReason, false) &&
    a.declared === true &&
    checkPeople(a.people) &&
    (a.entry === null || a.entry === undefined || checkEntry(a.entry));
  return ok ? (a as unknown as Application) : null;
}

function checkPeople(input: unknown): boolean {
  if (!Array.isArray(input) || input.length < 1 || input.length > 3) return false;
  const seen = new Set<string>();
  let primary = 0;
  let signIn = 0;
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return false;
    const p = raw as Record<string, unknown>;
    if (typeof p.relation !== "string" || !(RELATIONS as readonly string[]).includes(p.relation) || seen.has(p.relation)) return false;
    seen.add(p.relation);
    if (typeof p.full_name !== "string" || p.full_name !== tidy(p.full_name) || !p.full_name || p.full_name.length > MAX.personName) return false;
    const guardian = p.relation === "guardian";
    if (guardian !== (typeof p.guardian_relation === "string")) return false;
    if (guardian && (p.guardian_relation !== tidy(p.guardian_relation as string) || !(p.guardian_relation as string) || (p.guardian_relation as string).length > MAX.guardianRelation)) return false;
    if (!guardian && p.guardian_relation !== null) return false;
    if (p.phone !== null && (typeof p.phone !== "string" || !/^[0-9]{10,15}$/.test(p.phone))) return false;
    if (p.email !== null && (typeof p.email !== "string" || !EMAIL_REGEX.test(p.email) || p.email.length > 254)) return false;
    if (typeof p.is_primary !== "boolean" || typeof p.for_sign_in !== "boolean") return false;
    if (p.is_primary) {
      primary += 1;
      if (p.phone === null) return false;
    }
    if (p.for_sign_in) {
      signIn += 1;
      if (p.email === null) return false;
    }
  }
  return primary === 1 && signIn === 1;
}
