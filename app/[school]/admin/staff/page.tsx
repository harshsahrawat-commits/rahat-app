import type { Metadata } from "next";
import Link from "next/link";
import RecentList from "@/components/app/RecentList";
import ScrollToHash from "@/components/app/ScrollToHash";
import { RECENT_COPY } from "@/lib/habits/copy";
import { inRecentOrder, readRecent } from "@/lib/habits/recent";
import { PROSE } from "@/lib/page-frame";
import { DEFAULT_KIND_KEYS } from "@/lib/permissions/catalogue";
import { isBuiltInResponsibility } from "@/lib/school/responsibilities";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { readSectionsWithLabels, readSessions, readTeachableStaff } from "../structure-reads";
import { todayInIndia } from "../subjects/logic";
import SessionSwitcher from "../ui/SessionSwitcher";
import ClassTeachersManager, { type ResponsibilityView } from "./ClassTeachersManager";
import { staffCopy } from "./copy";
import DesignationsManager, { type DesignationView } from "./DesignationsManager";
import KindsManager, { type KindView } from "./KindsManager";
import { readAllStaff, readOpenNotices, readResponsibilities, readResponsibilityKinds } from "./read";
import AddPersonForm from "./AddPersonForm";
import type { DutyOption, TitleOption } from "./options";
import ResponsibilitiesManager from "./ResponsibilitiesManager";
import { readRolesContext } from "./roles-read";
import StaffManager, { type StaffView } from "./StaffManager";
import { doesLine, readStaffWork } from "./work-read";

// Staff (docs/staff-kinds.md; docs/school-architecture.md, part 7): first
// "Add a person" (kind, then post title, then what they do, #225); then on
// the left everyone who works at the school, each with a line of what they
// do and a link to their own page, and on the right the school's own kinds
// of account and its post titles. Below, for the session shown (?session=,
// else the current one), who is Class teacher of each Section, and the
// school's other responsibilities (step 4b). Above the staff list, "Recent":
// the people whose page the admin opened last (habits, capability 4;
// lib/habits/recent.ts). Changes are made by the client components; this
// server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school))
      ? ADMIN_COPY.titles.forArea(staffCopy(DEFAULT_TERMS).title)
      : ADMIN_COPY.titles.refused,
  };
}

/**
 * Rahat's default kinds first, in the catalogue's order (Admin, Principal,
 * Teacher…), which is the order a school thinks of them in; then the school's
 * own kinds by name. A built-in key the catalogue no longer lists sits between
 * the two.
 */
function kindRank(builtInKey: string | null): number {
  if (builtInKey === null) return DEFAULT_KIND_KEYS.length + 1;
  const i = DEFAULT_KIND_KEYS.indexOf(builtInKey);
  return i === -1 ? DEFAULT_KIND_KEYS.length : i;
}

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

/** A person's own page, the screen the staff list's Recent counts (lib/habits/screens.ts). */
const STAFF_PAGE_SCREEN = "/admin/staff/[staffId]";

