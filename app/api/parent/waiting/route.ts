import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { childDay, childPlaces } from "@/lib/calendar/parent";
import { familyNotices } from "@/lib/notices/parent-items";
import { toChildHomework, type HomeworkRow } from "@/lib/parent/homework";
import { toChildRemarks, type RemarkMeeting } from "@/lib/parent/remarks";
import { toChildResults, type ResultRow } from "@/lib/parent/results";
import { toFamilyClubRound } from "@/lib/parent/club-choices";
import type { NotReceivedClaim } from "@/lib/waiting/fee-claim-items";
import { clearedName, familyLists, possibleKeys, type FamilyChild } from "@/lib/parent/waiting";
import { familyCalendarNews } from "@/lib/waiting/calendar-items";
import { toChildChanges, type ChildChange } from "@/lib/waiting/child-changes";
import { toChildSubstitutions, type ChildSubstitution } from "@/lib/waiting/substitution-items";
import { toFamilyCollections } from "@/lib/waiting/family-collection-items";
import { toFamilyCertificateRequests, type FamilyCertificateRequest } from "@/lib/documents/family-certificates";
import { toFamilyVisits, type FamilyVisit } from "@/lib/parent/medical-visits";
import { toChildDocuments, type ChildDocumentRow } from "@/lib/parent/documents";
import type { ChildMark } from "@/lib/waiting/child-attendance";
import { INFO_DAYS } from "@/lib/waiting/information";
import type { FamilySchoolUpdates } from "@/lib/waiting/rahat-update-items";
import { familyMeetings, type ParentMeetingRow } from "@/lib/my-calendar/family";
import { familyMe, readFamily } from "@/lib/requests/family";
import { readRequests, type RequestSummary } from "@/lib/requests/read";
import { readToldToFamily, type ToldToFamily } from "@/lib/memory/tellings";
import { parentLeave } from "@/lib/children-leave/rows";
import type { ChildLeave } from "@/lib/children-leave/leave";
import { toChecks, toConfirmation, type Confirmation, type DetailCheck } from "@/lib/parent/confirmation";
import { toRideChanges } from "@/lib/transport/ride-changes";

export const runtime = "nodejs";

// Every parent page asks once as it opens (the bell is on all of them), so
// it is sized like the attendance endpoint's, not like a write's.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/** Keys per read of what was cleared, so a long list never makes an address too long to send. */
const KEYS_PER_READ = 50;

