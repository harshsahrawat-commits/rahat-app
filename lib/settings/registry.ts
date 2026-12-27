/**
 * The settings a school's admin chooses, in one list (docs/school-architecture.md,
 * part 10, "Settings"): single choices for the whole school, each with a
 * sensible default. More are added here as screens need them.
 *
 * THE DATABASE KEEPS THE SAME LIST. school_setting_is_valid() in migration
 * 20260922180000 refuses an unknown setting or a value outside the allowed
 * ones, so a stored value can never break a page. Adding a setting means
 * adding it here AND re-pouring that function; the RLS suite checks the two
 * agree, value by value.
 *
 * A setting the school has not chosen has no row, and reads as its default.
 * The pass mark has no default on purpose: until the admin sets one, Rahat
 * draws no pass or fail line anywhere (owner's decision, part 9).
 *
 * Quiet hours (migration 20261104120000) are the hours, in Indian time, in
 * which Rahat starts no scheduled work (the Rahat bar plan, answer 3). "to"
 * may fall the next morning; the two are never the same.
 *
 * Requests' two settings (migration 20261110150000, the communication plan's
 * decisions 8 and 13): whom a parent may start a message to ("all_staff", any
 * member of staff on Rahat, or "child_staff", the child's Class teachers and
 * subject teachers and the Principal kind; the office is always open to
 * parents), and how many hours a typed answer is reused for the same
 * audience (0 to 168, 0 meaning never; 36 by default).
 *
 * Cover's three settings (migration 20261115060000, the owner's decision 5a of
 * 15 November 2026, "the school can change these"; docs/timetable.md): at most
 * how many covers Rahat suggests for one person in a day (1 to 8, 2 by
 * default), whether it suggests the principal never or only when nobody else
 * is free ("never" by default), and whether it puts first whoever already
 * teaches the class or whoever covered least this month ("knows_the_class" by
 * default).
 *
 * Late work's step (migration 20261128100000, the owner, 27 November 2026;
 * docs/communication.md, "Late work moves up the line"): how many school days
 * late work waits with whoever has it, then with the one above them, before it
 * moves up again (1 to 5, 1 by default).
 *
 * A long leave's plan (migration 20261209183000, audit F-278; docs/leave.md):
 * a leave of this many days or more gets a plan for her classes (2 to 90, 15
 * by default, which was "longer than two weeks"). It holds at once.
 *
 * A family's days after their child's last day (migration 20261223140000,
 * #1187; Harsh, 2 December 2026): how many days a family still reads a child
 * who has left and writes to the office and the principal about him (0 to
 * 365, 90 by default, which every school had before); their diary goes seven
 * days later.
 *
 * Early collection (migration 20261222210000; audit F-012 c and F-100 c, the
 * owner, 5 December 2026): who may collect a child early at reception, "the
 * parents only", "the parents and the people the family lists" or "the parents
 * and the people the office lists". It has no default on purpose: until the
 * school names who may collect, early collection is off and nobody is recorded
 * as collecting a child (docs/early-collection.md).
 * The progress card's reach (migration 20261224080000, audit F-162): the
 * highest Class, on the usual list, that keeps a progress card in place of
 * tests while the Rahat team has the progress card module on for the school:
 * 0 for UKG (the default, so Nursery to UKG), 1 for Class 1, 2 for Class 2.
 * With the module off it changes nothing.
 *
 * Private visits to the medical room (migration 20261223200000, Harsh, 22
 * December 2026): from which age a child may keep a visit between them and the
 * medical room (10 to 18). It has no default on purpose: until the admin
 * chooses an age, the family is told of every visit.
 *
 * Parent-teacher meeting times (migration 20261224175000; Harsh, 5 December
 * 2026, audit F-286, "parents are expected to show at particular time gaps"):
 * from what time the first families come, how many roll numbers each slot
 * holds and how many minutes each lasts, counted in each Section on its own
 * (lib/calendar/ptm-times.ts). No default: until the admin sets them, a
 * parent-teacher meeting shows no times.
 *
 * How finished homework comes back (migration 20261224180000; the owner, 22
 * December 2026; docs/homework.md): "in_class" on paper, as every school
 * starts, or "online_too", on paper or as photos and PDFs a family hands in
 * through Rahat. Every family has the homework itself in Rahat either way.
 *
 * The bus home (migration 20261224030000, the owner's plan of 22 December
 * 2026; docs/transport.md, "The boarding record"): up to which Class a child
 * gets off the bus only by being handed to a named person (0, only the Classes
 * before Class 1, to 12; Class 5 by default).
 *
 * Pure: no Supabase, no React, so the pages, the actions and the tests share it.
 */

