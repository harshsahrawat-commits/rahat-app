import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { permission, permissionSentence, PERMISSIONS } from "@/lib/permissions/catalogue";
import { dayInWords } from "@/lib/school/dates";
import { OFFICE_KEY, officeOutweighing, officeWorkEnded } from "@/lib/school/departments";
import { isUuid } from "@/lib/school/sessions";
import { schoolBySlug } from "@/lib/supabase/access";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY } from "../../copy";
import { isAdminOf, requireAdminSchool } from "../../guard";
import { schoolWords } from "../../school-words";
import { readSessions } from "../../structure-reads";
import { staffCopy } from "../copy";
import { readOpenNotices, readResponsibilityKinds } from "../read";
import { todayInIndia } from "@/lib/attendance/register";
import { kindNoticeDays } from "@/lib/leaving/notice";
import { readRolesContext } from "../roles-read";
import type { KindOption, DesignationOption, StaffView } from "../StaffManager";
import { doesLine, readStaffWork } from "../work-read";
import { schoolCalendars } from "@/app/[school]/calendar-reads";
import { readRelievingLetters } from "@/lib/leaving/relieving-letter-read";
import { readFilesReceiver, readLeavingStands, readStillPointing, readWorkingFiles } from "./leaving-read";
import NoticePlanSection, { type RestCandidate } from "./NoticePlan";
import { readNoticePlan } from "./notice-plan-read";
import PersonManager, { type AbilityView } from "./PersonManager";
import RelievingLetter from "./RelievingLetter";
import { HANDOVER_WORDS } from "@/lib/leaving/handover-package";
import { STAFF_PAGE_WORDS } from "@/lib/staff-page/words";
import StillPointing from "./StillPointing";

// One member of staff (#225, docs/staff-kinds.md section 8): their details,
// what they teach, the Section they are Class teacher of, their other
// responsibilities, and abilities given to them or taken away; from the day
// after a last day, what still points at them first (L14). Everything
// here is also on the Staff list, Class teachers and Who teaches what, read
// from the same rows, so a change on one shows on the others. A person who is
// not on this school's staff, or an address that is not a person's, is "not
// found". This server page only reads; PersonManager changes things.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string; staffId: string }>;
}): Promise<Metadata> {
  const { school, staffId } = await params;
  const found = await schoolBySlug(school);
  if (!found || !(await isAdminOf(school))) return {};
  if (!isUuid(staffId)) return { title: ADMIN_COPY.titles.notFound };
  const supabase = await createClient();
  const person = readData(
    await supabase.from("staff").select("full_name, email").eq("id", staffId).eq("school_id", found.id).maybeSingle(),
  );
  return { title: person ? ADMIN_COPY.titles.forArea(person.full_name ?? person.email ?? "") : ADMIN_COPY.titles.notFound };
}

