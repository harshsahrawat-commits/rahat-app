/**
 * The admin's attendance rules, as School set-up checks and proposes them
 * (docs/attendance-rules.md; the owner's answers of 22 November 2026; F4 of
 * docs/school-configuration-model.md). The database checks the same again in
 * save_attendance_rule() (migration 20261122100000); this is what lets the
 * form say what is wrong before a round trip, and it is where the proposals
 * come from.
 *
 * TWO KINDS OF RULE for a Class in a school year, at most one of each: the
 * board's, and the school's own. Any line from 1 to 100 saves. A board's rule
 * informs and is never enforced (audit F-158, Harsh, 5 December 2026: "I
 * don't want Rahat to enforce a rule ... Rahat should only make the school
 * aware"), so boardGap() says where a line is below the board's, and nothing
 * refuses it.
 *
 * PROPOSALS, NEVER SWITCHED ON. For a school whose board says CBSE, the
 * Classes numbered 10 and 12 get CBSE's rule proposed: 75%, counted up to the
 * 1 January inside the school year (CBSE's circular of 4 August 2025). A rule
 * of last school year is proposed again for the new one, its day moved to the
 * same day of the new year. Both only fill the form: the admin presses Save
 * (F4: the text "CBSE" alone activates nothing).
 *
 * Pure: no Supabase, no React.
 */

import type { RuleKind } from "./count";

/** The Classes that sit a Board exam: Classes 10 and 12. */
export const BOARD_EXAM_LEVELS: readonly number[] = [10, 12];
/** CBSE's least attendance for those Classes; a line under it is pointed out, never refused. */
export const BOARD_FLOOR = 75;
/** "Close" when a rule names none. */
export const CLOSE_DAYS_USUAL = 5;
export const CLOSE_DAYS_MOST = 60;
export const SOURCE_MOST = 200;

/** CBSE's rule for Classes 10 and 12 (circular of 4 August 2025). */
export const CBSE_RULE = {
  minPercent: 75,
  /** Counted up to 1 January: month and day. */
  countedUntil: "01-01",
  source: "CBSE circular of 4 August 2025",
} as const;

/** Whether the school's board, as the admin typed it on Settings, is CBSE. */
export function isCbse(board: string | null | undefined): boolean {
  return typeof board === "string" && /\bCBSE\b|central board of secondary education/i.test(board);
}

/** Whether a Class sits a Board exam, by its number (never its name). */
export function sitsBoardExam(standardLevel: number | null): boolean {
  return standardLevel !== null && BOARD_EXAM_LEVELS.includes(standardLevel);
}

/** The first day inside the school year that falls on this month and day ("01-01"), or null. */
export function sameDayIn(monthDay: string, session: { startsOn: string; endsOn: string }): string | null {
  const first = Number(session.startsOn.slice(0, 4));
  const last = Number(session.endsOn.slice(0, 4));
  for (let y = first; y <= last; y += 1) {
    const day = `${String(y).padStart(4, "0")}-${monthDay}`;
    // 29 February only in a leap year.
    if (monthDay === "02-29" && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) continue;
    if (day >= session.startsOn && day <= session.endsOn) return day;
  }
  return null;
}

/** A rule as the form holds it, in the boxes' own words. */
export type RuleDraft = {
  minPercent: string;
  /** yyyy-mm-dd, or empty for the school year's last day. */
  countedUntil: string;
  closeDays: string;
  source: string;
};

export const EMPTY_DRAFT: RuleDraft = { minPercent: "", countedUntil: "", closeDays: String(CLOSE_DAYS_USUAL), source: "" };

/** CBSE's rule, proposed for a Class numbered 10 or 12 at a CBSE school; null otherwise. */
export function cbseProposal(
  standardLevel: number | null,
  board: string | null,
  session: { startsOn: string; endsOn: string },
): RuleDraft | null {
  if (!isCbse(board) || !sitsBoardExam(standardLevel)) return null;
  return {
    minPercent: String(CBSE_RULE.minPercent),
    countedUntil: sameDayIn(CBSE_RULE.countedUntil, session) ?? "",
    closeDays: String(CLOSE_DAYS_USUAL),
    source: CBSE_RULE.source,
  };
}

/** Last school year's rule, proposed again for this one, its day moved to the same day of this year. */
export function carriedProposal(
  before: { minPercent: number; countedUntil: string | null; closeDays: number; source: string | null },
  session: { startsOn: string; endsOn: string },
): RuleDraft {
  return {
    minPercent: String(before.minPercent),
    countedUntil: before.countedUntil ? (sameDayIn(before.countedUntil.slice(5), session) ?? "") : "",
    closeDays: String(before.closeDays),
    source: before.source ?? "",
  };
}

export type CheckedRule =
  | {
      ok: true;
      rule: { setBy: RuleKind; minPercent: number; countedUntil: string | null; closeDays: number; source: string | null };
    }
  | {
      ok: false;
      reason:
        | "kind"
        | "percent_missing"
        | "percent_wrong"
        | "until_wrong"
        | "until_outside"
        | "close_wrong"
        | "source_too_long";
      field: "value" | "endsOn" | "capacity" | "description" | null;
    };