/** The school's word for Class (part 3). */
export const CLASS_WORDS = ["Class", "Grade", "Standard"] as const;
/** The school's word for Section (part 3). */
export const SECTION_WORDS = ["Section", "Division"] as const;

export type ClassWord = (typeof CLASS_WORDS)[number];
export type SectionWord = (typeof SECTION_WORDS)[number];

/** The pass mark is a whole percentage in this range. */
export const PASS_MARK_RANGE = { min: 1, max: 100 } as const;

export const SETTING_KEYS = [
  "term_for_class",
  "term_for_section",
  "pass_mark_percent",
  "quiet_hours",
  "parents_may_message",
  "standing_answer_hours",
  "cover_max_a_day",
  "cover_principal",
  "cover_order",
  "late_work_step_days",
  "staff_notice_days",
  "family_notice_days",
  "leaver_access_days",
  "family_leaver_access_days",
  "long_leave_plan_days",
  "early_collection",
  "private_visits_from_age",
  "progress_card_up_to",
  "ptm_times",
  "homework_hand_in",
  "next_year_sections_way",
  "bus_handover_class",
  "bus_phone",
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** A time of day as "HH:MM", 24-hour. */
const TIME_OF_DAY = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** The school's quiet hours, from one time of day to another (24-hour, Indian time). */
export type QuietHours = { from: string; to: string };

/** Whom a parent may start a message to (decision 13). */
export const PARENTS_MAY_MESSAGE = ["all_staff", "child_staff"] as const;
export type ParentsMayMessage = (typeof PARENTS_MAY_MESSAGE)[number];

/** How long a typed answer is reused, in whole hours; 0 means never (decision 8). */
export const STANDING_ANSWER_HOURS_RANGE = { min: 0, max: 168 } as const;

/** At most how many covers Rahat suggests for one person in a day (decision 5a). */
export const COVER_MAX_A_DAY_RANGE = { min: 1, max: 8 } as const;
/** Whether the principal is offered for a cover: never, or last, only when nobody else is free. */
export const COVER_PRINCIPAL = ["never", "last"] as const;
export type CoverPrincipal = (typeof COVER_PRINCIPAL)[number];
/** Whom Rahat puts first among the free: whoever already teaches the class, or whoever covered least this month. */
export const COVER_ORDER = ["knows_the_class", "fewest_covers"] as const;
export type CoverOrder = (typeof COVER_ORDER)[number];

/** How many school days late work waits at each step before it moves up the line (the owner, 27 November 2026). */
export const LATE_WORK_STEP_DAYS_RANGE = { min: 1, max: 5 } as const;

/**
 * The notice period (docs/leaving-plan.md, Part 1; the owner, 29 November
 * 2026): how many days' notice a member of staff gives, and how many a
 * family gives. A family's is at most 60 days, as far ahead as the office can
 * record a leaving (LEAVING_DAYS_AHEAD, lib/admissions/leaving.ts). Neither
 * refuses a last day: the screens say when one comes with less notice.
 */
export const STAFF_NOTICE_DAYS_RANGE = { min: 0, max: 180 } as const;
export const FAMILY_NOTICE_DAYS_RANGE = { min: 0, max: 60 } as const;
/** How many days after their last day a member of staff still signs in to their own things (the plan's Part 9, from L10). */
export const LEAVER_ACCESS_DAYS_RANGE = { min: 0, max: 14 } as const;
/** How many days after a child's last day his family still reads him (#1187; 90 when the school chose none). */
export const FAMILY_LEAVER_ACCESS_DAYS_RANGE = { min: 0, max: 365 } as const;

/** A leave of this many days or more gets a plan for her classes (audit F-278). */
export const LONG_LEAVE_PLAN_DAYS_RANGE = { min: 2, max: 90 } as const;

/** Up to this Class a child gets off the bus only by being handed to a named person. */
export const BUS_HANDOVER_CLASS_RANGE = { min: 0, max: 12 } as const;

/**
 * Who may collect a child early (audit F-012 c, F-100 c): the parents only, or
 * the parents and the people on a list that the family keeps, or that the
 * office keeps.
 */
export const EARLY_COLLECTION = ["parents_only", "family_list", "office_list"] as const;
export type EarlyCollection = (typeof EARLY_COLLECTION)[number];
/** The highest Class on the usual list that keeps a progress card: UKG (0), Class 1 or Class 2 (audit F-162). */
export const PROGRESS_CARD_UP_TO_RANGE = { min: 0, max: 2 } as const;

/** From which age a child may keep a visit to the medical room from the family, at a school that allows it (Harsh, 22 December 2026). */
export const PRIVATE_VISITS_FROM_AGE_RANGE = { min: 10, max: 18 } as const;
/**
 * Parent-teacher meeting times by roll number (audit F-286): the first slot
 * starts at `from` (24-hour, Indian time), each slot holds `per_slot` roll
 * numbers of a Section and lasts `minutes`.
 */
export type PtmTimes = { from: string; per_slot: number; minutes: number };
export const PTM_PER_SLOT_RANGE = { min: 1, max: 100 } as const;
export const PTM_MINUTES_RANGE = { min: 5, max: 240 } as const;

/** How finished homework comes back: on paper in class, or through Rahat too. */
export const HOMEWORK_HAND_IN = ["in_class", "online_too"] as const;
export type HomeworkHandIn = (typeof HOMEWORK_HAND_IN)[number];

/**
 * How Rahat fills next year's Section lists (c46 + b52): keeping each Section
 * together (3-A to 4-A, F-172 a), or spreading the children by this year's
 * results so each Section has a like share of high, middle and low achievers
 * (the owner, 22 December 2026). Set when the school is onboarded; School
 * set-up has no switch for it.
 */
export const NEXT_YEAR_SECTIONS_WAY = ["keep_together", "spread_by_results"] as const;
export type NextYearSectionsWay = (typeof NEXT_YEAR_SECTIONS_WAY)[number];

/** Settings as the app uses them, defaults filled in. */
export type SchoolSettings = {
  termForClass: ClassWord;
  termForSection: SectionWord;
  /** Null until the admin sets one: no pass line is drawn. */
  passMarkPercent: number | null;
  /** When Rahat starts no scheduled work. */
  quietHours: QuietHours;
  /** Whom a parent may start a message to. */
  parentsMayMessage: ParentsMayMessage;
  /** How many hours a typed answer is reused for the same audience. */
  standingAnswerHours: number;
  /** At most how many covers Rahat suggests for one person in a day. */
  coverMaxADay: number;
  /** Whether Rahat suggests the principal for a cover. */
  coverPrincipal: CoverPrincipal;
  /** Whom Rahat puts first among the free. */
  coverOrder: CoverOrder;
  /** How many school days late work waits at each step before it moves up the line. */
  lateWorkStepDays: number;
  /** How many days' notice a member of staff gives. */
  staffNoticeDays: number;
  /** How many days' notice a family gives. */
  familyNoticeDays: number;
  /** How many days after their last day a member of staff still signs in to their own things. */
  leaverAccessDays: number;
  /** How many days after a child's last day his family still reads him. */
  familyLeaverAccessDays: number;
  /** A leave of this many days or more gets a plan for her classes. */
  longLeavePlanDays: number;
  /** Null until the school names who may collect: early collection is off. */
  earlyCollection: EarlyCollection | null;
  /** From which age a child may keep a visit to the medical room from the family; null until the admin allows it: the family is told of every visit. */
  privateVisitsFromAge: number | null;
  /** The highest Class on the usual list that keeps a progress card, while the module is on: 0 UKG, 1 Class 1, 2 Class 2. */
  progressCardUpTo: number;
  /** When each roll number's families come to a parent-teacher meeting; null until the admin sets it. */
  ptmTimes: PtmTimes | null;
  /** How finished homework comes back. */
  homeworkHandIn: HomeworkHandIn;
  /** How Rahat fills next year's Section lists. */
  nextYearSectionsWay: NextYearSectionsWay;
  /** Up to this Class a child gets off the bus only by being handed to a named person. */
  busHandoverClass: number;
  /** The number a family calls about the school bus, digits only; null until the school gives one. */
  busPhone: string | null;
};

export const DEFAULT_SETTINGS: SchoolSettings = {
  termForClass: "Class",
  termForSection: "Section",
  passMarkPercent: null,
  quietHours: { from: "21:00", to: "06:00" },
  parentsMayMessage: "all_staff",
  standingAnswerHours: 36,
  coverMaxADay: 2,
  coverPrincipal: "never",
  coverOrder: "knows_the_class",
  lateWorkStepDays: 1,
  staffNoticeDays: 30,
  familyNoticeDays: 30,
  leaverAccessDays: 2,
  familyLeaverAccessDays: 90,
  longLeavePlanDays: 15,
  earlyCollection: null,
  privateVisitsFromAge: null,
  progressCardUpTo: 0,
  ptmTimes: null,
  homeworkHandIn: "in_class",
  nextYearSectionsWay: "keep_together",
  busHandoverClass: 5,
  busPhone: null,
};

function isWholePercent(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= PASS_MARK_RANGE.min &&
    value <= PASS_MARK_RANGE.max
  );
}

