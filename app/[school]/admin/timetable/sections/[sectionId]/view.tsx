import Link from "next/link";
import { notFound } from "next/navigation";
import { PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { sectionLabel } from "@/lib/school/labels";
import { isUuid } from "@/lib/school/sessions";
import { schoolBySlug } from "@/lib/supabase/access";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { groupIsMine } from "@/lib/timetable/holder";
import { changeDay, showsSaturday, standingFrom, teachersOn } from "@/lib/timetable/week";
import { schoolWords } from "../../../school-words";
import { readTeachableStaff } from "../../../structure-reads";
import { todayInIndia } from "../../../subjects/logic";
import { readAssignments } from "../../../teaching/read";
import { timetableCopy } from "../../copy";
import { readAdminStaffIds, readLessons, readPeriods, readSaturdayRows, readSessionDates, readStaffNames, saturdaysOf } from "../../read";
import SectionWeek, { type GroupOption } from "./SectionWeek";

// One Section's week (docs/timetable.md): the session's periods down and
// Monday to Saturday across, each box holding the lessons that stand from
// the day a change would start (today while the session runs). Choosing a
// box sets its lesson in the client component. A Section that is not this
// school's, or no longer exists, is "not found".
export async function readSection(slug: string, sectionId: string) {
  const found = await schoolBySlug(slug);
  if (!found || !isUuid(sectionId)) return null;
  const supabase = await createClient();
  const section = readData(
    await supabase
      .from("sections")
      .select("id, name, session_id, class_level_id")
      .eq("school_id", found.id)
      .eq("id", sectionId)
      .maybeSingle(),
  );
  if (!section) return null;
  const klass = readData(
    await supabase
      .from("class_levels")
      .select("name, short_name")
      .eq("school_id", found.id)
      .eq("id", section.class_level_id)
      .maybeSingle(),
  );
  if (!klass) return null;
  return { ...section, label: sectionLabel({ name: klass.name, shortName: klass.short_name }, section.name) };
}

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

/**
 * The body of a Section's week, for the admin's page here and the Timetable
 * in Charge's own (app/[school]/timetable/sections/[sectionId]), which
 * checks first that the Section is theirs. `timetableHref` is where its
 * Timetable page is; `teachingHref` is null for the Timetable in Charge, who
 * does not set Who teaches what.
 */
export async function SectionWeekView({
  found,
  section,
  timetableHref,
  teachingHref,
  mine,
}: {
  found: { id: string; slug: string };
  section: NonNullable<Awaited<ReturnType<typeof readSection>>>;
  timetableHref: string;
  teachingHref: string | null;
  /** The Timetable in Charge's Sections: a group that also draws from another Class stays the admin's. Absent for the admin. */
  mine?: ReadonlySet<string>;
}) {
  const { terms } = await schoolWords(found.id);
  const copy = timetableCopy(terms);
  const supabase = await createClient();
  const sessionId = section.session_id;

  const [dates, periods, roomsRes, groupSectionsRes, staff, admins, names, saturdayRows, assignments] = await Promise.all([
    readSessionDates(supabase, found.id, sessionId),
    readPeriods(supabase, found.id, sessionId),
    supabase.from("rooms").select("id, name").eq("school_id", found.id).order("name"),
    supabase.from("teaching_group_sections").select("teaching_group_id").eq("school_id", found.id).eq("section_id", section.id),
    readTeachableStaff(supabase, found.id),
    readAdminStaffIds(supabase, found.id),
    readStaffNames(supabase, found.id),
    readSaturdayRows(supabase, found.id, sessionId),
    readAssignments(supabase, found.id),
  ]);
  if (!dates) notFound();
  const rooms = (readData(roomsRes) ?? []).map((r) => ({ id: r.id, name: r.name }));
  const groupIds = [...new Set((readData(groupSectionsRes) ?? []).map((g) => g.teaching_group_id))];

  const today = todayInIndia();
  const day = changeDay(today, dates);
  const shownOn = day ?? dates.endsOn;

  // For the Timetable in Charge, every Section each group draws from, to tell a group shared with another Class.
  const drawnBy = new Map<string, string[]>();
  if (mine && groupIds.length > 0) {
    const all = readData(await supabase.from("teaching_group_sections").select("teaching_group_id, section_id").eq("school_id", found.id).in("teaching_group_id", groupIds)) ?? [];
    for (const g of all) drawnBy.set(g.teaching_group_id, [...(drawnBy.get(g.teaching_group_id) ?? []), g.section_id]);
  }
  const theirs = (groupId: string) => !mine || groupIsMine(drawnBy.get(groupId) ?? [], mine);

  const [groupsRes, lessons] = await Promise.all([
    groupIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("teaching_groups")
          .select("id, kind, name, subject_id, closed_on")
          .eq("school_id", found.id)
          .in("id", groupIds),
    readLessons(supabase, found.id, sessionId, shownOn, { groupIds }),
  ]);
  const groupRows = readData(groupsRes) ?? [];
  const subjectIds = [...new Set(groupRows.map((g) => g.subject_id))];
  const subjects =
    subjectIds.length === 0
      ? []
      : (readData(await supabase.from("subjects").select("id, name").eq("school_id", found.id).in("id", subjectIds)) ?? []);
  const subjectName = new Map(subjects.map((s) => [s.id, s.name] as const));

  // A whole-Section group is its subject; a group the school made is named.
  const labelOf = (g: (typeof groupRows)[number]) => {
    const subject = subjectName.get(g.subject_id) ?? "";
    return g.kind === "whole_section" || !g.name ? subject : g.name;
  };
  const groupLabel = new Map(groupRows.map((g) => [g.id, labelOf(g)] as const));
  // The subjects offered for a new lesson: groups still open on the day it starts.
  const groups: GroupOption[] = groupRows
    .filter((g) => day !== null && (g.closed_on === null || g.closed_on > day) && theirs(g.id))
    .map((g) => ({ id: g.id, label: labelOf(g), teacherIds: teachersOn(assignments, g.id, day!) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const standing = standingFrom(lessons, shownOn);
  const roomName = new Map(rooms.map((r) => [r.id, r.name] as const));
  const lessonViews = standing.map((l) => ({
    id: l.id,
    periodId: l.period_id,
    weekday: l.weekday,
    groupId: l.teaching_group_id,
    groupLabel: groupLabel.get(l.teaching_group_id) ?? "",
    staffId: l.staff_id,
    staffName: names.get(l.staff_id) ?? "",
    roomId: l.room_id,
    roomName: l.room_id ? (roomName.get(l.room_id) ?? "") : null,
    from: l.valid_from > shownOn ? dayInWords(l.valid_from) : null,
    ...(theirs(l.teaching_group_id) ? {} : { locked: true }),
  }));
  const saturday = showsSaturday(saturdaysOf(saturdayRows, section.class_level_id), standing);
  const teachers = staff.filter((t) => !admins.has(t.id));

  const w = copy.week;
  const when =
    day === null ? w.ended(dates.name) : today < dates.startsOn ? w.fromStart(dayInWords(dates.startsOn) ?? dates.startsOn) : w.fromToday;

  return (
    <div>
      <p className="text-[15px]">
        <Link href={`${timetableHref}?session=${encodeURIComponent(sessionId)}`} className={LINK}>
          {w.back}
        </Link>
      </p>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {copy.sectionWeek.title(section.label)}
      </h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.sectionWeek.intro(dates.name)}</p>
      <p className={`mt-2 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{when}</p>

      {periods.length === 0 ? (
        <p className="mt-10 text-[15px] text-muted">
          {w.noPeriods}{" "}
          <Link href={`${timetableHref}?session=${encodeURIComponent(sessionId)}`} className={LINK}>
            {copy.title}
          </Link>
        </p>
      ) : (
        <SectionWeek
          school={found.slug}
          sectionId={section.id}
          sectionLabel={section.label}
          teachingHref={teachingHref === null ? null : `${teachingHref}?session=${encodeURIComponent(sessionId)}`}
          noGroups={teachingHref === null ? copy.holder.noGroups : copy.sectionWeek.noGroups}
          editable={day !== null}
          periods={periods}
          saturday={saturday}
          lessons={lessonViews}
          groups={groups}
          teachers={teachers}
          rooms={rooms}
        />
      )}
    </div>
  );
}
