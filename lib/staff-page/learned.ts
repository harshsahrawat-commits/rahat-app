/**
 * The nightly checks behind Part B of a staff member's page, "What Rahat has
 * learned" (the memory page plan, task P5; Harsh's decision 4 of 14 December
 * 2026). Fixed code, never a model. It reads her work records only, as
 * staff_patterns_to_check() hands them over (the substitutions she took, the
 * attendance registers she saved, the families' messages she answered), and
 * finds three kinds of line, each with the records that prove it:
 *
 * - usual_substitution: a teaching group she has been the substitute for at
 *   least three times in 120 days ("Usually the substitute for English, 8-B").
 * - register_time: the time of day she usually takes a Section's attendance
 *   register ("Usually takes 8-B's attendance register around 8:10 am").
 * - parent_replies: she usually answers parents' messages the same day.
 *
 * None of them counts lateness or slowness (Harsh, answer 3b (a)): a register
 * time is a time of day, never set beside a bell or a deadline, and the
 * replies line is found only when she does answer the same day, so a slow
 * reply makes no line at all. A line the night's records no longer show is
 * not returned, and staff_patterns_record() ends it.
 */

/** A substitution she took, not called off, before today. */
export type LearnedSubstitution = { id: string; on: string; groupId: string };
/** Her first saved mark of a Section's attendance register on one day, saved that same day. */
export type LearnedRegister = { attendanceId: string; sectionId: string; day: string; at: string };
/** A family's message and when she first answered it. */
export type LearnedReply = { requestId: string; sentAt: string; answeredAt: string };

export type FoundLine = {
  kind: "usual_substitution" | "register_time" | "parent_replies";
  key: string;
  facts: Record<string, unknown>;
  substitution_ids: string[];
  attendance_ids: string[];
  request_ids: string[];
};

/** Substitutions for one teaching group within the 120 days that make it "usual". */
export const USUAL_SUBSTITUTIONS = 3;
/** School days of one Section's attendance register that show a usual time. */
export const REGISTER_DAYS = 10;
/** Of those days, how many must fall within REGISTER_SPREAD_MIN of the usual time. */
export const REGISTER_SHARE = 0.75;
export const REGISTER_SPREAD_MIN = 15;
/** Families' messages she answered, and the share answered the same day, that make the replies line. */
export const REPLIES_AT_LEAST = 5;
export const REPLIES_SAME_DAY_SHARE = 0.8;

/** Minutes after midnight in India (UTC+5:30, no summer time). */
function indiaMinutes(iso: string): number {
  const t = new Date(iso).getTime() + 330 * 60_000;
  const d = new Date(t);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** The India calendar day of a moment. */
export function indiaDay(iso: string): string {
  return new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

function byKey<T>(rows: T[], key: (row: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
  return [...groups].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

function usualSubstitutions(subs: LearnedSubstitution[]): FoundLine[] {
  return byKey(subs, (s) => s.groupId).flatMap(([groupId, rows]) => {
    if (rows.length < USUAL_SUBSTITUTIONS) return [];
    const sorted = [...rows].sort((a, b) => a.on.localeCompare(b.on) || a.id.localeCompare(b.id));
    return [
      {
        kind: "usual_substitution" as const,
        key: `usual_substitution:${groupId}`,
        facts: { groupId, times: sorted.length, firstOn: sorted[0].on, latestOn: sorted[sorted.length - 1].on },
        substitution_ids: sorted.map((s) => s.id),
        attendance_ids: [],
        request_ids: [],
      },
    ];
  });
}

function registerTimes(registers: LearnedRegister[]): FoundLine[] {
  return byKey(registers, (r) => r.sectionId).flatMap(([sectionId, rows]) => {
    if (rows.length < REGISTER_DAYS) return [];
    const minutes = rows.map((r) => indiaMinutes(r.at)).sort((a, b) => a - b);
    const median = minutes[Math.floor((minutes.length - 1) / 2)];
    const near = [...rows]
      .filter((r) => Math.abs(indiaMinutes(r.at) - median) <= REGISTER_SPREAD_MIN)
      .sort((a, b) => a.day.localeCompare(b.day) || a.attendanceId.localeCompare(b.attendanceId));
    if (near.length < Math.ceil(rows.length * REGISTER_SHARE)) return [];
    // The usual time, to the nearest five minutes: a time of day, nothing to measure it against.
    const usual = Math.round(median / 5) * 5;
    return [
      {
        kind: "register_time" as const,
        key: `register_time:${sectionId}`,
        facts: { sectionId, minutes: usual, days: near.length, firstOn: near[0].day, latestOn: near[near.length - 1].day },
        substitution_ids: [],
        attendance_ids: near.map((r) => r.attendanceId),
        request_ids: [],
      },
    ];
  });
}

function sameDayReplies(replies: LearnedReply[]): FoundLine[] {
  if (replies.length < REPLIES_AT_LEAST) return [];
  const sameDay = replies
    .filter((r) => indiaDay(r.answeredAt) === indiaDay(r.sentAt))
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt) || a.requestId.localeCompare(b.requestId));
  if (sameDay.length < Math.ceil(replies.length * REPLIES_SAME_DAY_SHARE)) return [];
  return [
    {
      kind: "parent_replies",
      key: "parent_replies",
      // Only the messages she answered the same day: the line never counts the others.
      facts: { sameDay: sameDay.length, firstOn: indiaDay(sameDay[0].sentAt), latestOn: indiaDay(sameDay[sameDay.length - 1].sentAt) },
      substitution_ids: [],
      attendance_ids: [],
      request_ids: sameDay.map((r) => r.requestId),
    },
  ];
}

/** Every line her records show tonight, in a fixed order, so the same records give the same answer every night. */
export function findStaffLines(records: { substitutions: LearnedSubstitution[]; registers: LearnedRegister[]; replies: LearnedReply[] }): FoundLine[] {
  return [...usualSubstitutions(records.substitutions), ...registerTimes(records.registers), ...sameDayReplies(records.replies)];
}

/**
 * Whether her page shows Part B: up to and including her last day. After it the nightly checks
 * (staff_patterns_to_check(), which keeps staff whose left_on is India's today or later) stop
 * looking at her, so her lines would only grow old. staff-page.integration.test.ts compares the two.
 */
export function showsPartB(leftOn: string | null, today: string): boolean {
  return leftOn === null || leftOn >= today;
}