function isStandingAnswerHours(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= STANDING_ANSWER_HOURS_RANGE.min &&
    value <= STANDING_ANSWER_HOURS_RANGE.max
  );
}

function isCoverMaxADay(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= COVER_MAX_A_DAY_RANGE.min &&
    value <= COVER_MAX_A_DAY_RANGE.max
  );
}

function isLateWorkStepDays(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= LATE_WORK_STEP_DAYS_RANGE.min &&
    value <= LATE_WORK_STEP_DAYS_RANGE.max
  );
}

function isWholeIn(range: { min: number; max: number }, value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= range.min && value <= range.max;
}

/** The plain whole-number settings (the notice period and the days after leaving, a long leave's plan, private visits, the progress card's reach, the bus home), each with its range. */
const NOTICE_RANGES = {
  staff_notice_days: STAFF_NOTICE_DAYS_RANGE,
  family_notice_days: FAMILY_NOTICE_DAYS_RANGE,
  leaver_access_days: LEAVER_ACCESS_DAYS_RANGE,
  family_leaver_access_days: FAMILY_LEAVER_ACCESS_DAYS_RANGE,
  long_leave_plan_days: LONG_LEAVE_PLAN_DAYS_RANGE,
  private_visits_from_age: PRIVATE_VISITS_FROM_AGE_RANGE,
  progress_card_up_to: PROGRESS_CARD_UP_TO_RANGE,
  bus_handover_class: BUS_HANDOVER_CLASS_RANGE,
} as const;
type NoticeKey = keyof typeof NOTICE_RANGES;
const isNoticeKey = (key: string): key is NoticeKey => Object.hasOwn(NOTICE_RANGES, key);

