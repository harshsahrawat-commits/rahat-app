/**
 * The work departments every school starts with (the owner, 20 November 2026;
 * docs/departments.md, "What the owner decided"). A department is a team the admin sets
 * up: Finance, the Office, Medical. A school renames, adds or switches off
 * any of them; these are only where it starts. Every one starts switched off
 * except the Office, which is on from the school's first admin and is never
 * switched off.
 *
 * The database seeds the same list into every school
 * (seed_default_departments in
 * supabase/migrations/20261120220000_departments.sql); a test keeps the two
 * equal. Rahat's own keys are how its routing finds a department whatever the
 * school calls it: a salary question goes to the department keyed "finance",
 * and inside it to whoever holds the job keyed "payslips".
 *
 * Subject departments (the Science department) are not on this list and have
 * no rows: they are whoever teaches the subject today
 * (subject_department_staff in the same migration).
 *
 * Pure: no Supabase, no React.
 */

/** A department Rahat ships: its fixed key, the name it starts with, and what it is for. */
export type PresetDepartment = {
  /** departments.built_in_key: fixed, so a renamed department is still recognised. */
  key: string;
  name: string;
  /** One line the admin reads beside the name. */
  purpose: string;
  /** departments.sort_order: the order the list starts in. */
  sortOrder: number;
};

export const PRESET_DEPARTMENTS: readonly PresetDepartment[] = [
  { key: "office", name: "Office", purpose: "Admissions, certificates and families' questions", sortOrder: 10 },
  { key: "finance", name: "Finance", purpose: "Fees, salaries and payslips", sortOrder: 20 },
  { key: "hr", name: "HR", purpose: "Staff records, joining and leaving", sortOrder: 30 },
  { key: "medical", name: "Medical", purpose: "The sick room and children's health", sortOrder: 40 },
  { key: "sports", name: "Sports", purpose: "Games, sports days and teams", sortOrder: 50 },
  {
    key: "exam_cell",
    name: "Exam cell",
    purpose: "The exam timetable, invigilation, question papers and result sheets",
    sortOrder: 60,
  },
  { key: "transport", name: "Transport", purpose: "Buses, routes and drivers", sortOrder: 70 },
  { key: "library", name: "Library", purpose: "Books and the reading room", sortOrder: 80 },
  { key: "it", name: "IT", purpose: "Computers, the network and sign-ins", sortOrder: 90 },
];

/** The one department that is on from a school's first admin and is never switched off. */
export const OFFICE_KEY = "office";

/** Rahat's named job in Finance for payslips: a salary question goes to its holder first (D6). */
export const PAYSLIPS_JOB_KEY = "payslips";

/**
 * The Office in the middle of a sentence: "the Office" while it keeps
 * Rahat's name, and the name the school gave it otherwise ("Front desk"), so
 * a renamed Office is never called by a name the school no longer uses.
 */
export function officeInWords(name: string | null | undefined): string {
  const preset = PRESET_DEPARTMENTS.find((d) => d.key === OFFICE_KEY)?.name ?? "Office";
  const given = name === null || name === undefined ? "" : `${name}`.trim();
  return given === "" || given === preset ? `the ${preset}` : given;
}