export default async function StaffPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms, settings } = await schoolWords(found.id);
  const copy = staffCopy(terms);
  const supabase = await createClient();

  // Plain queries, no embeds: staff points at staff_kinds and
  // staff_designations by (id, school_id) pairs, and the page joins the three
  // lists itself, which also gives the holder counts in one pass.
  const [staffRows, kindsRes, designationsRes, sessions, responsibilities, responsibilityKinds, subjectsRes, classesRes, recentIds, notices] =
    await Promise.all([
      readAllStaff(supabase, found.id),
      supabase
        .from("staff_kinds")
        .select("id, name, description, codes, reach, built_in_key, no_sign_in, status, version")
        .eq("school_id", found.id),
      supabase
        .from("staff_designations")
        .select("id, name, archived_at, kind_id, built_in_key, usual_level_from, usual_level_to")
        .eq("school_id", found.id)
        .order("sort_order")
        .order("name"),
      readSessions(supabase, found.id, asked),
      readResponsibilities(supabase, found.id),
      readResponsibilityKinds(supabase, found.id),
      supabase.from("subjects").select("id, name").eq("school_id", found.id).is("archived_at", null).order("name"),
      supabase
        .from("class_levels")
        .select("id, name, standard_level")
        .eq("school_id", found.id)
        .order("sort_order")
        .order("name"),
      readRecent(supabase, found.id, "staff", { screens: [STAFF_PAGE_SCREEN] }),
      readOpenNotices(supabase, found.id),
    ]);
  const kindRows = (readData(kindsRes) ?? []).sort((a, b) => {
    const ra = kindRank(a.built_in_key);
    const rb = kindRank(b.built_in_key);
    return ra !== rb ? ra - rb : a.name.localeCompare(b.name);
  });
  const designationRows = readData(designationsRes) ?? [];
  const subjects = readData(subjectsRes) ?? [];
  const classes = readData(classesRes) ?? [];
  const shown = sessions.shown;
  const sections = shown ? await readSectionsWithLabels(supabase, found.id, shown.id) : [];
  const teachable = await readTeachableStaff(supabase, found.id);

  const holders = new Map<string, number>();
  for (const s of staffRows) {
    if (s.kind_id) holders.set(s.kind_id, (holders.get(s.kind_id) ?? 0) + 1);
  }

  const kinds: KindView[] = kindRows.map((k) => ({
    id: k.id,
    name: k.name,
    description: k.description,
    codes: k.codes,
    reach: k.reach === "own" ? "own" : "school",
    builtInKey: k.built_in_key,
    isAdmin: k.built_in_key === "admin",
    noSignIn: k.no_sign_in,
    active: k.status === "active",
    retired: k.status === "retired",
    version: k.version,
    holders: holders.get(k.id) ?? 0,
  }));
  // Titles under their kind, in the kinds' order; the page's own order within.
  const kindOrder = new Map(kinds.map((k, i) => [k.id, i] as const));
  const kindNameOf = new Map(kinds.map((k) => [k.id, k.name] as const));
  const designations: DesignationView[] = [...designationRows]
    .sort((a, b) => (kindOrder.get(a.kind_id ?? "") ?? 99) - (kindOrder.get(b.kind_id ?? "") ?? 99))
    .map((d) => ({
      id: d.id,
      name: d.name,
      archived: d.archived_at !== null,
      kindName: d.kind_id ? (kindNameOf.get(d.kind_id) ?? null) : null,
      usual: usualClasses(d.usual_level_from, d.usual_level_to, classes),
      preset: d.built_in_key !== null,
    }));

  const kindName = new Map(kinds.map((k) => [k.id, k.name] as const));
  const designationName = new Map(designations.map((d) => [d.id, d.name] as const));
  const currentSession = sessions.sessions.find((x) => x.id === sessions.currentId) ?? null;
  const [roles, work] = await Promise.all([
    readRolesContext(supabase, found.id, currentSession),
    readStaffWork(supabase, found.id, new Map(responsibilityKinds.map((k) => [k.code, k.label] as const))),
  ]);
  const doesWords = { teaches: copy.person.summaryTeaches, classTeacherOf: copy.add.classTeacherOf };
  const titles: TitleOption[] = designationRows.map((d) => ({
    id: d.id,
    name: d.name,
    kindId: d.kind_id,
    archived: d.archived_at !== null,
    usual: d.usual_level_from !== null && d.usual_level_to !== null ? { from: d.usual_level_from, to: d.usual_level_to } : null,
  }));
  const duties: DutyOption[] = responsibilityKinds
    .filter((k) => !k.builtIn)
    .map((k) => ({ code: k.code, label: k.label, kind: k.kind, scope: k.scope, archived: k.archived }));
  const staff: StaffView[] = staffRows.map((s) => ({
    id: s.id,
    name: s.full_name ?? s.email ?? "",
    signIn: s.user_id !== null,
    kindId: s.kind_id,
    kindName: s.kind_id ? (kindName.get(s.kind_id) ?? null) : null,
    designationId: s.designation_id,
    designationName: s.designation_id ? (designationName.get(s.designation_id) ?? null) : null,
    joinedOn: s.joined_on,
    leftOn: s.left_on,
    does: doesLine(work.get(s.id), doesWords),
    notice: notices.get(s.id) ?? null,
    noName: !s.full_name?.trim(),
  }));
  // Someone no longer on the staff list drops out of Recent here.
  const recent = inRecentOrder(recentIds, new Map(staff.map((p) => [p.id, p] as const)));

  // Responsibilities in words: the person's name, the kind's label, and
  // where it applies. A Section of another session is labelled by its id's
  // absence: it is simply not shown under Class teachers, which lists only
  // the shown session's Sections.
  const staffName = new Map(staffRows.map((s) => [s.id, s.full_name ?? s.email ?? ""] as const));
  const sectionLabel = new Map(sections.map((s) => [s.id, s.label] as const));
  const className = new Map(classes.map((c) => [c.id, c.name] as const));
  const subjectName = new Map(subjects.map((s) => [s.id, s.name] as const));
  const kindLabel = new Map(responsibilityKinds.map((k) => [k.code, k.label] as const));
  const views: ResponsibilityView[] = responsibilities.map((r) => ({
    id: r.id,
    staffId: r.staff_id,
    staffName: staffName.get(r.staff_id) ?? "",
    code: r.code,
    codeLabel: kindLabel.get(r.code) ?? r.code,
    sectionId: r.section_id,
    sectionLabel: r.section_id ? (sectionLabel.get(r.section_id) ?? null) : null,
    classLevelId: r.class_level_id,
    className: r.class_level_id ? (className.get(r.class_level_id) ?? null) : null,
    subjectId: r.subject_id,
    subjectName: r.subject_id ? (subjectName.get(r.subject_id) ?? null) : null,
    from: r.valid_from,
    to: r.valid_to,
  }));
  const classTeacherRows = views.filter((v) => isBuiltInResponsibility(v.code));
  const otherRows = views.filter((v) => !isBuiltInResponsibility(v.code));
  const schoolKinds = responsibilityKinds
    .filter((k) => !k.builtIn)
    .map((k) => ({ code: k.code, label: k.label, preset: k.preset, archived: k.archived }));

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>

      <div className="mt-10">
        <AddPersonForm school={found.slug} terms={terms} kinds={kinds} titles={titles} duties={duties} roles={roles} />
      </div>

      {/* The staff list takes the wider column: its rows are the broadest
          things on the page. The kinds and post titles stack on the right;
          each kind's list of what it can do reads best measured. */}
      {recent.length > 0 ? (
        <RecentList
          className="mt-14"
          schoolId={found.id}
          kind="staff"
          words={{ heading: RECENT_COPY.heading, remove: RECENT_COPY.remove }}
          items={recent.map((p) => ({
            id: p.id,
            href: `/${found.slug}/admin/staff/${p.id}`,
            title: p.name,
            detail: p.designationName ?? p.kindName ?? undefined,
            label: copy.add.open(p.name),
            removeLabel: RECENT_COPY.removeLabel(p.name),
          }))}
        />
      ) : null}

      <div className="mt-14 @min-[46rem]:grid @min-[46rem]:grid-cols-[minmax(0,3fr)_minmax(22rem,2fr)] @min-[46rem]:gap-12 @min-[64rem]:gap-16">
        <StaffManager
          school={found.slug}
          terms={terms}
          staff={staff}
          kinds={kinds}
          designations={designations}
          noticeRule={{ days: settings.staffNoticeDays, today: todayInIndia() }}
        />
        <div className="mt-12 flex min-w-0 flex-col gap-12 @min-[46rem]:mt-0">
          <KindsManager school={found.slug} terms={terms} kinds={kinds} />
          <DesignationsManager school={found.slug} terms={terms} designations={designations} />
        </div>
      </div>

      <div className="mt-16">
        {!shown ? (
          <section aria-labelledby="class-teachers">
            <h2
              id="class-teachers"
              className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight"
            >
              {copy.classTeachers.heading}
            </h2>
            <p className="mt-3 text-[15px] leading-[1.55] text-muted">
              {copy.classTeachers.noSession}{" "}
              <Link href={`/${found.slug}/admin/session`} className={LINK}>
                {copy.classTeachers.noSessionLink}
              </Link>
            </p>
          </section>
        ) : (
          <>
            {sessions.sessions.length > 1 ? (
              <SessionSwitcher
                sessions={sessions.sessions}
                shownId={shown.id}
                currentId={sessions.currentId}
                basePath={`/${found.slug}/admin/staff`}
                label={copy.classTeachers.sessionNav}
                currentMark={copy.classTeachers.currentMark}
                className="mb-6"
              />
            ) : null}
            <ClassTeachersManager
              school={found.slug}
              terms={terms}
              session={{ id: shown.id, name: shown.name }}
              sections={sections}
              staff={teachable}
              assignments={classTeacherRows}
              today={todayInIndia()}
            />
            {sections.length === 0 ? (
              <p className="mt-2 text-[15px] leading-[1.55] text-muted">
                <Link href={`/${found.slug}/admin/classes?session=${encodeURIComponent(shown.id)}`} className={LINK}>
                  {copy.classTeachers.noSectionsLink}
                </Link>
              </p>
            ) : null}
          </>
        )}
      </div>

      <div className="mt-16">
        <ResponsibilitiesManager
          school={found.slug}
          terms={terms}
          kinds={schoolKinds}
          assignments={otherRows}
          staff={teachable}
          sections={sections}
          classes={classes}
          subjects={subjects}
          today={todayInIndia()}
        />
      </div>
      {/* "Open Staff" on a Class teacher card names #class-teachers. */}
      <ScrollToHash />
    </div>
  );
}

/**
 * The school's own Classes a title usually teaches, as "Class VI to Class X":
 * the first and last of its Classes whose level falls in the title's range.
 * Null when the title has no usual Classes (PET, any non-teaching title) or the
 * school has no Class in the range yet.
 */
function usualClasses(
  from: number | null,
  to: number | null,
  classes: readonly { name: string; standard_level: number | null }[],
): string | null {
  if (from === null || to === null) return null;
  const inRange = classes.filter((c) => c.standard_level !== null && c.standard_level >= from && c.standard_level <= to);
  if (inRange.length === 0) return null;
  const first = inRange[0]!.name;
  const last = inRange[inRange.length - 1]!.name;
  return first === last ? first : `${first} to ${last}`;
}