function isQuietHours(value: unknown): value is QuietHours {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 2 || !keys.includes("from") || !keys.includes("to")) return false;
  const { from, to } = value as Record<string, unknown>;
  return (
    typeof from === "string" &&
    typeof to === "string" &&
    TIME_OF_DAY.test(from) &&
    TIME_OF_DAY.test(to) &&
    from !== to
  );
}

function isPtmTimes(value: unknown): value is PtmTimes {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 3 || !keys.includes("from") || !keys.includes("per_slot") || !keys.includes("minutes")) return false;
  const { from, per_slot, minutes } = value as Record<string, unknown>;
  return (
    typeof from === "string" &&
    TIME_OF_DAY.test(from) &&
    isWholeIn(PTM_PER_SLOT_RANGE, per_slot) &&
    isWholeIn(PTM_MINUTES_RANGE, minutes)
  );
}

/**
 * Whether `value` (the stored JSON value) is allowed for the setting `key`.
 * The same rule as school_setting_is_valid() in the database.
 */
export function isValidSettingValue(key: string, value: unknown): boolean {
  switch (key) {
    case "term_for_class":
      return (CLASS_WORDS as readonly unknown[]).includes(value);
    case "term_for_section":
      return (SECTION_WORDS as readonly unknown[]).includes(value);
    case "pass_mark_percent":
      return isWholePercent(value);
    case "quiet_hours":
      return isQuietHours(value);
    case "parents_may_message":
      return (PARENTS_MAY_MESSAGE as readonly unknown[]).includes(value);
    case "standing_answer_hours":
      return isStandingAnswerHours(value);
    case "cover_max_a_day":
      return isCoverMaxADay(value);
    case "cover_principal":
      return (COVER_PRINCIPAL as readonly unknown[]).includes(value);
    case "cover_order":
      return (COVER_ORDER as readonly unknown[]).includes(value);
    case "late_work_step_days":
      return isLateWorkStepDays(value);
    case "staff_notice_days":
    case "family_notice_days":
    case "leaver_access_days":
    case "family_leaver_access_days":
    case "long_leave_plan_days":
    case "private_visits_from_age":
    case "progress_card_up_to":
    case "bus_handover_class":
      return isWholeIn(NOTICE_RANGES[key], value);
    case "early_collection":
      return (EARLY_COLLECTION as readonly unknown[]).includes(value);
    case "ptm_times":
      return isPtmTimes(value);
    case "homework_hand_in":
      return (HOMEWORK_HAND_IN as readonly unknown[]).includes(value);
    case "next_year_sections_way":
      return (NEXT_YEAR_SECTIONS_WAY as readonly unknown[]).includes(value);
    case "bus_phone":
      // As staff.phone holds a number.
      return typeof value === "string" && /^[0-9]{10,15}$/.test(value);
    default:
      return false;
  }
}