export default async function PersonPage({ params }: { params: Promise<{ school: string; staffId: string }> }) {
  const { school, staffId } = await params;
  const found = await requireAdminSchool(school);
  // A mistyped address is "not found", not a failed read.
  if (!isUuid(staffId)) notFound();
  const { terms, settings } = await schoolWords(found.id);
  const copy = staffCopy(terms);
  const supabase = await createClient();

  const [personRes, kindsRes, titlesRes, abilitiesRes, officeRes, sessions, responsibilityKinds] = await Promise.all([
    supabase
      .from("staff")
      .select("id, full_name, email, user_id, bus_user_id, kind_id, designation_id, joined_on, left_on")
      .eq("id", staffId)
      .eq("school_id", found.id)
      .maybeSingle(),
    supabase.from("staff_kinds").select("id, name, codes, built_in_key, no_sign_in, status, notice_days").eq("school_id", found.id).order("name"),
    supabase
      .from("staff_designations")
      .select("id, name, kind_id, archived_at")
      .eq("school_id", found.id)
      .order("sort_order")
      .order("name"),
    supabase
      .from("staff_abilities")
      .select("id, code, given, scope, class_level_ids, section_id, valid_from, valid_to")
      .eq("school_id", found.id)
      .eq("staff_id", staffId)
      .order("valid_from", { ascending: false }),
    // Their places in the Office, which outweigh a take-away of "admit children" (migration 20261226120000).
    supabase
      .from("department_members")
      .select("valid_from, valid_to, carries_access, departments!inner(name, built_in_key, is_on)")
      .eq("school_id", found.id)
      .eq("staff_id", staffId)
      .eq("departments.built_in_key", OFFICE_KEY),
    readSessions(supabase, found.id, null),
    readResponsibilityKinds(supabase, found.id),
  ]);
  const person = readData(personRes);
  if (!person) notFound();
  const kinds = readData(kindsRes) ?? [];
  const titles = readData(titlesRes) ?? [];
  const currentSession = sessions.sessions.find((s) => s.id === sessions.currentId) ?? null;
  const labels = new Map(responsibilityKinds.map((k) => [k.code, k.label] as const));
  const today = todayInIndia();
  const [roles, work, stands, notices, files, workingFiles, noticePlan, restRows, letters, stillPointing] = await Promise.all([
    readRolesContext(supabase, found.id, currentSession),
    readStaffWork(supabase, found.id, labels, staffId),
    // What stands on them after their last day, once one is saved (C3, L7b).
    person.left_on ? readLeavingStands(supabase, found.id, staffId) : [],
    readOpenNotices(supabase, found.id, staffId),
    // Who receives their working files, once a last day is saved, for someone who signs in (L7a).
    // An admin who is leaving does not choose for her own files: another admin does (Harsh, 16 December 2026).
    person.left_on && person.user_id
      ? readFilesReceiver(supabase, found.id, staffId)
      : null,
    // Where Rahat sends each of their working files, with Change and Drop up to the end of their last day (F-068, L17c).
    person.left_on && person.user_id ? readWorkingFiles(supabase, found.id, staffId) : null,
    // "After Mrs Gupta leaves": Rahat's plan for their classes, once a last day is saved (L12).
    person.left_on ? readNoticePlan(supabase, found.id, staffId, today, await schoolCalendars(found.id)) : null,
    // Whom "Give her the rest" can choose: anyone on the staff but her, the newest first. Who may take her
    // classes is apply_notice_plan()'s to decide (not the admin, nobody leaving), and its refusal is put in words.
    person.left_on
      ? supabase
          .from("staff")
          .select("id, full_name, email, joined_on")
          .eq("school_id", found.id)
          .neq("id", staffId)
          .order("joined_on", { ascending: false, nullsFirst: false })
          .order("full_name")
          .then((r) => readData(r) ?? [])
      : [],
    // Their relieving letter, once a last day is saved (L11b): being written, being signed or issued.
    person.left_on ? readRelievingLetters(supabase, found.id, staffId) : null,
    // From the day after their last day, what still points at them that nobody has taken on (L14).
    person.left_on && person.left_on < today ? readStillPointing(supabase, found.id, staffId) : [],
  ]);
  const restCandidates: RestCandidate[] = restRows.map((p) => ({ id: p.id, name: p.full_name ?? p.email ?? "", joinedOn: p.joined_on }));
  const mine = work.get(staffId) ?? { teaching: [], duties: [] };

  const kind = kinds.find((k) => k.id === person.kind_id) ?? null;
  const kindOptions: KindOption[] = kinds.map((k) => ({
    id: k.id,
    name: k.name,
    builtInKey: k.built_in_key,
    noSignIn: k.no_sign_in,
    active: k.status === "active",
  }));
  // A post title belongs to its kind: the edit form offers the person's
  // kind's titles and the school's untied ones (and the one they hold).
  const designationOptions: DesignationOption[] = titles
    .filter((t) => t.kind_id === null || t.kind_id === person.kind_id || t.id === person.designation_id)
    .map((t) => ({ id: t.id, name: t.name, archived: t.archived_at !== null }));
  const view: StaffView = {
    id: person.id,
    name: person.full_name ?? person.email ?? "",
    signIn: person.user_id !== null || person.bus_user_id !== null,
    busEmail: person.bus_user_id !== null ? (person.email ?? "") : null,
    kindId: person.kind_id,
    kindName: kind?.name ?? null,
    designationId: person.designation_id,
    designationName: titles.find((t) => t.id === person.designation_id)?.name ?? null,
    joinedOn: person.joined_on,
    leftOn: person.left_on,
    does: doesLine(mine, { teaches: copy.person.summaryTeaches, classTeacherOf: copy.add.classTeacherOf }),
    notice: notices.get(staffId) ?? null,
    noName: !person.full_name?.trim(),
  };

  // Abilities in words: what, given or taken away, where.
  const classNames = new Map(roles.allClasses.map((c) => [c.id, c.name] as const));
  const sectionNames = new Map(roles.classes.flatMap((c) => c.sections.map((s) => [s.id, s.label] as const)));
  // The catalogue's sentences end with a full stop; here each sits inside a line.
  const sentence = (code: string) => {
    const p = permission(code);
    return (p ? permissionSentence(p, terms) : code).replace(/\.$/, "");
  };
  const officePlaces = readData(officeRes) ?? [];
  const outweighed = (a: { code: string; given: boolean }) => {
    const office = officeOutweighing(a, officePlaces, person, today);
    return office === null ? undefined : copy.abilities.outweighed(office);
  };
  // Their kind gives "admit children", and stopped giving it to them when their place in the Office ended; nothing to
  // say of someone who has left, or once the admin has given it to them by name for the whole school.
  const officeEnded = officeWorkEnded(
    { kind: kind && { builtInKey: kind.built_in_key, codes: kind.codes }, left: person.left_on !== null && person.left_on < today },
    (readData(abilitiesRes) ?? []).map((a) => ({ code: a.code, given: a.given, scope: a.scope, from: a.valid_from, to: a.valid_to })),
    officePlaces.map((m) => ({ key: m.departments.built_in_key, from: m.valid_from, to: m.valid_to })),
    today,
  );
  const abilities: AbilityView[] = (readData(abilitiesRes) ?? []).map((a) => ({
    id: a.id,
    what: sentence(a.code),
    given: a.given,
    where:
      a.scope === "school"
        ? copy.abilities.schoolWide
        : a.scope === "classes"
          ? copy.abilities.inClasses((a.class_level_ids ?? []).map((id) => classNames.get(id) ?? "").filter(Boolean).join(", "))
          : copy.abilities.inSection(a.section_id ? (sectionNames.get(a.section_id) ?? "") : ""),
    from: a.valid_from,
    to: a.valid_to,
    note: outweighed(a),
  }));
  // Never an admin-only code, nor one whose feature is not built yet.
  const abilityChoices = PERMISSIONS.filter((p) => !("adminOnly" in p) && !("notBuilt" in p)).map((p) => ({
    code: p.code,
    sentence: permissionSentence(p, terms),
  }));
  // Abilities are for people who sign in and are not the admin (the guard of
  // staff_abilities refuses both); the page says why instead of offering them.
  const abilitiesOpen = kind !== null && !kind.no_sign_in && kind.built_in_key !== "admin";

  return (
    <div>
      <p>
        <Link
          href={`/${found.slug}/admin/staff/people`}
          className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text"
        >
          ← {copy.person.back}
        </Link>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {view.name}
      </h1>
      <StillPointing name={view.name} items={stillPointing} />
      <PersonManager
        school={found.slug}
        terms={terms}
        person={view}
        noticeRule={{ days: settings.staffNoticeDays, byKind: kindNoticeDays(kinds.map((k) => ({ id: k.id, noticeDays: k.notice_days }))), today }}
        kinds={kindOptions}
        designations={designationOptions}
        kindKey={kind?.built_in_key ?? null}
        teaching={mine.teaching}
        duties={mine.duties}
        dutyOptions={responsibilityKinds
          .filter((k) => !k.builtIn && !k.archived)
          .map((k) => ({ code: k.code, label: k.label, kind: k.kind, scope: k.scope, archived: k.archived }))}
        roles={roles}
        abilities={abilities}
        abilityChoices={abilityChoices}
        abilitiesOpen={abilitiesOpen}
        abilitiesNote={officeEnded ? copy.abilities.officeEnded(view.name, officePlaces[0]!.departments.name, dayInWords(officeEnded) ?? officeEnded) : null}
        stands={stands}
        files={files}
        workingFiles={workingFiles}
      />
      {noticePlan?.kind === "plan" ? (
        <NoticePlanSection
          school={found.slug}
          staffId={staffId}
          name={view.name}
          leftOn={noticePlan.leftOn}
          plan={noticePlan.plan}
          periodNames={noticePlan.periodNames}
          handedOver={noticePlan.handedOver}
          candidates={restCandidates}
        />
      ) : null}
      {letters ? <RelievingLetter school={found.slug} schoolId={found.id} staffId={staffId} name={view.name} view={letters} /> : null}
      {/* The page every member of staff sees about this person's work (lib/staff-page). */}
      <p className="mt-10">
        <Link
          href={`/${found.slug}/staff/${staffId}`}
          className="inline-flex min-h-[44px] items-center text-[17px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
        >
          {STAFF_PAGE_WORDS.setUp}
        </Link>
      </p>
      {person.left_on ? (
        // Her handover package: every part of her work, who took it and her note for it (L16b).
        <p className="mt-10">
          <Link
            href={`/${found.slug}/handover/${staffId}`}
            className="inline-flex min-h-[44px] items-center text-[17px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
          >
            {HANDOVER_WORDS.adminLink}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
