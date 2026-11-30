import type { Metadata } from "next";
import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { readSectionsWithLabels, readSessions, readTeachableStaff } from "../structure-reads";
import { todayInIndia } from "../subjects/logic";
import SessionSwitcher from "../ui/SessionSwitcher";
import { teachingCopy } from "./copy";
import GroupsManager, { type CustomGroupView } from "./GroupsManager";
import { readAssignments, readGroupMembers, readGroupSections, readGroups, readPlacedChildren } from "./read";
import type { TeacherView } from "./TeacherList";
import WholeSectionTeaching, { type WholeClassView, type WholeSectionView } from "./WholeSectionTeaching";

// Who teaches what (docs/school-architecture.md, parts 6 and 7): for the
// session shown (?session=, else the current one), each Class, each Section,
// one row per subject taught to the whole Section with the teaching group
// Rahat made for it and its teachers; below, the groups the admin makes.
// Changes are made by the client components; this server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school))
      ? ADMIN_COPY.titles.forArea(teachingCopy(DEFAULT_TERMS).title)
      : ADMIN_COPY.titles.refused,
  };
}

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function TeachingPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = teachingCopy(terms);
  const supabase = await createClient();
  const base = `/${found.slug}/admin`;

  const [sessions, staff, staffRows, subjectRows] = await Promise.all([
    readSessions(supabase, found.id, asked),
    readTeachableStaff(supabase, found.id),
    supabase.from("staff").select("id, full_name, email").eq("school_id", found.id),
    supabase.from("subjects").select("id, name, archived_at").eq("school_id", found.id).order("name"),
  ]);
  const shown = sessions.shown;
  const staffName = new Map((readData(staffRows) ?? []).map((s) => [s.id, s.full_name ?? s.email ?? ""] as const));
  const subjects = readData(subjectRows) ?? [];
  const subjectName = new Map(subjects.map((s) => [s.id, s.name] as const));

  if (!shown) {
    return (
      <div>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          {copy.title}
        </h1>
        <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
        <p className="mt-10 text-[15px] leading-[1.55] text-muted">
          {copy.noSession}{" "}
          <Link href={`${base}/session`} className={LINK}>
            {copy.noSessionLink}
          </Link>
        </p>
      </div>
    );
  }

  const [sections, classSubjectsRes, groups, groupSections, assignments] = await Promise.all([
    readSectionsWithLabels(supabase, found.id, shown.id),
    supabase
      .from("class_subjects")
      .select("id, class_level_id, subject_id")
      .eq("school_id", found.id)
      .eq("session_id", shown.id)
      .eq("taught_to", "whole_section"),
    readGroups(supabase, found.id, shown.id),
    readGroupSections(supabase, found.id, shown.id),
    readAssignments(supabase, found.id),
  ]);
  const classSubjects = readData(classSubjectsRes) ?? [];

  // Who teaches each group, now and earlier. A teacher holds the group through
  // their last day, so one whose last day is today or still ahead teaches it
  // now (#400); every teacher of a closed group is earlier.
  const today = todayInIndia();
  const closedGroups = new Set(groups.filter((g) => g.closed_on !== null).map((g) => g.id));
  const teachersOf = new Map<string, { open: TeacherView[]; earlier: TeacherView[] }>();
  for (const a of assignments) {
    const entry = teachersOf.get(a.teaching_group_id) ?? { open: [], earlier: [] };
    const view: TeacherView = {
      assignmentId: a.id,
      staffId: a.staff_id,
      name: staffName.get(a.staff_id) ?? "",
      from: a.valid_from,
      to: a.valid_to,
    };
    const now = !closedGroups.has(a.teaching_group_id) && (a.valid_to === null || a.valid_to >= today);
    (now ? entry.open : entry.earlier).push(view);
    teachersOf.set(a.teaching_group_id, entry);
  }
  const teachers = (groupId: string | null) => (groupId ? (teachersOf.get(groupId) ?? { open: [], earlier: [] }) : { open: [], earlier: [] });

  // Rahat's group for a subject and Section: the open whole-section group made
  // from that class_subjects row, drawn from that Section.
  const sectionsOf = new Map<string, string[]>();
  for (const gs of groupSections) {
    (sectionsOf.get(gs.teaching_group_id) ?? sectionsOf.set(gs.teaching_group_id, []).get(gs.teaching_group_id)!).push(gs.section_id);
  }
  const autoGroup = new Map<string, string>();
  for (const g of groups) {
    if (g.kind !== "whole_section" || g.closed_on !== null || !g.class_subject_id) continue;
    for (const sectionId of sectionsOf.get(g.id) ?? []) autoGroup.set(`${g.class_subject_id}:${sectionId}`, g.id);
  }

  // Per Class, per Section, one row per whole-Section subject, by subject name.
  const classes: WholeClassView[] = [];
  for (const s of sections) {
    const rows = classSubjects
      .filter((cs) => cs.class_level_id === s.classLevelId)
      .map((cs) => {
        const groupId = autoGroup.get(`${cs.id}:${s.id}`) ?? null;
        const t = teachers(groupId);
        return { classSubjectId: cs.id, subjectName: subjectName.get(cs.subject_id) ?? "", groupId, open: t.open, earlier: t.earlier };
      })
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));
    if (rows.length === 0) continue;
    const section: WholeSectionView = { id: s.id, label: s.label, subjects: rows };
    const last = classes[classes.length - 1];
    if (last && last.id === s.classLevelId) last.sections.push(section);
    else classes.push({ id: s.classLevelId, name: s.className, sections: [section] });
  }

  const labelOf = new Map(sections.map((s) => [s.id, s.label] as const));
  // The children of the admin's open groups, ticked from those placed today in
  // their Sections (the My calendar plan, pull request 7): only in the current
  // session, where today falls.
  const tickable = shown.id === sessions.currentId ? groups.filter((g) => g.kind === "custom" && g.closed_on === null) : [];
  const tickSections = [...new Set(tickable.flatMap((g) => sectionsOf.get(g.id) ?? []))];
  const [placed, members] = await Promise.all([
    readPlacedChildren(supabase, found.id, shown.id, tickSections, today),
    readGroupMembers(
      supabase,
      found.id,
      tickable.map((g) => g.id),
      today,
    ),
  ]);
  const sectionOrder = new Map(sections.map((s, i) => [s.id, i] as const));
  const rollOrder = (r: string | null) => (r !== null && /^\d+$/.test(r) ? Number(r) : Number.MAX_SAFE_INTEGER);
  placed.sort(
    (a, b) =>
      (sectionOrder.get(a.section_id) ?? 0) - (sectionOrder.get(b.section_id) ?? 0) ||
      rollOrder(a.roll_no) - rollOrder(b.roll_no) ||
      a.full_name.localeCompare(b.full_name),
  );
  const membersOf = new Map<string, string[]>();
  for (const m of members) (membersOf.get(m.teaching_group_id) ?? membersOf.set(m.teaching_group_id, []).get(m.teaching_group_id)!).push(m.student_id);
  const custom: CustomGroupView[] = groups
    .filter((g) => g.kind === "custom")
    .map((g) => {
      const ids = sectionsOf.get(g.id) ?? [];
      const t = teachers(g.id);
      return {
        id: g.id,
        name: g.name ?? "",
        subjectName: subjectName.get(g.subject_id) ?? "",
        sectionIds: ids,
        sectionLabels: sections.filter((s) => ids.includes(s.id)).map((s) => labelOf.get(s.id) ?? ""),
        closedOn: g.closed_on,
        open: t.open,
        earlier: t.earlier,
        children: tickable.some((x) => x.id === g.id)
          ? {
              placed: placed
                .filter((c) => ids.includes(c.section_id))
                .map((c) => ({ id: c.student_id, name: c.full_name, sectionId: c.section_id, sectionLabel: labelOf.get(c.section_id) ?? "" })),
              ticked: membersOf.get(g.id) ?? [],
            }
          : null,
      };
    });
  const offered = subjects.filter((s) => s.archived_at === null).map((s) => ({ id: s.id, name: s.name }));

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>

      {sessions.sessions.length > 1 ? (
        <SessionSwitcher
          sessions={sessions.sessions}
          shownId={shown.id}
          currentId={sessions.currentId}
          basePath={`${base}/teaching`}
          label={copy.sessionNav}
          currentMark={copy.currentMark}
          className="mt-8"
        />
      ) : (
        <p className="mt-8 text-[15px] text-muted">
          {shown.id === sessions.currentId ? `${shown.name} ${copy.currentMark}` : shown.name}
        </p>
      )}

      {staff.length === 0 ? (
        <p className="mt-6 text-[15px] leading-[1.55] text-muted">
          {copy.noStaff}{" "}
          <Link href={`${base}/staff`} className={LINK}>
            {copy.noStaffLink}
          </Link>
        </p>
      ) : null}

      <div className="mt-10">
        {sections.length === 0 ? (
          <section aria-labelledby="whole-section-teaching">
            <h2 id="whole-section-teaching" className={H2}>
              {copy.whole.heading}
            </h2>
            <p className="mt-3 text-[15px] leading-[1.55] text-muted">
              {copy.whole.noClasses}{" "}
              <Link href={`${base}/classes?session=${encodeURIComponent(shown.id)}`} className={LINK}>
                {copy.whole.noClassesLink}
              </Link>
            </p>
          </section>
        ) : classes.length === 0 ? (
          <section aria-labelledby="whole-section-teaching">
            <h2 id="whole-section-teaching" className={H2}>
              {copy.whole.heading}
            </h2>
            <p className="mt-3 text-[15px] leading-[1.55] text-muted">
              {copy.whole.noSubjects(shown.name)}{" "}
              <Link href={`${base}/subjects?session=${encodeURIComponent(shown.id)}`} className={LINK}>
                {copy.whole.noSubjectsLink}
              </Link>
            </p>
          </section>
        ) : (
          <WholeSectionTeaching
            school={found.slug}
            terms={terms}
            session={{ id: shown.id, name: shown.name }}
            classes={classes}
            staff={staff}
          />
        )}
      </div>

      <div className="mt-16">
        <GroupsManager
          school={found.slug}
          terms={terms}
          session={{ id: shown.id, name: shown.name }}
          subjects={offered}
          sections={sections}
          groups={custom}
          staff={staff}
        />
      </div>
    </div>
  );
}