/** The same, starting a sentence: "The Office", or "Front desk". */
export function officeStartingSentence(name: string | null | undefined): string {
  const words = officeInWords(name);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A named job inside a department that Rahat ships: work Rahat can send to whoever holds it. */
export type PresetDepartmentJob = {
  /** The department's built-in key. */
  department: string;
  /** department_jobs.built_in_key. */
  key: string;
  name: string;
};

export const PRESET_DEPARTMENT_JOBS: readonly PresetDepartmentJob[] = [
  { department: "finance", key: "payslips", name: "Payslips" },
];

// ─── the access a department carries (D5) ───────────────────────────────────

/** The access the admin can untick for one person: what Finance, Medical, Transport and Library carry, never the Office's work. */
export const TICKED_ACCESS_CODES = ["pay.manage", "health.manage", "transport.manage", "library.manage"] as const;
export type TickedAccessCode = (typeof TICKED_ACCESS_CODES)[number];
/** The permission codes a department of Rahat's carries for its members. */
export const DEPARTMENT_ACCESS_CODES = [...TICKED_ACCESS_CODES, "pupils.admit"] as const;
export type DepartmentAccessCode = (typeof DEPARTMENT_ACCESS_CODES)[number];

/**
 * The access each of Rahat's own departments carries, by its key, so a
 * renamed one keeps it (the owner, 20 November 2026, decision 5 in
 * docs/departments.md): being in Finance lets a person look after salaries,
 * being in Medical lets them see and record every child's health
 * information, being in Transport lets them look after the buses, and
 * being in Library lets them keep the library (docs/library.md), all
 * for the whole school, while the department is switched
 * on and unless the admin unticks it for that person
 * (department_members.carries_access). Everyone in the Office admits children
 * and records a child leaving, with no tick to take that from one person
 * (Harsh, 26 December 2026; accessHasTick()). Every other department carries
 * none beyond reading its messages. The database keeps the same list
 * (department_access_code() in
 * supabase/migrations/20261226180000_library_in_the_menu_and_its_department.sql);
 * a test keeps the two equal.
 */
export const DEPARTMENT_ACCESS: Readonly<Record<string, DepartmentAccessCode>> = {
  finance: "pay.manage",
  medical: "health.manage",
  transport: "transport.manage",
  library: "library.manage",
  office: "pupils.admit",
};

/** The access a department carries for its members, by its key; null for one that carries none. */
export function departmentAccess(key: string | null | undefined): DepartmentAccessCode | null {
  if (key === null || key === undefined) return null;
  return Object.hasOwn(DEPARTMENT_ACCESS, key) ? DEPARTMENT_ACCESS[key]! : null;
}

/**
 * What a school has to start before a place in Transport or Library lets
 * anyone do its work: Rahat's transport (transport_on()) or Rahat's library
 * (library_on()). Said on the Departments page and by the Rahat bar, in the
 * middle of a sentence; the rest wait for nothing.
 */
export const usesModuleWords = (code: DepartmentAccessCode) => `the school uses Rahat's ${code === "library.manage" ? "library" : "transport"}`;

/**
 * Whether the admin can take a department's access from one person in it, by
 * the tick on their place or on the Staff page: in Finance, Medical, Transport and Library, not in
 * the Office, whose work comes with being in it. To stop someone there, the
 * admin takes them out of the Office.
 */
export function accessHasTick(code: DepartmentAccessCode): code is TickedAccessCode {
  return code !== "pupils.admit";
}

/**
 * What stopping someone's Office work takes besides ending their place: the
 * Office kind of account gives "admit children" by itself, and so may an
 * ability of their own, and neither ends with the place.
 */
export const OFFICE_STOP_TOO = "If their kind of account or an ability of their own gives it too, also take it away on their Staff page, from the day after their place ends.";

/** Said beside a take-away of "admit children" that someone's place in the Office outweighs: on their Staff page and in the Rahat bar. */
export function officeOutweighsWords(office: string): string {
  return `no effect while they are in ${officeInWords(office)}`;
}

/**
 * Why "admit children" is not taken away from someone in the Office, and what
 * stops them instead: said by the Staff page and by the Rahat bar.
 */
export function officeAdmitsWords(person: string, office: string): string {
  const words = officeInWords(office);
  return `${person} is in ${words}, and everyone in ${words} admits children and records a child leaving. To stop them, end their place in ${words} on the Departments page. ${OFFICE_STOP_TOO}`;
}

/** A place in a department, with what decides whether it gives its access on a day. */
export type AccessPlace = {
  /** departments.built_in_key: which access the department carries (departmentAccess()). */
  key: string | null;
  /** departments.is_on: a department that is off gives nothing. */
  isOn: boolean;
  /** department_members.carries_access: unticked by the admin, a place in Finance, Medical, Transport or Library gives nothing; the Office's always gives. */
  carriesAccess: boolean;
} & Omit<MembershipDays, "signsIn">;

/**
 * Whether a place gives a code on a day, as the database's
 * department_gives() reads it for today (migration 20261226120000): a place
 * that carries its access (a place in the Office always does), in a department that is switched on and carries
 * that code, inside the place's days, of someone who has joined the school
 * and not yet left. The Rahat bar asks it before it says there is nothing to
 * take away (#967); a test compares the two on a real database.
 */
export function placeGives(place: AccessPlace, code: string, day: string): boolean {
  return (place.carriesAccess || place.key === OFFICE_KEY) && place.isOn && departmentAccess(place.key) === code && countsOn(place, day);
}

/** Whether an ability is a take-away of the Office's own work, the one kind a place in the Office outweighs. */
export const takesOfficeWork = (ability: { code: string; given: boolean }) => !ability.given && ability.code === departmentAccess(OFFICE_KEY);

/** The name of the Office whose place makes an ability on someone's Staff page do nothing on a day, as that page reads their places; null when none does. */
export function officeOutweighing(
  ability: { code: string; given: boolean },
  places: readonly { valid_from: string; valid_to: string | null; carries_access: boolean; departments: { name: string; built_in_key: string | null; is_on: boolean } }[],
  person: { joined_on: string | null; left_on: string | null },
  day: string,
): string | null {
  if (!takesOfficeWork(ability)) return null;
  const place = places.find((m) =>
    placeGives(
      { key: m.departments.built_in_key, isOn: m.departments.is_on, carriesAccess: m.carries_access, from: m.valid_from, to: m.valid_to, joinedOn: person.joined_on, leftOn: person.left_on },
      ability.code,
      day,
    ),
  );
  return place?.departments.name ?? null;
}

/**
 * Whether a place gives a code on a day or on any later day: the first day
 * from then that it can count (its own first day, the person's joining day)
 * decides, since after it only the last days can stop it. A take-away from a
 * day wins over every later day of it, so the bar offers one for a place in
 * Finance that begins on 1 December (#967).
 */
export function placeGivesOnOrAfter(place: AccessPlace, code: string, day: string): boolean {
  const first = [day, place.from, place.joinedOn ?? place.from].reduce((a, b) => (a > b ? a : b));
  return placeGives(place, code, first);
}

// ─── who is in a department on a day (School set-up › Departments, D2) ──────

/** The longest name and purpose the database takes (departments_name_check, departments_purpose_check). */
export const DEPARTMENT_NAME_MAX = 40;
export const DEPARTMENT_PURPOSE_MAX = 200;
/** The longest name of a named job (department_jobs_name_check). */
export const DEPARTMENT_JOB_MAX = 40;

/** One membership, with what the never-empty rule reads about the person. */
export type MembershipDays = {
  /** department_members.valid_from and valid_to: the membership's first and last day, both included. */
  from: string;
  to: string | null;
  /** The person's joining day and last day at the school (staff.joined_on, staff.left_on). */
  joinedOn: string | null;
  leftOn: string | null;
  /**
   * Whether the person's kind of account signs in (staff_kinds.no_sign_in is
   * false). Only someone who can sign in keeps a department staffed (#901,
   * migration 20261121180000): a department whose only member is a driver
   * has nobody to read its work.
   */
  signsIn: boolean;
};

/** The day after a YYYY-MM-DD. */
function nextDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/**
 * Whether the person is in the department on a day, by the dates the
 * database reads (department_first_empty_day, migration 20261120220000):
 * inside the membership, from their joining day (or the membership's first
 * day when no joining day is recorded), and up to their last day at the
 * school. Whether they can sign in is staffsOn's question, not this one: a
 * named job is still held by a member who cannot sign in.
 */
export function countsOn(m: Omit<MembershipDays, "signsIn">, day: string): boolean {
  return (
    m.from <= day &&
    (m.joinedOn ?? m.from) <= day &&
    (m.to === null || m.to >= day) &&
    (m.leftOn === null || m.leftOn >= day)
  );
}

/**
 * Whether the person keeps the department staffed on a day, as the
 * never-empty rule reads it: in it that day (countsOn), on a kind of account
 * that signs in (#901, migration 20261121180000).
 */
export function staffsOn(m: MembershipDays, day: string): boolean {
  return m.signsIn && countsOn(m, day);
}

/**
 * The first day from `today` on which nobody who can sign in is in the
 * department; null when it is covered for good. The same walk as the
 * database's department_first_empty_day(), so the page can say before a
 * press what the database would answer: Switch on stays off until it is null.
 */
export function firstEmptyDay(members: readonly MembershipDays[], today: string): string | null {
  let day = today;
  for (let i = 0; i <= members.length; i += 1) {
    let until: string | null | undefined;
    for (const m of members) {
      if (!staffsOn(m, day)) continue;
      const last = m.to === null ? m.leftOn : m.leftOn === null ? m.to : m.to < m.leftOn ? m.to : m.leftOn;
      if (last === null) return null;
      if (until === undefined || (until !== null && last > until)) until = last;
    }
    if (until === undefined || until === null) return day;
    day = nextDay(until);
  }
  return day;
}

// ─── the head, with days of their own (20261121120000) ──────────────────────

/** A place's headship as the database keeps it (department_members.is_head, head_from, head_to). */
export type HeadshipRecord = {
  /** The place's own last day (valid_to): no headship runs beyond it. */
  to: string | null;
  isHead: boolean;
  headFrom: string | null;
  headTo: string | null;
};

/** The days a place is its department's head, both included; null when it holds no day of headship. */
export function headDays(m: HeadshipRecord): { from: string; to: string | null } | null {
  if (!m.isHead || m.headFrom === null) return null;
  const ends = [m.headTo, m.to].filter((d): d is string => d !== null);
  const to = ends.length > 0 ? ends.reduce((a, b) => (a < b ? a : b)) : null;
  if (to !== null && to < m.headFrom) return null;
  return { from: m.headFrom, to };
}

/**
 * Where a place's headship stands on a day: "now" when the member is head
 * that day, "later" when it is still to begin, "ended" when it is over, and
 * null when the place holds no headship.
 */
export function headshipOn(m: HeadshipRecord, day: string): "now" | "later" | "ended" | null {
  const days = headDays(m);
  if (days === null) return null;
  if (days.from > day) return "later";
  if (days.to !== null && days.to < day) return "ended";
  return "now";
}

// ─── who holds what on a day (School set-up › Departments) ─────────────────

/** A named job held by a place (department_member_jobs), with the place's days and the holder's name. */
export type HeldJob = { jobId: string; name: string; place: Omit<MembershipDays, "signsIn"> };

/**
 * Who holds each named job on a day, by name, in order: only those whose
 * place counts that day (countsOn). A place that ends keeps its rows in
 * department_member_jobs, as the record of who held what, so a holder whose
 * place has ended, or has not begun, is left out here: the job reads
 * "nobody holds it" rather than naming someone who can no longer do it.
 */
export function jobHoldersOn(held: readonly HeldJob[], day: string): Map<string, string[]> {
  const holders = new Map<string, string[]>();
  for (const h of held) {
    if (!countsOn(h.place, day)) continue;
    holders.set(h.jobId, [...(holders.get(h.jobId) ?? []), h.name]);
  }
  for (const names of holders.values()) names.sort((a, b) => a.localeCompare(b));
  return holders;
}

/** One row of subject_department_staff(): a person in a subject's department, and whether they are its head. */
export type SubjectDepartmentRow = { subjectId: string; name: string; isHead: boolean };

/**
 * Each subject department's heads and the others who teach it, by name, in
 * order. A subject may have more than one Head of department (the Staff
 * page gives the responsibility to each), and every one is shown; a head
 * who also teaches it is named once, as head.
 */
export function subjectDepartments(rows: readonly SubjectDepartmentRow[]): Map<string, { heads: string[]; members: string[] }> {
  const bySubject = new Map<string, { heads: string[]; members: string[] }>();
  for (const r of rows) {
    const entry = bySubject.get(r.subjectId) ?? { heads: [], members: [] };
    (r.isHead ? entry.heads : entry.members).push(r.name);
    bySubject.set(r.subjectId, entry);
  }
  for (const e of bySubject.values()) {
    e.heads.sort((a, b) => a.localeCompare(b));
    e.members.sort((a, b) => a.localeCompare(b));
  }
  return bySubject;
}