const WHOLE = /^\d{1,3}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day written yyyy-mm-dd: 30 February is not one. */
function isRealDay(text: string): boolean {
  if (!DAY.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

/**
 * Checks a rule as typed, for a school year. A line below the board's is not
 * a mistake (audit F-158): boardGap() points it out after it is saved.
 */
export function checkRule(
  setBy: unknown,
  draft: RuleDraft,
  context: { session: { startsOn: string; endsOn: string } },
): CheckedRule {
  if (setBy !== "board" && setBy !== "school") return { ok: false, reason: "kind", field: null };
  const percentText = String(draft?.minPercent ?? "").trim();
  if (percentText === "") return { ok: false, reason: "percent_missing", field: "value" };
  if (!WHOLE.test(percentText)) return { ok: false, reason: "percent_wrong", field: "value" };
  const minPercent = Number(percentText);
  if (minPercent < 1 || minPercent > 100) return { ok: false, reason: "percent_wrong", field: "value" };

  const untilText = String(draft?.countedUntil ?? "").trim();
  if (untilText !== "" && !isRealDay(untilText)) {
    return { ok: false, reason: "until_wrong", field: "endsOn" };
  }
  if (untilText !== "" && (untilText < context.session.startsOn || untilText > context.session.endsOn)) {
    return { ok: false, reason: "until_outside", field: "endsOn" };
  }

  const closeText = String(draft?.closeDays ?? "").trim();
  const closeDays = closeText === "" ? CLOSE_DAYS_USUAL : WHOLE.test(closeText) ? Number(closeText) : NaN;
  if (!Number.isInteger(closeDays) || closeDays < 0 || closeDays > CLOSE_DAYS_MOST) {
    return { ok: false, reason: "close_wrong", field: "capacity" };
  }

  const source = String(draft?.source ?? "").trim().replace(/\s+/g, " ");
  if (source.length > SOURCE_MOST) return { ok: false, reason: "source_too_long", field: "description" };

  return {
    ok: true,
    rule: { setBy, minPercent, countedUntil: untilText === "" ? null : untilText, closeDays, source: source === "" ? null : source },
  };
}

/** Where a saved line is below its board's: what School set-up says beside it. */
export type BoardGap =
  /** CBSE asks for 75% in Classes 10 and 12, and this line is lower. */
  | { kind: "board_asks"; boardName: "CBSE"; percent: number; level: number }
  /** The school's own line is lower than the board's line recorded for the same Class. */
  | { kind: "below_board_rule"; percent: number };

/**
 * Whether a saved line is below its board's, and how (audit F-158: Rahat
 * makes the school aware, "Here's how you might be deviating", and never
 * refuses). Rahat knows CBSE's own line for Classes 10 and 12; for any other
 * board, or any other Class, it compares a school's own line with the
 * board's line the admin recorded beside it. Null when the line is at or
 * above the board's.
 */
export function boardGap(rule: {
  setBy: RuleKind;
  minPercent: number;
  /** The Class's number. */
  standardLevel: number | null;
  /** The school's board, as the admin typed it on Settings. */
  board: string | null;
  /** The board's line recorded for the same Class this school year, if any. */
  boardPercent: number | null;
}): BoardGap | null {
  const cbse = isCbse(rule.board) && sitsBoardExam(rule.standardLevel) ? CBSE_RULE.minPercent : null;
  const recorded = rule.setBy === "school" ? rule.boardPercent : null;
  // The higher of the two lines is named, so the admin hears of the wider gap:
  // a board line she recorded at 80% is named before CBSE's 75%.
  if (recorded !== null && rule.minPercent < recorded && (cbse === null || recorded > cbse)) {
    return { kind: "below_board_rule", percent: recorded };
  }
  if (cbse !== null && rule.minPercent < cbse) {
    return { kind: "board_asks", boardName: "CBSE", percent: cbse, level: rule.standardLevel as number };
  }
  if (recorded !== null && rule.minPercent < recorded) {
    return { kind: "below_board_rule", percent: recorded };
  }
  return null;
}

/**
 * One Class's two lines beside its board's, as the rules page shows them
 * (audit F-158, check 2): the board's own line against CBSE's, and the
 * school's own line against the higher of CBSE's and the board's line
 * recorded beside it. Null for a line not saved or at or above the board's.
 */
export function classBoardGaps(c: {
  standardLevel: number | null;
  board: string | null;
  boardRule: { min_percent: number } | null;
  schoolRule: { min_percent: number } | null;
}): { board: BoardGap | null; school: BoardGap | null } {
  const gap = (setBy: RuleKind, r: { min_percent: number } | null) =>
    r
      ? boardGap({ setBy, minPercent: r.min_percent, standardLevel: c.standardLevel, board: c.board, boardPercent: c.boardRule?.min_percent ?? null })
      : null;
  return { board: gap("board", c.boardRule), school: gap("school", c.schoolRule) };
}
