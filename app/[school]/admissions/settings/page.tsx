import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { readEntryScheme } from "@/lib/admissions/entry-scheme";
import { referenceDateFor, type ClassState } from "@/lib/admissions/settings";
import { istToday } from "@/lib/dates";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import AdmissionsSettings, { type ClassRow, type SessionChoice } from "./AdmissionsSettings";
import { admissionsSettingsCopy } from "./copy";

export const metadata = { title: "Admissions settings — Rahat" };

/**
 * Admissions settings (docs/admissions.md, step 2): which session takes
 * applications from the school's QR form, and for each Class whether parents
 * get the admission form or the waiting list, its new seats, streams and age
 * rule. The state of each Class is the database's answer (admission_seats).
 *
 * For the school's admin and whoever holds "admit children" (pupils.admit;
 * the office by default): the owner decided both set admissions up
 * (5 October 2026). Everyone else on staff is told who the page is for (#228).
 * The school is the one in the address (#34); the session is chosen with
 * ?session=, this session by default.
 */
export default async function AdmissionsSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!isAdminRole(actor.role) && !can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admissions_only" }, who)} />;
  }

  const { supabase, schoolId } = actor;
  const [settings, schoolRow, sessionRows] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on")
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("starts_on"),
  ]);
  const terms = termsFor(settings);
  const copy = admissionsSettingsCopy(terms);
  const currentId = readData(schoolRow)?.current_session_id ?? null;
  const all = readData(sessionRows) ?? [];
  const current = all.find((s) => s.id === currentId) ?? null;
  // This session and any later one: applications are for the year running
  // or the next.
  const offered = all.filter((s) => !current || s.starts_on >= current.starts_on);
  const sessions: SessionChoice[] = offered.map((s) => ({ id: s.id, name: s.name, current: s.id === currentId }));
  const chosen =
    offered.find((s) => typeof asked === "string" && s.id === asked) ?? current ?? offered[0] ?? null;

  let rows: ClassRow[] = [];
  let taking = false;
  let note = "";
  if (chosen) {
    const [seats, sessionSettings, ages, scheme] = await Promise.all([
      supabase.rpc("admission_seats", { p_school_id: schoolId, p_session_id: chosen.id }),
      supabase
        .from("admission_session_settings")
        .select("taking_applications, note_for_parents")
        .eq("school_id", schoolId)
        .eq("session_id", chosen.id)
        .maybeSingle(),
      supabase
        .from("admission_age_rules")
        .select("class_level_id, reference_date, min_months, max_months, relaxation_days")
        .eq("school_id", schoolId)
        .eq("session_id", chosen.id),
      readEntryScheme(supabase, schoolId, chosen.id),
    ]);
    // A published entry-level scheme decides its Classes on the QR form until its closing day (step 14).
    const t = istToday();
    const today = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
    const dayOf = (step: string) => scheme?.steps.find((x) => x.step === step)?.startsOn ?? null;
    const closing = dayOf("closing");
    const inScheme =
      scheme?.status === "published" && closing && closing >= today ? new Set(scheme.classes.map((c) => c.classLevelId)) : new Set<string>();
    const ageByClass = new Map((readData(ages) ?? []).map((a) => [a.class_level_id, a]));
    const s = readData(sessionSettings);
    taking = s?.taking_applications ?? false;
    note = s?.note_for_parents ?? "";
    rows = (readData(seats) ?? []).map((r) => {
      const age = ageByClass.get(r.class_level_id);
      return {
        id: r.class_level_id,
        name: r.class_name,
        level: r.standard_level,
        sections: r.sections,
        capacity: r.capacity,
        placed: r.placed,
        newChildren: r.new_children,
        free: r.free,
        state: r.state as ClassState,
        offered: r.offered,
        waitingListOnly: r.waiting_list_only,
        transferOnly: r.transfer_only,
        seatsOffered: r.seats_offered,
        streams: r.streams ?? [],
        age: age
          ? {
              referenceDate: age.reference_date,
              minMonths: age.min_months,
              maxMonths: age.max_months,
              relaxationDays: age.relaxation_days,
            }
          : null,
        entry: inScheme.has(r.class_level_id) ? { formsOpen: dayOf("forms_open") ?? "", formsClose: dayOf("forms_close") ?? "", closing: closing ?? "" } : null,
      };
    });
  }

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link
        href={`/${school}/admissions`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        ← Applications
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <p className="mt-3 text-[16px]">
        <Link
          href={`/${school}/admissions/poster`}
          className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text"
        >
          {copy.poster}
        </Link>
      </p>
      <p className="mt-2 text-[16px]">
        <Link
          href={`/${school}/admissions/entry-level`}
          className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text"
        >
          {copy.entryLevel}
        </Link>
      </p>
      {chosen ? (
        <AdmissionsSettings
          key={chosen.id}
          school={school}
          terms={terms}
          sessions={sessions}
          session={{ id: chosen.id, name: chosen.name, referenceDate: referenceDateFor(chosen.starts_on) }}
          taking={taking}
          note={note}
          rows={rows}
        />
      ) : (
        <p className={`mt-8 text-text text-[16px] ${PROSE}`}>{copy.noSessions}</p>
      )}
    </section>
  );
}
