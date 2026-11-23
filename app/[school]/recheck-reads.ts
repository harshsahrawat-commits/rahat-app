/**
 * The reads behind the re-check of everything dated (docs/recheck.md,
 * "Everything else dated"; lib/recheck/dated-cards.ts), under the person's
 * own sign-in, for "Waiting for you" and the bell (./waiting.ts) and for the
 * cards' buttons (app/actions/recheck-dated.ts), which work the cards out
 * again before they act:
 *   - their meetings and classes (staff_meetings(), read once per request
 *     in ./calendar/meeting-reads.ts), of which only their own count;
 *   - the tests of the groups they keep the marks of (groups_i_mark()), not
 *     yet held or published, with each group's label and Classes;
 *   - the calendar as it stands and its history (lib/recheck/history-read.ts);
 *   - which of the cards they kept: their own rows of cleared_items, read by
 *     the cards' keys.
 * A failed read throws (readData), so a card is never dropped because a read
 * went wrong.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";
import type { DatedCalendar } from "@/lib/calendar/days";
import { meetingCards, testCards, type MeetingCard, type TestCard, type UpcomingTest } from "@/lib/recheck/dated-cards";
import { readCalendarHistory } from "@/lib/recheck/history-read";
import { readStaffMeetings } from "./calendar/meeting-reads";
import { describeGroups } from "./marks/read";

export type DatedRecheckCards = { meetings: MeetingCard[]; tests: TestCard[] };

const NONE_KEPT: ReadonlySet<string> = new Set();

/** Card keys a read of cleared_items. */
const KEYS_PER_READ = 50;

/** The person's tests not yet held or published, of the groups they keep the marks of. */
export async function readUpcomingTests(actor: Pick<StaffActor, "supabase" | "schoolId">, today: string): Promise<UpcomingTest[]> {
  const { supabase, schoolId } = actor;
  const groupIds = readData(await supabase.rpc("groups_i_mark")) ?? [];
  if (groupIds.length === 0) return [];
  const tests =
    readData(
      await supabase
        .from("assessments")
        .select("id, name, conducted_on, marks_due_on, teaching_group_id, created_at")
        .eq("school_id", schoolId)
        .in("teaching_group_id", groupIds)
        .is("published_at", null)
        .is("archived_at", null)
        .gte("conducted_on", today),
    ) ?? [];
  if (tests.length === 0) return [];
  // A closed group drops out of describeGroups, and its tests with it.
  const groups = await describeGroups(actor, [...new Set(tests.map((t) => t.teaching_group_id))]);
  const groupOf = new Map(groups.map((g) => [g.id, g] as const));
  return tests.flatMap((t) => {
    const g = groupOf.get(t.teaching_group_id);
    if (!g || t.conducted_on === null) return [];
    return [{ testId: t.id, name: t.name, groupLabel: g.label, conductedOn: t.conducted_on, marksDueOn: t.marks_due_on, classLevelIds: g.classLevelIds, addedAt: t.created_at }];
  });
}

/**
 * Which of these cards the person kept: their own rows of cleared_items
 * among the keys, read by key, so the read stays as small as the cards.
 */
export async function readKeptAmong(actor: Pick<StaffActor, "supabase" | "schoolId">, keys: readonly string[]): Promise<Set<string>> {
  const kept = new Set<string>();
  // A few keys a read, so the address never grows too long (as ./information.ts reads its keys).
  for (let i = 0; i < keys.length; i += KEYS_PER_READ) {
    const rows =
      readData(
        await actor.supabase
          .from("cleared_items")
          .select("item_key")
          .eq("school_id", actor.schoolId)
          .in("item_key", keys.slice(i, i + KEYS_PER_READ)),
      ) ?? [];
    for (const r of rows) kept.add(r.item_key);
  }
  return kept;
}

/**
 * The worked-out cards that stand for the person now, those they kept
 * included: "Waiting for you" leaves those out (readKeptAmong), and the
 * buttons find a card kept in another tab, so Keep twice is no error.
 */
export async function readDatedRecheckCards(actor: StaffActor, today: string, calendars: readonly DatedCalendar[], now: Date): Promise<DatedRecheckCards> {
  const [meetings, tests] = await Promise.all([readStaffMeetings(actor), readUpcomingTests(actor, today)]);
  const own = meetings.filter((m) => m.mine);
  // Most people have neither, and then the calendar's history is not read.
  if (own.length === 0 && tests.length === 0) return { meetings: [], tests: [] };
  const history = await readCalendarHistory(actor.supabase, actor.schoolId);
  return {
    meetings: meetingCards(own, history, today, now, NONE_KEPT),
    tests: testCards(tests, calendars, history, today, now, NONE_KEPT),
  };
}
