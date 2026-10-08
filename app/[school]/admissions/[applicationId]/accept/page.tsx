import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { ACCEPTS_FROM, childName, type Status } from "@/lib/admissions/applications";
import { readKnownParents } from "@/lib/admissions/known-parents";
import { readAdmitContext } from "@/lib/admissions/read";
import { PROOF } from "@/lib/admissions/entry-claims";
import { readOffer } from "@/lib/admissions/entry-offers";
import { readApplicationClaims } from "@/lib/admissions/entry-scheme";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { refusalWords } from "@/lib/school/refusal";
import { isUuid } from "@/lib/school/sessions";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { applicationsCopy } from "../../copy";
import type { OriginalClaim } from "./Originals";
import AcceptForm, { type AcceptPerson } from "./AcceptForm";
import { acceptCopy } from "./copy";

export const metadata = { title: "Accept an application — Rahat" };

const H1 = "mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";

/**
 * Accepting an application (docs/admissions.md, step 8), opened from the
 * application's page: the admission number Rahat suggests, the Class applied
 * for, the Section with the most free seats in the application's session,
 * the date, the child's name as it will be recorded, and the family from the
 * application, with a link to any parent the school already has. Saving
 * admits the child and opens their record.
 *
 * Only whoever holds "admit children" (pupils.admit, the Office kind by
 * default): the admin sees applications but writes no child record (the
 * owner, 3 and 5 October 2026), and everyone else is told who the page is
 * for (#228). An application that is already accepted, or declined or
 * withdrawn, says so instead of offering the form. The school is the one in
 * the address (#34).
 */
export default async function AcceptPage({ params }: { params: Promise<{ school: string; applicationId: string }> }) {
  const { school, applicationId } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admitters_only" }, who)} />;
  }
  if (!isUuid(applicationId)) notFound();

  const { supabase, schoolId } = actor;
  const [settings, appRow] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase
      .from("admission_applications")
      .select("id, status, first_name, last_name, date_of_birth, session_id, class_level_id, student_id, entry_scheme_id")
      .eq("id", applicationId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  ]);
  const app = readData(appRow);
  if (!app) notFound();
  const terms = termsFor(settings);
  const copy = acceptCopy(terms);
  const name = childName(app);
  const back = (
    <Link
      href={`/${school}/admissions/${app.id}`}
      className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
    >
      {copy.back(name)}
    </Link>
  );

  if (!(ACCEPTS_FROM as readonly string[]).includes(app.status)) {
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        {back}
        <h1 className={H1}>{copy.title(name)}</h1>
        {app.status === "accepted" && app.student_id ? (
          <p className={`mt-4 text-[18px] leading-[1.55] text-text ${PROSE}`}>
            {copy.notOpen.accepted(name)}{" "}
            <Link href={`/${school}/students/${app.student_id}`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
              {copy.notOpen.openRecord}
            </Link>
          </p>
        ) : (
          <p className={`mt-4 text-[18px] leading-[1.55] text-text ${PROSE}`}>
            {copy.notOpen.reopen(applicationsCopy(terms).statuses[app.status as Status])}
          </p>
        )}
      </section>
    );
  }

  // An entry Class admits from its lists only (step 21a): an open offer on a list that is up, with the originals.
  const offer = await readOffer(supabase, app, todayInIndia());
  if (offer && !offer.open) {
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        {back}
        <h1 className={H1}>{copy.title(name)}</h1>
        <p className={`mt-4 text-[18px] leading-[1.55] text-text ${PROSE}`}>{copy.errors.notOffered}</p>
      </section>
    );
  }
  const entry = offer && app.entry_scheme_id ? await readApplicationClaims(supabase, app.id, app.entry_scheme_id) : null;
  const originals: OriginalClaim[] | null = entry
    ? entry.claims
        .filter((c) => c.status === "accepted" && (c.placedPoints ?? c.points ?? 0) > 0 && PROOF[c.kind] !== "school_records")
        .map((c) => ({
          kind: c.kind,
          label: c.label,
          points: c.placedPoints ?? c.points ?? 0,
          proof: PROOF[c.kind] === "birth_certificate" ? "birth_certificate" : "upload",
          seen: c.originalSeenAt !== null,
        }))
    : null;

  const [peopleRows, sessionRow, classRow, context] = await Promise.all([
    supabase
      .from("admission_application_people")
      .select("id, relation, guardian_relation, full_name, phone, email, is_primary, for_sign_in")
      .eq("application_id", app.id)
      .eq("school_id", schoolId),
    supabase.from("academic_sessions").select("name").eq("id", app.session_id).maybeSingle(),
    supabase.from("class_levels").select("name").eq("id", app.class_level_id).maybeSingle(),
    readAdmitContext(actor),
  ]);
  const order = { father: 1, mother: 2, guardian: 3 } as Record<string, number>;
  const people: AcceptPerson[] = (readData(peopleRows) ?? [])
    .map((p) => ({
      id: p.id,
      relation: p.relation as AcceptPerson["relation"],
      guardianRelation: p.guardian_relation,
      name: p.full_name,
      phone: p.phone,
      email: p.email,
      isPrimary: p.is_primary,
      forSignIn: p.for_sign_in,
    }))
    .sort((a, b) => (order[a.relation] ?? 9) - (order[b.relation] ?? 9));
  const known = await readKnownParents(supabase, schoolId, people);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      {back}
      <h1 className={H1}>{copy.title(name)}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <AcceptForm
        school={school}
        terms={terms}
        applicationId={app.id}
        from={app.status as Status}
        application={{
          name,
          dateOfBirth: app.date_of_birth,
          classLevelId: app.class_level_id,
          className: readData(classRow)?.name ?? "",
          sessionId: app.session_id,
          sessionName: readData(sessionRow)?.name ?? "",
        }}
        people={people}
        known={known}
        context={context}
        today={todayInIndia()}
        originals={originals}
      />
    </section>
  );
}