/**
 * A school's stored rows as settings. Anything missing reads as its default.
 * A value the database would refuse cannot be stored, but one that somehow
 * is (a later setting's row read by an older build, say) is ignored rather
 * than shown.
 */
export function settingsFromRows(
  rows: readonly { key: string; value: unknown }[],
): SchoolSettings {
  const out: SchoolSettings = { ...DEFAULT_SETTINGS };
  for (const { key, value } of rows) {
    if (!isValidSettingValue(key, value)) continue;
    if (key === "term_for_class") out.termForClass = value as ClassWord;
    else if (key === "term_for_section") out.termForSection = value as SectionWord;
    else if (key === "pass_mark_percent") out.passMarkPercent = value as number;
    else if (key === "quiet_hours") out.quietHours = value as QuietHours;
    else if (key === "parents_may_message") out.parentsMayMessage = value as ParentsMayMessage;
    else if (key === "standing_answer_hours") out.standingAnswerHours = value as number;
    else if (key === "cover_max_a_day") out.coverMaxADay = value as number;
    else if (key === "cover_principal") out.coverPrincipal = value as CoverPrincipal;
    else if (key === "cover_order") out.coverOrder = value as CoverOrder;
    else if (key === "late_work_step_days") out.lateWorkStepDays = value as number;
    else if (key === "staff_notice_days") out.staffNoticeDays = value as number;
    else if (key === "family_notice_days") out.familyNoticeDays = value as number;
    else if (key === "leaver_access_days") out.leaverAccessDays = value as number;
    else if (key === "family_leaver_access_days") out.familyLeaverAccessDays = value as number;
    else if (key === "long_leave_plan_days") out.longLeavePlanDays = value as number;
    else if (key === "early_collection") out.earlyCollection = value as EarlyCollection;
    else if (key === "private_visits_from_age") out.privateVisitsFromAge = value as number;
    else if (key === "progress_card_up_to") out.progressCardUpTo = value as number;
    else if (key === "ptm_times") out.ptmTimes = value as PtmTimes;
    else if (key === "homework_hand_in") out.homeworkHandIn = value as HomeworkHandIn;
    else if (key === "next_year_sections_way") out.nextYearSectionsWay = value as NextYearSectionsWay;
    else if (key === "bus_handover_class") out.busHandoverClass = value as number;
    else if (key === "bus_phone") out.busPhone = value as string;
  }
  return out;
}

export type SettingInput =
  | { ok: true; value: string | number | null }
  | { ok: false; reason: "not_an_option" | "not_a_whole_number" | "out_of_range" };

/**
 * A value typed or chosen on the settings page, checked for `key`. For the
 * pass mark an empty box means "no pass mark" (value null: the row is
 * removed). For the standing-answer hours an empty box means Rahat's default
 * (value null: the row is removed). The caller turns a refusal into words.
 */
