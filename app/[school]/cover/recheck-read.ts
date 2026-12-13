/**
 * The cards Rahat raised for the person because the calendar changed under a
 * cover they arrange (docs/recheck.md; table recheck_cards, migration
 * 20261121150000), with each cover put into words for ./recheck-items.ts.
 *
 * Row-level security answers only the cards of covers the person arranges,
 * so the read names nobody, and most people's answer is empty. The cards
 * are worked out again when the calendar changes and hourly on Rahat's
 * clock, not when a cover changes on the Cover page, so a card that the
 * clock would withdraw is left out here as recheck_covers() would withdraw
 * it: a Call off whose cover ended another way or whose period is over, and
 * a Put back whose period has begun, whose teacher is back or no longer
 * teaches the lesson, whose lesson is no longer taught that day, or whose
 * lesson someone now covers or had a cover arranged since. answer_recheck()
 * refuses those too.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";
import { clockInIndia, momentInIndia } from "@/lib/timetable/times";
import { isoWeekday } from "@/lib/timetable/cover-day";
import { inPieces, readGroupLabels } from "./read";
import type { RecheckCardView } from "./recheck-items";

export async function readRecheckCards(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  today: string,
  now: string = clockInIndia(),
  /**
   * For "Waiting for you": the Sections it reminds the person of
   * (sectionsIAmRemindedOf()), asked only once a card is found. A card whose
   * lesson is in none of them is left out: the admin reads every card but is
   * reminded only where nobody else arranges.
   */
  remindedOf?: () => Promise<Set<string>>,
): Promise<RecheckCardView[]> {
  const { supabase, schoolId } = actor;
  const cards =
    readData(
      await supabase
        .from("recheck_cards")
        .select("id, substitution_id, step, on_date, raised_at")
        .eq("school_id", schoolId)
        .eq("state", "open")
        .gte("on_date", today)
        .order("on_date")
        .order("raised_at"),
    ) ?? [];
  if (cards.length === 0) return [];

  const subIds = [...new Set(cards.map((c) => c.substitution_id).filter((id): id is string => id !== null))];
  const subs = (
    await Promise.all(
      inPieces(subIds).map(
        async (ids) =>
          readData(await supabase.from("substitutions").select("id, lesson_id, on_date, staff_id, absence_id, cancelled_at").eq("school_id", schoolId).in("id", ids)) ?? [],
      ),
    )
  ).flat();
  const subOf = new Map(subs.map((s) => [s.id, s] as const));
  const lessonIds = [...new Set(subs.map((s) => s.lesson_id))];
  const backAbsences = [...new Set(cards.flatMap((c) => (c.step === "put_back" ? [subOf.get(c.substitution_id ?? "")?.absence_id] : [])).filter((id): id is string => !!id))];
  const [lessons, others, absences] = await Promise.all([
    Promise.all(
      inPieces(lessonIds).map(
        async (ids) => readData(await supabase.from("lessons").select("id, period_id, teaching_group_id, staff_id, weekday, valid_from, valid_to").eq("school_id", schoolId).in("id", ids)) ?? [],
      ),
    ).then((p) => p.flat()),
    // Every cover on those lessons from today, so a Put back is not offered over one standing now or arranged since.
    Promise.all(
      inPieces(lessonIds).map(
        async (ids) =>
          readData(
            await supabase.from("substitutions").select("id, lesson_id, on_date, confirmed_at, cancelled_at").eq("school_id", schoolId).in("lesson_id", ids).gte("on_date", today),
          ) ?? [],
      ),
    ).then((p) => p.flat()),
    Promise.all(
      inPieces(backAbsences).map(async (ids) => readData(await supabase.from("staff_absences").select("id, staff_id, withdrawn_at").eq("school_id", schoolId).in("id", ids)) ?? []),
    ).then((p) => p.flat()),
  ]);
  const lessonOf = new Map(lessons.map((l) => [l.id, l] as const));
  // Someone covers the lesson now, or a cover was arranged for it after this one was called off: that cover speaks for the
  // lesson (one stands per lesson and day, so one arranged since was confirmed at or after this one was called off).
  const replaced = (s: { id: string; lesson_id: string; on_date: string; cancelled_at: string | null }) =>
    others.some(
      (o) =>
        o.id !== s.id &&
        o.lesson_id === s.lesson_id &&
        o.on_date === s.on_date &&
        (o.cancelled_at === null || (s.cancelled_at !== null && Date.parse(o.confirmed_at) >= Date.parse(s.cancelled_at))),
    );
  // The absence the cover was arranged for still stands, and is that of the teacher the lesson names now, as
  // confirm_cover() asks before cover_teacher_present: the admin can give a lesson not yet taught to another teacher in place.
  const absenceOf = new Map(absences.map((a) => [a.id, a] as const));
  const stillAway = (absenceId: string, teacher: string) => {
    const a = absenceOf.get(absenceId);
    return a !== undefined && a.withdrawn_at === null && a.staff_id === teacher;
  };

  const periodIds = [...new Set(lessons.map((l) => l.period_id))];
  const groupIds = [...new Set(lessons.map((l) => l.teaching_group_id))];
  const peopleIds = [...new Set([...subs.map((s) => s.staff_id), ...lessons.map((l) => l.staff_id)])];
  const [periods, { groups, labels, sectionNames }, people] = await Promise.all([
    Promise.all(
      inPieces(periodIds).map(async (ids) => readData(await supabase.from("timetable_periods").select("id, name, starts_at, ends_at").eq("school_id", schoolId).in("id", ids)) ?? []),
    ).then((p) => p.flat()),
    readGroupLabels(supabase, schoolId, groupIds),
    Promise.all(inPieces(peopleIds).map(async (ids) => readData(await supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId).in("id", ids)) ?? [])).then((p) =>
      p.flat(),
    ),
  ]);
  const periodOf = new Map(periods.map((p) => [p.id, p] as const));
  const nameOf = new Map(people.map((p) => [p.id, p.full_name ?? p.email ?? ""] as const));
  // Whether a bell time on a day has come, to the minute, as the database compares them.
  const reached = (day: string, at: string) => day < today || (day === today && at.slice(0, 5) <= now);
  // Whether the lesson is taught that day, as confirm_cover() asks it: its weekday, within its dates, its group not
  // closed by then. A lesson ended meanwhile cannot be put back.
  const taught = (day: string, l: { weekday: number; valid_from: string; valid_to: string | null; teaching_group_id: string }) => {
    const closedOn = groups.get(l.teaching_group_id)?.closedOn ?? null;
    return isoWeekday(day) === l.weekday && l.valid_from <= day && (l.valid_to === null || day <= l.valid_to) && (closedOn === null || day < closedOn);
  };

  const reminded = remindedOf ? await remindedOf() : null;
  return cards.flatMap((c): RecheckCardView[] => {
    const s = subOf.get(c.substitution_id ?? "");
    const l = s ? lessonOf.get(s.lesson_id) : undefined;
    const p = l ? periodOf.get(l.period_id) : undefined;
    if (!s || !l || !p) return [];
    if (reminded && !(groups.get(l.teaching_group_id)?.sectionIds ?? []).some((id) => reminded.has(id))) return [];
    const step = c.step === "put_back" ? "put_back" : "call_off";
    if (step === "call_off" && (s.cancelled_at !== null || reached(s.on_date, p.ends_at))) return [];
    if (step === "put_back" && (reached(s.on_date, p.starts_at) || !taught(s.on_date, l) || replaced(s) || (s.absence_id !== null && !stillAway(s.absence_id, l.staff_id)))) return [];
    return [
      {
        id: c.id,
        step,
        onDate: c.on_date,
        raisedOn: momentInIndia(c.raised_at)?.slice(0, 10) ?? today,
        substitute: nameOf.get(s.staff_id) ?? "",
        teacher: nameOf.get(l.staff_id) ?? "",
        period: p.name,
        lesson: labels.get(l.teaching_group_id) ?? "",
        sections: (groups.get(l.teaching_group_id)?.sectionIds ?? []).map((id) => sectionNames.get(id) ?? "").filter((n) => n !== "").sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
        teacherLeft: s.absence_id === null,
      },
    ];
  });
}