/**
 * GET /api/parent/waiting — the parent's "Waiting for you" and "For your
 * information", for every child they have confirmed, across every school,
 * with each child's mark today (lib/parent/waiting.ts). The bell and every
 * parent page read it; Android and iOS will too.
 *
 * WHOSE CHILDREN: the ones `parent_children_display()` names, as GET
 * /api/parent/children lists them, read through the caller's own client, so
 * row-level security still applies underneath. Their registers come from
 * `parent_child_attendance()`, which carries the confirmation gate and never
 * the teacher's note; the notices the school sent them from
 * `parent_notices()`, which carries the same gate (migration 20261029180000);
 * their shared results from `parent_child_results()`, which carries it too
 * (migration 20261030120000); the remarks shared after each
 * parent-teacher meeting from `parent_child_remarks()`, the same way
 * (migration 20261030130000); and each child's school calendar and the
 * changes to it the admin told families about from `parent_child_calendar()`
 * and `parent_child_calendar_news()`, the same way (migrations
 * 20261030140000 and 20261030160000); each child's move to another
 * Section or new Class teacher from `parent_child_changes()`, the same way
 * (migration 20261101160000); and the substitutions in each child's own
 * Section today, from `parent_child_substitutions()`, the same way, never
 * saying why or who is away (migration 20261209140000; audit F-281); and the documents the school issued for each
 * child and showed the family from `parent_child_documents()`, gated by
 * is_guardian_of() (migration 20261103160000); and the meetings and classes
 * a member of staff invited a child to from `parent_meetings()`, gated like
 * is_guardian_of() (migration 20261107150000); and the family's
 * conversations with the school, read from `requests` under row-level
 * security that shows a family only its own (migration 20261110150000;
 * lib/requests/news.ts says which wait for the family and which are news);
 * and what the school told the family about a note on a child from
 * `notes_told_to_my_family()`, gated by is_guardian_of() (migration
 * 20261111040000), and the pattern lines it told them from
 * `patterns_told_to_my_family()`, gated the same way (migration
 * 20261214070000), read together (a failure of either fails the lists);
 * and each child's leaves from `parent_child_leaves()`,
 * gated by is_guardian_of() (migration 20261122060000), for a leave still
 * waiting for its reason; each payment the family said it made that the
 * school marked not received in the last 30 days, from fee_pay_claims under
 * its own rule (docs/fees.md, part 7);
 * for each child still at the school, whether
 * the family has confirmed his details since they fell due and the school's
 * open asks to check one, from `child_details_confirmation()` and
 * `child_detail_checks()`, gated by is_guardian_of() (migration
 * 20261222185000); each time a child was collected
 * early at reception in those 30 days, or the office said it was a wrong
 * entry, from early_collections under its own rule, which shows a family its
 * own children (docs/early-collection.md); the school's answers to the
 * certificates the family asked for from `parent_child_certificate_requests()`,
 * gated by is_guardian_of() (migration 20261223100000);
 * each child's homework from `parent_child_homework()`, gated by
 * is_guardian_of() (migration 20261223110000), one item for each piece still
 * to be done, which one the family handed in through Rahat is not
 * (`parent_child_handed_in()`, migration 20261224180000); each child's
 * visits to the medical room from
 * `family_medical_visits()`, gated by is_guardian_of() (migration
 * 20261223200000); the clubs the family is asked to choose and the
 * club the child got, from `parent_club_choices()` and `parent_club_places()`
 * (migration 20261223230000), all gated the same way; and each school's
 * new updates in Rahat for everyone or for the families, from
 * `my_rahat_updates()`, which gives them only to a parent who has said yes
 * to a child still at the school (migration 20261224130000; F-285), each
 * saying so when it answers the parent's own feedback
 * (`my_rahat_update_thanks()`, migration 20261224140000; b68).
 *
 * READING IT RECORDS NOTHING ABOUT THE VISIT (audit F-076, the owner, 5
 * December 2026): Rahat keeps no record of when a parent looked, so a
 * parent's items carry no "New" tag and show the day each arrived instead.
 *
 * A failed read is a 502, never empty lists: a parent must not be told
 * nothing waits when Rahat does not know.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(retryAfterSec),
    });
  }

  const { supabase } = session;
  const now = new Date();
  const today = todayInIndia(now);

  const display = await supabase.rpc("parent_children_display");
  if (display.error) return failed(session.user.id, display.error);
  const ids = [...new Set((display.data ?? []).map((row) => row.student_id))];
  const atSchool = new Set((display.data ?? []).filter((row) => row.at_school).map((row) => row.student_id));
  if (ids.length === 0) return json({ ok: true, today, children: [], waiting: [], information: [], meetingsToday: { readAt: now.toISOString(), slots: [] } });

  const students = await supabase
    .from("students")
    .select("id, full_name, school_id")
    .in("id", ids)
    .is("archived_at", null)
    .order("full_name", { ascending: true });
  if (students.error) return failed(session.user.id, students.error);
  const children: FamilyChild[] = (students.data ?? []).map((s) => ({ id: s.id, fullName: s.full_name, schoolId: s.school_id }));
  const schools = [...new Set(children.map((c) => c.schoolId))];

  // Only the days the lists can hold: today and the 30 days of "For your information".
  const first = addDays(today, -(INFO_DAYS - 1));
  const keeping = children.filter((c) => atSchool.has(c.id));
  const schoolsKept = [...new Set(keeping.map((c) => c.schoolId))];
  // Every school they asked something at, one whose only child of theirs was taken off the record included.
  let familySchools: string[] = [];
  const [registers, sent, shared, remarked, calendars, told, changed, substituted, issued, invited, conversations, noted, onLeave, unpaid, confirmations, asked, collected, rides, certified, set, medical, clubsAsked, clubsGiven, released, handedIn, thanks] = await Promise.all([
    Promise.all(children.map((c) => supabase.rpc("parent_child_attendance", { stu: c.id }))),
    supabase.rpc("parent_notices"),
    Promise.all(children.map((c) => supabase.rpc("parent_child_results", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_remarks", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_calendar", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_calendar_news", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_changes", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_substitutions", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_documents", { p_student: c.id }))),
    supabase.rpc("parent_meetings"),
    // Every child of theirs decides whose a conversation is, one taken off the school's record too (#1593).
    readFamily(supabase).then((own) => {
      if (!own.ok) throw own.error;
      familySchools = [...new Set(own.children.map((c) => c.schoolId))];
      return readRequests(supabase, familySchools, familyMe(own.children));
    }).then(
      (list): { data: RequestSummary[]; error: null } => ({ data: list, error: null }),
      (error: unknown) => ({ data: [] as RequestSummary[], error }),
    ),
    Promise.all(schools.map((s) => readToldToFamily(supabase, s))).then(
      (lists): { data: ToldToFamily[]; error: null } => ({ data: lists.flat(), error: null }),
      (error: unknown) => ({ data: [] as ToldToFamily[], error }),
    ),
    Promise.all(children.map((c) => supabase.rpc("parent_child_leaves", { stu: c.id }))),
    // A payment the family said it made that the school did not receive
    // (docs/fees.md, part 7): fee_pay_claims' rule shows a family its own.
    supabase
      .from("fee_pay_claims")
      .select("id, student_id, amount, reference, status_note, status_at")
      .in("student_id", children.map((c) => c.id))
      .eq("status", "not_received")
      .gte("status_at", `${first}T00:00:00+05:30`)
      .order("status_at", { ascending: false })
      .limit(200),
    Promise.all(keeping.map((c) => supabase.rpc("child_details_confirmation", { p_student: c.id }))),
    Promise.all(keeping.map((c) => supabase.rpc("child_detail_checks", { p_student: c.id }))),
    // Each child collected early at reception in the 30 days (docs/early-collection.md): early_collections' rule shows a family its own.
    supabase
      .from("early_collections")
      .select("id, student_id, collected_at, collector_name, collector_relation, id_checked, recorded_by_name, in_error_at")
      .in("student_id", children.map((c) => c.id))
      .gte("collected_on", first)
      .order("collected_at", { ascending: false })
      .limit(200),
    Promise.all(
      schools.map((school) =>
        supabase
          .rpc("bus_rides_changed", { p_school: school, p_since: `${first}T00:00:00+05:30` })
          .in("student_id", children.filter((c) => c.schoolId === school).map((c) => c.id)),
      ),
    ),
    Promise.all(children.map((c) => supabase.rpc("parent_child_certificate_requests", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_homework", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("family_medical_visits", { p_student: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_club_choices", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_club_places", { stu: c.id }))),
    // The new updates in Rahat at each school a child is still at, for everyone or for the families (F-285).
    Promise.all(schoolsKept.map((s) => supabase.rpc("my_rahat_updates", { p_school: s, p_side: "parent" }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_handed_in", { stu: c.id }))),
    // Those that answer this parent's own feedback there (b68; migration 20261224140000).
    Promise.all(schoolsKept.map((s) => supabase.rpc("my_rahat_update_thanks", { p_school: s, p_side: "parent" }))),
  ]);
  const broken = [...registers, sent, ...shared, ...remarked, ...calendars, ...told, ...changed, ...substituted, ...issued, invited, conversations, noted, ...onLeave, unpaid, ...confirmations, ...asked, collected, ...rides, ...certified, ...set, ...medical, ...clubsAsked, ...clubsGiven, ...released, ...handedIn, ...thanks].find((r) => r.error);
  if (broken) return failed(session.user.id, broken.error);

  const marks = new Map<string, ChildMark[]>(
    children.map((c, i) => [
      c.id,
      (registers[i]!.data ?? [])
        .filter((row) => row.day >= first && row.day <= today)
        .map((row) => ({ day: row.day, status: row.status, classLabel: row.class_label, markedAt: row.marked_at })),
    ]),
  );

  const results = new Map<string, ResultRow[]>(children.map((c, i) => [c.id, toChildResults(shared[i]!.data ?? []).tests]));
  const remarks = new Map<string, RemarkMeeting[]>(children.map((c, i) => [c.id, toChildRemarks(remarked[i]!.data ?? []).meetings]));
  const changes = new Map<string, ChildChange[]>(children.map((c, i) => [c.id, toChildChanges(changed[i]!.data ?? [])]));
  const substitutions = new Map<string, ChildSubstitution[]>(children.map((c, i) => [c.id, toChildSubstitutions(substituted[i]!.data ?? [])]));
  const documents = new Map<string, ChildDocumentRow[]>(children.map((c, i) => [c.id, toChildDocuments(issued[i]!.data ?? []).documents]));
  const certificates = new Map<string, FamilyCertificateRequest[]>(children.map((c, i) => [c.id, toFamilyCertificateRequests(certified[i]!.data ?? [])]));
  const toldOf = new Map<string, ToldToFamily[]>(children.map((c) => [c.id, noted.data.filter((t) => t.studentId === c.id)]));
  const leaves = new Map<string, ChildLeave[]>(children.map((c, i) => [c.id, (onLeave[i]!.data ?? []).map(parentLeave)]));
  const homework = new Map<string, HomeworkRow[]>(children.map((c, i) => [c.id, toChildHomework(set[i]!.data ?? [], handedIn[i]!.data ?? [], today).homework]));
  const visits = new Map<string, FamilyVisit[]>(children.map((c, i) => [c.id, toFamilyVisits(medical[i]!.data ?? [])]));
  const feeClaims: NotReceivedClaim[] = (unpaid.data ?? []).map((r) => ({
    id: r.id,
    studentId: r.student_id,
    amount: Number(r.amount),
    reference: r.reference,
    statusNote: r.status_note,
    statusAt: r.status_at ?? "",
  }));
  const details = new Map<string, { confirmation: Confirmation | null; checks: DetailCheck[] }>(
    keeping.map((c, i) => [c.id, { confirmation: toConfirmation(confirmations[i]!.data?.[0] ?? null), checks: toChecks(asked[i]!.data ?? []) }]),
  );

  const collections = toFamilyCollections(collected.data ?? []);
  const busChanges = rides.flatMap((r) => toRideChanges(r.data ?? []));
  // Each school's updates, once for the family, with the family's children still there.
  const updates: FamilySchoolUpdates[] = schoolsKept.map((school, i) => ({
    schoolId: school,
    studentIds: keeping.filter((c) => c.schoolId === school).map((c) => c.id),
    updates: (released[i]!.data ?? []).map((u) => ({
      id: u.id,
      title: u.title,
      words: u.words,
      release: u.release,
      releasedAt: u.released_at,
      thanked: (thanks[i]!.data ?? []).some((t) => t.id === u.id),
    })),
  }));

  const clubRounds = new Map(children.map((c, i) => [c.id, toFamilyClubRound(clubsAsked[i]!.data ?? [])]));
  const clubPlaces = new Map(children.map((c, i) => [c.id, clubsGiven[i]!.data ?? []]));

  // One notice for the family, however many of the children it reached, named in the children's order.
  const notices = familyNotices(sent.data ?? [], new Map(children.map((c) => [c.id, c.fullName])));

  // One meeting or class for the family, however many of the children it invites.
  const meetings = familyMeetings((invited.data ?? []) as ParentMeetingRow[], new Map(children.map((c) => [c.id, c.fullName])));

  // Whether the school is open today for each child, by their Class's
  // calendar, and each calendar change the family was told about, once.
  const calendar = {
    days: new Map(children.map((c, i) => [c.id, childDay(childPlaces(calendars[i]!.data ?? []), today)])),
    news: familyCalendarNews(
      children.flatMap((c, i) =>
        (told[i]!.data ?? []).map((n) => ({ id: n.announcement_id, what: n.what, createdAt: n.created_at, studentId: c.id, schoolId: c.schoolId })),
      ),
      children.map((c) => c.id),
    ),
  };

  // What the parent cleared, among these items only: cleared_items keeps
  // every clear for ever, and row-level security shows each person their own.
  const cleared = new Set<string>();
  const keys = possibleKeys(children, marks, today, notices, results, remarks, calendar.news, changes, documents, meetings, conversations.data, toldOf, substitutions, feeClaims, collections, busChanges, certificates, homework, visits, clubPlaces, updates);
  for (const school of new Set([...schools, ...familySchools])) {
    const own = keys.filter((k) => k.schoolId === school).map((k) => k.key);
    for (let i = 0; i < own.length; i += KEYS_PER_READ) {
      const rows = await supabase
        .from("cleared_items")
        .select("item_key")
        .eq("school_id", school)
        .in("item_key", own.slice(i, i + KEYS_PER_READ));
      if (rows.error) return failed(session.user.id, rows.error);
      for (const r of rows.data ?? []) cleared.add(clearedName(school, r.item_key));
    }
  }

  return json({
    ok: true,
    ...familyLists(children, marks, cleared, today, notices, results, remarks, calendar, changes, documents, meetings, conversations.data, toldOf, leaves, now, substitutions, feeClaims, details, collections, busChanges, certificates, homework, visits, clubRounds, clubPlaces, updates),
  });
}

/** A read failed: never the parent's fault, so the rate slot goes back and the
 *  answer is "couldn't load", never empty lists. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/waiting] read failed:", error);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

/** Every parent response is private and uncacheable — one family's register. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