export function parseSettingInput(key: SettingKey, raw: string): SettingInput {
  const text = raw.trim();
  if (key === "standing_answer_hours") {
    if (text === "") return { ok: true, value: null };
    if (!/^\d+$/.test(text)) return { ok: false, reason: "not_a_whole_number" };
    const n = Number(text);
    if (!isStandingAnswerHours(n)) return { ok: false, reason: "out_of_range" };
    return { ok: true, value: n };
  }
  if (key === "late_work_step_days") {
    if (text === "") return { ok: true, value: null };
    if (!/^\d+$/.test(text)) return { ok: false, reason: "not_a_whole_number" };
    const n = Number(text);
    if (!isLateWorkStepDays(n)) return { ok: false, reason: "out_of_range" };
    return { ok: true, value: n };
  }
  if (isNoticeKey(key)) {
    // An empty box is Rahat's default (30, 30, 2, 90 or 15 days, no private visits, UKG, or Class 5 off the bus): the row is removed.
    if (text === "") return { ok: true, value: null };
    if (!/^\d+$/.test(text)) return { ok: false, reason: "not_a_whole_number" };
    const n = Number(text);
    if (!isWholeIn(NOTICE_RANGES[key], n)) return { ok: false, reason: "out_of_range" };
    return { ok: true, value: n };
  }
  if (key === "cover_max_a_day") {
    if (text === "") return { ok: true, value: null };
    if (!/^\d+$/.test(text)) return { ok: false, reason: "not_a_whole_number" };
    const n = Number(text);
    if (!isCoverMaxADay(n)) return { ok: false, reason: "out_of_range" };
    return { ok: true, value: n };
  }
  if (key === "early_collection" || key === "bus_phone") {
    // Nothing chosen is "not named yet": the row is removed, and early collection is off or no number is shown.
    if (text === "") return { ok: true, value: null };
    return isValidSettingValue(key, text) ? { ok: true, value: text } : { ok: false, reason: "not_an_option" };
  }
  if (key === "pass_mark_percent") {
    if (text === "") return { ok: true, value: null };
    const cleaned = text.replace(/%$/, "").trim();
    if (!/^\d+$/.test(cleaned)) return { ok: false, reason: "not_a_whole_number" };
    const n = Number(cleaned);
    if (!isWholePercent(n)) return { ok: false, reason: "out_of_range" };
    return { ok: true, value: n };
  }
  return isValidSettingValue(key, text)
    ? { ok: true, value: text }
    : { ok: false, reason: "not_an_option" };
}

export type PtmTimesInput =
  | { ok: true; value: PtmTimes | null }
  | { ok: false; field: "from" | "perSlot" | "minutes"; reason: "missing" | "not_a_time" | "not_a_whole_number" | "out_of_range" };

/**
 * The parent-teacher meeting times typed on the settings page: the first
 * slot's time ("09:00", from the time box), how many roll numbers a slot
 * holds and how many minutes it lasts. All three empty means no times (the
 * row is removed); one left empty is refused on that box.
 */
export function parsePtmTimesInput(raw: { from: string; perSlot: string; minutes: string }): PtmTimesInput {
  const from = String(raw?.from ?? "").trim();
  const perSlot = String(raw?.perSlot ?? "").trim();
  const minutes = String(raw?.minutes ?? "").trim();
  if (from === "" && perSlot === "" && minutes === "") return { ok: true, value: null };
  if (from === "") return { ok: false, field: "from", reason: "missing" };
  if (!TIME_OF_DAY.test(from)) return { ok: false, field: "from", reason: "not_a_time" };
  const whole = (text: string, range: { min: number; max: number }, field: "perSlot" | "minutes"): number | PtmTimesInput => {
    if (text === "") return { ok: false, field, reason: "missing" };
    if (!/^\d+$/.test(text)) return { ok: false, field, reason: "not_a_whole_number" };
    const n = Number(text);
    return isWholeIn(range, n) ? n : { ok: false, field, reason: "out_of_range" };
  };
  const slot = whole(perSlot, PTM_PER_SLOT_RANGE, "perSlot");
  if (typeof slot !== "number") return slot;
  const length = whole(minutes, PTM_MINUTES_RANGE, "minutes");
  if (typeof length !== "number") return length;
  return { ok: true, value: { from, per_slot: slot, minutes: length } };
}
