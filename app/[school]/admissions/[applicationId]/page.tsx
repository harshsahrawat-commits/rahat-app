import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import RefusalView from "@/components/app/RefusalView";
import { childName, hasAdmissionTest, maskedAadhaar, receivedAt, type Status } from "@/lib/admissions/applications";
import { DOCUMENTS_BUCKET, inFormOrder, type DocumentKind } from "@/lib/admissions/documents";
import { checkedPoints } from "@/lib/admissions/entry-claim-checks";
import { DETAILS, PROOF, type DetailKey, type EntryGroup } from "@/lib/admissions/entry-claims";
import { readApplicationClaims, type ApplicationClaim } from "@/lib/admissions/entry-scheme";
import { arrivalFrom } from "@/lib/admissions/parent-sign-in-arrival";
import { readTakenBackRecords } from "@/lib/admissions/entered-in-error";
import { teacherToldFrom } from "@/lib/admissions/teacher-told";
import { readOtherChildren, readParentsOnRecord } from "@/lib/admissions/parent-sign-in-state";
import { monthsInWords } from "@/lib/admissions/settings";
import { formatDate } from "@/lib/dates";
import { deadlinePassed, readOffer, type OfferView } from "@/lib/admissions/entry-offers";
import { todayInIndia } from "@/lib/attendance/register";
import { listsCopy, type ListsCopy } from "../entry-level/lists/copy";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { isUuid } from "@/lib/school/sessions";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { applicationsCopy } from "../copy";
import { applicationCopy, type ApplicationCopy } from "./copy";
import { ON_RECORD_WORDS } from "@/lib/requests/on-record";
import Decisions from "./Decisions";
import EntryOffer from "./EntryOffer";
import FamilyQuestions from "./FamilyQuestions";
import GiveSignIn from "./GiveSignIn";
import TeacherToldNote from "../../students/TeacherToldNote";
import NotesPanel from "@/components/memory/NotesPanel";
import { NOTES_COPY } from "@/components/memory/copy";
import { notesOnApplication } from "@/lib/memory/operations";

export const metadata = { title: "Application — Rahat" };

/** How long a document's link works: long enough to look through them, short enough not to travel. */
const LINK_SECONDS = 600;

/**
 * One application (docs/admissions.md, step 7): everything the family
 * entered, the documents that arrived, the history of the office's decisions,
 * and, for whoever holds "admit children", the next steps (under review,
 * waiting list, a seat offered, declined, withdrawn, reopened), accepting
 * (step 8, its own page) and the admission test result for Classes IX and
 * XI. An accepted application links to the child it admitted. The admin does
 * that work too, as whoever admits children does (#1025). An entry-level application
 * (step 14) shows the group it applies in and the points claimed, each claim
 * with what the family said and its proof, for the office to check, and
 * the family's questions about those points with the office's answers, to
 * answer here as on Questions from parents (step 18; requests, R6: the
 * application's conversation on its own page). Under
 * it, memory's notes on the application (the memory plan, pull request 6):
 * whoever admits children writes them, for themselves or for the record, the
 * admin included (#1051); the admin alone removes a note on record.
 *
 * Everything is read through the person's own client, so row-level security
 * decides; only after that read does the server make short-lived links to the
 * files with the secret key, since nobody reads the private bucket directly.
 * An Aadhaar number shows only its last four digits.
 */
export default async function ApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; applicationId: string }>;
  searchParams: Promise<{ signIn?: string | string[]; teacher?: string | string[]; corrected?: string | string[] }>;
}) {
  const { school, applicationId } = await params;
  // What accepting just did to the parent's sign-in (?signIn=, step 9).
  const query = await searchParams;
  const arrived = arrivalFrom(query.signIn);
  // And whether the Class teacher was emailed about the child (?teacher=, #324).
  const teacherTold = teacherToldFrom(query.teacher);
  // After the admission it was accepted into is taken back as entered in error (#575).
  const teacherCorrected = teacherToldFrom(query.corrected);
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!isAdminRole(actor.role) && !can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admissions_only" }, who)} />;
  }
  if (!isUuid(applicationId)) notFound();

  const { supabase, schoolId } = actor;
  const [settings, appRow] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase.from("admission_applications").select("*").eq("id", applicationId).eq("school_id", schoolId).maybeSingle(),
  ]);
  const app = readData(appRow);
  if (!app) notFound();
  const terms = termsFor(settings);
  const copy = applicationCopy(terms);
  const statusWords = applicationsCopy(terms).statuses;

  const [peopleRows, documentRows, stepRows, sessionRow, classRow, twinsRow] = await Promise.all([
    supabase
      .from("admission_application_people")
      .select("id, relation, guardian_relation, full_name, phone, email, is_primary, for_sign_in, guardian_id")
      .eq("application_id", app.id)
      .eq("school_id", schoolId),
    supabase
      .from("admission_application_documents")
      .select("id, kind, n, storage_path, size_bytes")
      .eq("application_id", app.id)
      .eq("school_id", schoolId),
    supabase
      .from("admission_application_steps")
      .select("id, action, from_status, to_status, note, by_staff_id, created_at")
      .eq("application_id", app.id)
      .eq("school_id", schoolId)
      .order("created_at")
      .order("id"),
    supabase.from("academic_sessions").select("name").eq("id", app.session_id).maybeSingle(),
    supabase.from("class_levels").select("name, standard_level").eq("id", app.class_level_id).maybeSingle(),
    supabase
      .from("admission_applications")
      .select("id, reference, first_name, last_name, class_level_id")
      .eq("school_id", schoolId)
      .eq("date_of_birth", app.date_of_birth)
      // The same first name in any case, taken literally (no wildcards).
      .ilike("first_name", app.first_name.replace(/[\\%_]/g, (c) => `\\${c}`))
      .neq("id", app.id),
  ]);
  // An entry-level application's group and claims (step 14), and its
  // family's questions about the points with the office's answers (step 18;
  // requests, R6: the application's conversation on its own page).
  const [entry, questionRows] = app.entry_scheme_id
    ? await Promise.all([
        readApplicationClaims(supabase, app.id, app.entry_scheme_id),
        supabase
          .from("admission_questions")
          .select("id, round, question, asked_at, answer, answered_at, answered_by, answer_emailed")
          .eq("school_id", schoolId)
          .eq("application_id", app.id)
          .order("asked_at", { ascending: true })
          .order("id", { ascending: true }),
      ])
    : [null, null];
  const questions = questionRows ? (readData(questionRows) ?? []) : null;
  // Its place on the first list and the offer (step 21a).
  const today = todayInIndia();
  const offer = await readOffer(supabase, app, today);
  const offerLine = offer ? offerWords(offer, app.status, copy, listsCopy(terms), entry?.claims ?? []) : null;
  const people = readData(peopleRows) ?? [];
  const documents = inFormOrder(readData(documentRows) ?? []);
  const steps = readData(stepRows) ?? [];
  const klass = readData(classRow);
  const sessionName = readData(sessionRow)?.name ?? "";
  const name = childName(app);
  const twins = (readData(twinsRow) ?? []).filter((t) => childName(t).toLowerCase() === name.toLowerCase());

  // Who decided each step: names of the school's staff, read like any staff list.
  const staffIds = [
    ...new Set([...steps.map((s) => s.by_staff_id), ...(questions ?? []).map((q) => q.answered_by)].filter((x): x is string => Boolean(x))),
  ];
  const staffNames = new Map<string, string>();
  if (staffIds.length > 0) {
    for (const s of readData(await supabase.from("staff").select("id, full_name").in("id", staffIds)) ?? []) {
      if (s.full_name) staffNames.set(s.id, s.full_name);
    }
  }

  // Links to the files, made only now that the person's own read has found them.
  const links = new Map<string, string>();
  if (documents.length > 0) {
    try {
      const { data } = await createAdminClient()
        .storage.from(DOCUMENTS_BUCKET)
        .createSignedUrls(documents.map((d) => d.storage_path), LINK_SECONDS);
      for (const l of data ?? []) if (l.path && l.signedUrl) links.set(l.path, l.signedUrl);
    } catch (err) {
      console.error("[application] Couldn't make document links:", err);
    }
  }

  const decides = can(actor, "pupils.admit");
  // Memory's notes on the application (the memory plan, pull request 6):
  // whoever admits children writes them, the admin included since #1051
  // (record_note_checks(), 20261124230000); the admin alone removes one.
  const writesNotes = decides;
  const noteRows = await notesOnApplication(supabase, schoolId, app.id);

  // An accepted application's parent sign-in (steps 9 and 9a): who signs in
  // for the child now, read as the child's record reads it (the office may have
  // corrected it, or given it to the other parent, there), and what each has
  // answered: an answer counts only for the sign-in that gave it.
  const signInPerson = people.find((p) => p.for_sign_in) ?? null;
  const parentsNow = app.status === "accepted" && app.student_id ? await readParentsOnRecord(supabase, schoolId, app.student_id) : null;
  const holders = parentsNow?.filter((p) => p.signsIn) ?? [];
  // The address the arrival message names: the chosen parent's sign-in's own.
  const arrivedAt = (holders.find((h) => h.guardianId === signInPerson?.guardian_id) ?? holders[0])?.signInEmail ?? signInPerson?.email ?? "";
  // A record this application's admission was taken back from, while a parent
  // with no other child at the school still signs in there: nothing else leads
  // to it, and that is where the sign-in is taken away (#906). A sign-in covers
  // all of a parent's children, so one who has another is never pointed at it.
  let takenBackId: string | null = null;
  for (const childId of await readTakenBackRecords(supabase, { schoolId, steps })) {
    const signIns = (await readParentsOnRecord(supabase, schoolId, childId)).filter((p) => p.signsIn).map((p) => p.guardianId);
    const others = await readOtherChildren(supabase, schoolId, signIns, childId);
    if (signIns.some((g) => (others[g] ?? []).length === 0)) {
      takenBackId = childId;
      break;
    }
  }
  const childFirst = app.first_name;
  const testable = hasAdmissionTest(klass?.standard_level ?? null);
  const identifier = (value: string | null, declined: boolean, show: (v: string) => string) => (value ? show(value) : declined ? copy.declinedByParent : "");

  const ids: [string, string][] = (
    [
      [copy.fields.apaar, app.apaar_id, app.apaar_declined, (v: string) => v],
      [copy.fields.pen, app.pen, app.pen_declined, (v: string) => v],
      [copy.fields.aadhaar, app.aadhaar, app.aadhaar_declined, maskedAadhaar],
    ] as const
  )
    .filter(([, value, declined]) => value || declined)
    .map(([label, value, declined, show]) => [label, identifier(value, declined, show)]);
  // The same for the other two boxes the form no longer has.
  const latestRecord: [string, string][] = app.latest_record ? [[copy.fields.latestRecord, app.latest_record]] : [];

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link href={`/${school}/admissions`} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {copy.back}
      </Link>
      <header className="mt-4 flex flex-col gap-2">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{name}</h1>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[18px] text-text">
          <span className="rounded border border-text px-2 py-0.5 text-[15px] font-medium">{statusWords[app.status as Status]}</span>
          <span>{copy.appliedFor(klass?.name ?? "—", sessionName)}</span>
          <span className="tabular-nums font-medium tracking-[0.02em] text-[15px]">{app.reference}</span>
          <span className="text-muted">{copy.received(receivedAt(app.submitted_at))}</span>
        </p>
        {app.kind === "waiting_list" ? <p className="text-[15px] text-muted">{copy.waitingListEntry}</p> : null}
      </header>
      {teacherTold && decides && app.status === "accepted" ? <TeacherToldNote told={teacherTold} /> : null}
      {teacherCorrected && decides && app.status !== "accepted" ? <TeacherToldNote told={teacherCorrected} correction /> : null}

      {twins.length > 0 || app.age_outside_rule ? (
        <div className="mt-6 flex flex-col gap-3">
          {twins.length > 0 ? (
            <div className="rounded-md border border-primary/60 p-4 text-[15px] text-text">
              <p className="font-medium">{copy.duplicate.title}</p>
              <p className="mt-1 text-muted">{copy.duplicate.body}</p>
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                {twins.map((t) => (
                  <li key={t.id}>
                    <Link href={`/${school}/admissions/${t.id}`} className="tabular-nums underline underline-offset-4 decoration-muted/60">
                      {t.reference}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {app.age_outside_rule && app.age_months !== null ? (
            <p className="rounded-md border border-border p-4 text-[15px] text-text">{copy.ageOutside(monthsInWords(app.age_months))}</p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        {/* In the form's order; on a wide screen the short parts sit side by side so the page uses its width. */}
        <div className="grid min-w-0 content-start gap-10 xl:grid-cols-2 xl:gap-x-12">
          <Block title={copy.sections.child} className="xl:col-start-1 xl:row-start-1">
            <Facts
              rows={[
                [copy.fields.name, name],
                [copy.fields.dateOfBirth, formatDate(app.date_of_birth)],
                // The age is counted only for a Class with an age rule.
                ...(app.age_months === null ? [] : [[copy.fields.age, monthsInWords(app.age_months)] as [string, string]]),
                [copy.fields.gender, copy.genders[app.gender] ?? app.gender],
              ]}
            />
          </Block>

          <Block title={copy.sections.family} className="xl:col-span-2 xl:row-start-2">
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {people.map((p) => (
                <div key={p.id} className="rounded-md border border-border p-4">
                  <p className="text-[18px] font-medium text-text">
                    {p.full_name}{" "}
                    <span className="font-normal text-muted">
                      ({p.relation === "guardian" && p.guardian_relation ? p.guardian_relation : copy.relations[p.relation as keyof typeof copy.relations]})
                    </span>
                  </p>
                  <Facts
                    rows={[
                      [copy.fields.phone, p.phone],
                      [copy.fields.email, p.email],
                    ]}
                  />
                  <p className="mt-2 flex flex-wrap gap-2 text-[15px]">
                    {p.is_primary ? <span className="rounded border border-edge px-1.5 py-0.5 text-muted">{copy.mainContact}</span> : null}
                    {p.for_sign_in ? <span className="rounded border border-edge px-1.5 py-0.5 text-muted">{copy.signIn}</span> : null}
                  </p>
                </div>
              ))}
            </div>
          </Block>

          <Block title={copy.sections.home} className="xl:col-start-2 xl:row-start-1">
            <Facts
              rows={[
                [copy.fields.address, app.address],
                ...(app.locality ? ([[copy.fields.locality, app.locality]] as [string, string][]) : []),
                [copy.fields.pincode, app.pincode],
              ]}
            />
          </Block>

          <Block title={copy.sections.schooling} className="xl:col-start-1 xl:row-start-3">
            <Facts
              rows={
                app.first_time_in_school
                  ? [
                      [copy.fields.firstTime, copy.firstTimeYes],
                      ...latestRecord,
                    ]
                  : [
                      [copy.fields.previousSchool, app.previous_school],
                      [copy.fields.board, app.previous_board],
                      [copy.fields.previousClass, app.previous_class],
                      [copy.fields.previousResult, app.previous_result],
                      [copy.fields.tc, app.tc_status ? copy.tc[app.tc_status] : null],
                      ...latestRecord,
                    ]
              }
            />
            {app.class_x_board || app.class_x_roll_no || app.class_x_marks || app.stream ? (
              <div className="mt-5">
                <h3 className="text-[18px] font-medium text-text">{copy.sections.classX}</h3>
                <Facts
                  rows={[
                    [copy.fields.classXBoard, app.class_x_board],
                    [copy.fields.classXRollNo, app.class_x_roll_no],
                    [copy.fields.classXMarks, app.class_x_marks],
                    [copy.fields.stream, app.stream],
                  ]}
                />
              </div>
            ) : null}
            {app.transfer_reason ? (
              <div className="mt-5">
                <h3 className="text-[18px] font-medium text-text">{copy.sections.transfer}</h3>
                <Facts rows={[[copy.fields.transferReason, app.transfer_reason]]} />
              </div>
            ) : null}
          </Block>

          {entry ? (
            <Block title={copy.entry.heading} className="xl:col-span-2 xl:row-start-4">
              <Claims
                checkHref={`/${school}/admissions/entry-level/claims?session=${app.session_id}&class=${app.class_level_id}`}
                group={(app.entry_group ?? "general") as EntryGroup}
                claims={entry.claims}
                max={entry.max}
                documents={documents.map((d) => d.kind as DocumentKind)}
                copy={copy}
              />
            </Block>
          ) : null}

          {questions ? (
            <Block title={ON_RECORD_WORDS.application.heading} className="xl:col-span-2 xl:row-start-5">
              <FamilyQuestions school={school} questions={questions} staffNames={staffNames} decides={decides} terms={terms} />
            </Block>
          ) : null}

          {/* The form no longer asks these: shown only for an application that holds one, or a parent's no. */}
          {ids.length > 0 ? (
            <Block title={copy.sections.ids} className="xl:col-start-2 xl:row-start-3">
              <Facts rows={ids} />
            </Block>
          ) : null}
        </div>

        <aside className="flex min-w-0 flex-col gap-10">
          <Block title={copy.sections.decide}>
            {app.status === "accepted" && app.student_id ? (
              <p className="text-[15px] leading-[1.55] text-text">
                {copy.decide.accepted}{" "}
                <Link href={`/${school}/students/${app.student_id}`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                  {copy.decide.openRecord}
                </Link>
              </p>
            ) : null}
            {takenBackId ? (
              <p className="mb-5 text-[15px] leading-[1.55] text-text">
                {copy.decide.takenBack}{" "}
                <Link href={`/${school}/students/${takenBackId}`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                  {copy.decide.openRecord}
                </Link>
              </p>
            ) : null}
            {offer && offerLine ? (
              <div className="mb-5">
                <EntryOffer
                  school={school}
                  applicationId={app.id}
                  line={offerLine}
                  open={offer.open}
                  lapsable={offer.open && deadlinePassed(offer.deadline, today)}
                  deadline={offer.deadline ? formatDate(offer.deadline) : null}
                  decides={decides}
                  terms={terms}
                />
              </div>
            ) : null}
            {decides ? (
              <Decisions
                entry={offer ? { open: offer.open } : null}
                school={school}
                applicationId={app.id}
                status={app.status as Status}
                terms={terms}
                testable={testable}
                testResult={app.test_result}
              />
            ) : (
              <>
                <p className="text-[15px] leading-[1.55] text-muted">{copy.decide.adminNote}</p>
                {testable ? (
                  <p className="mt-3 text-[15px] text-text">
                    {copy.test.label}: {app.test_result ?? copy.test.none}
                  </p>
                ) : null}
              </>
            )}
          </Block>

          {parentsNow && signInPerson ? (
            <Block title={copy.parentSignIn.heading}>
              <p className="text-[15px] leading-[1.55] text-text">
                {copy.parentSignIn.chosen(
                  signInPerson.full_name,
                  signInPerson.relation === "guardian" && signInPerson.guardian_relation
                    ? signInPerson.guardian_relation
                    : copy.relations[signInPerson.relation as keyof typeof copy.relations],
                  signInPerson.email ?? "",
                )}
              </p>
              {holders.length > 0 && arrived && arrived !== "failed" ? (
                <p role="status" className="text-[15px] leading-[1.55] text-text">
                  {arrived === "not-emailed"
                    ? copy.parentSignIn.done.notEmailed
                    : arrived === "created"
                      ? copy.parentSignIn.done.created(arrivedAt)
                      : copy.parentSignIn.done.existing(arrivedAt)}
                </p>
              ) : null}
              {holders.length === 0 ? (
                <p className="text-[15px] leading-[1.55] text-text">
                  {copy.parentSignIn.none(childFirst)}
                  {arrived === "failed" ? ` ${copy.parentSignIn.failedOnAccept}` : ""}
                </p>
              ) : (
                holders.map((h) => (
                  <p key={h.guardianId} className="text-[15px] leading-[1.55] text-text">
                    {h.state === "denied"
                      ? copy.parentSignIn.denied(h.name, childFirst, receivedAt(h.at ?? ""))
                      : h.state === "confirmed"
                        ? copy.parentSignIn.confirmed(h.name, childFirst, receivedAt(h.at ?? ""))
                        : copy.parentSignIn.pending(h.name, childFirst)}
                  </p>
                ))
              )}
              {decides ? <GiveSignIn school={school} applicationId={app.id} terms={terms} given={holders.length > 0} /> : null}
              {decides && app.student_id ? (
                <p className="text-[15px] leading-[1.5] text-muted">
                  {copy.parentSignIn.onRecord}{" "}
                  <Link href={`/${school}/students/${app.student_id}`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                    {copy.decide.openRecord}
                  </Link>
                </p>
              ) : null}
            </Block>
          ) : null}

          <Block title={copy.sections.documents}>
            {documents.length === 0 ? (
              <p className="text-[15px] text-muted">{copy.documents.none}</p>
            ) : (
              <>
                <ul className="flex flex-col gap-2">
                  {documents.map((d) => {
                    const what = `${copy.documents.kinds[d.kind as DocumentKind]}${d.n > 1 || d.kind !== "photo" ? `, ${copy.documents.page(d.n)}` : ""}`;
                    const href = links.get(d.storage_path);
                    return (
                      <li key={d.id} className="flex min-w-0 items-center gap-3 text-[15px] text-text">
                        <span className="min-w-0 flex-1">{what}</span>
                        <span className="shrink-0 text-[15px] text-muted">{copy.documents.size(d.size_bytes)}</span>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={copy.documents.openLabel(what)}
                            className="shrink-0 underline underline-offset-4 decoration-muted/60 hover:decoration-text"
                          >
                            {copy.documents.open}
                          </a>
                        ) : (
                          <span className="shrink-0 text-[15px] text-muted">—</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-[15px] text-muted">{links.size === documents.length ? copy.documents.linkNote : copy.documents.couldntOpen}</p>
              </>
            )}
          </Block>

          <Block title={copy.sections.history}>
            <ol className="flex flex-col gap-3 text-[15px]">
              <li className="text-text">
                {copy.history.received}
                <span className="block text-[15px] text-muted">{receivedAt(app.submitted_at)}</span>
              </li>
              {steps.map((s) => (
                <li key={s.id} className="text-text">
                  {s.action === "status" && s.from_status && s.to_status
                    ? `${statusWords[s.from_status as Status]} to ${statusWords[s.to_status as Status]}`
                    : copy.history.testResult(s.note)}
                  {s.action === "status" && s.note ? <span className="block text-muted">{copy.history.note(s.note)}</span> : null}
                  <span className="block text-[15px] text-muted">
                    {receivedAt(s.created_at)}, {s.by_staff_id && staffNames.has(s.by_staff_id) ? copy.history.by(staffNames.get(s.by_staff_id)!) : copy.history.formerStaff}
                  </span>
                </li>
              ))}
            </ol>
          </Block>
        </aside>
      </div>

      <div className="mt-12 max-w-[64rem]">
        <NotesPanel
          slug={school}
          rows={noteRows}
          studentId={null}
          applicationId={app.id}
          boxLabel={NOTES_COPY.boxLabelApplication}
          recordHint={NOTES_COPY.recordHintApplication}
          recordLead={NOTES_COPY.onRecordLeadApplication}
          sourcePlace="application page"
          canWrite={writesNotes}
          isAdmin={isAdminRole(actor.role)}
          today={today}
          marksWrong={false}
        />
      </div>
    </section>
  );
}

/** An entry-level application's group and claims, one row per claim, for the office to check against the originals. */
function Claims({
  checkHref,
  group,
  claims,
  max,
  documents,
  copy,
}: {
  checkHref: string;
  group: EntryGroup;
  claims: ApplicationClaim[];
  max: number;
  documents: DocumentKind[];
  copy: ReturnType<typeof applicationCopy>;
}) {
  const words = copy.entry;
  const total = claims.reduce((sum, c) => sum + (c.points ?? 0), 0);
  const checked = checkedPoints(claims);
  const answer = (c: ApplicationClaim) => {
    if (c.kind === "distance") {
      if (c.locality) return `${c.locality}, ${c.option ?? ""}`.replace(/, $/, "");
      return c.placed ? words.typedPlaced(c.typed ?? "") : words.typed(c.typed ?? "");
    }
    if (c.kind === "girl_child") return words.fromGender;
    // In the order the form asks them.
    const order = (DETAILS[c.kind] ?? []).map((d) => d.key as string);
    const details = Object.entries(c.details)
      .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
      .map(([k, v]) => `${words.details[k as DetailKey] ?? k}: ${k === "parent" ? (copy.relations[v as keyof typeof copy.relations] ?? v) : v}`)
      .join("; ");
    return [c.option && c.option !== "Yes" ? c.option : null, details || null].filter(Boolean).join(". ") || "—";
  };
  const proof = (c: ApplicationClaim) => {
    const how = PROOF[c.kind];
    if (how === "school_records") return words.proofs.school_records;
    if (how === "birth_certificate") return words.proofs.fromForm;
    if (!how) return "—";
    const what = copy.documents.kinds[how];
    return documents.includes(how) ? words.proofs.uploaded(what) : words.proofs.missing(what);
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[15px] text-text">
        <span className="text-muted">{words.group}: </span>
        {words.groups[group] ?? group}
      </p>
      {claims.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-left text-[15px]">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="py-2 pr-4 font-normal">{words.claim}</th>
                <th className="py-2 pr-4 font-normal">{words.answer}</th>
                <th className="py-2 pr-4 font-normal text-right">{words.points}</th>
                <th className="py-2 pr-4 font-normal">{words.proof}</th>
                <th className="py-2 font-normal">{words.checked}</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((c) => (
                <tr key={c.kind} className="border-b border-border/60 align-top">
                  <td className="py-2 pr-4 text-text">{c.label}</td>
                  <td className="py-2 pr-4 text-text [overflow-wrap:anywhere]">{answer(c)}</td>
                  <td className="py-2 pr-4 text-right text-text tabular-nums">{c.points ?? c.placedPoints ?? (c.kind === "distance" ? "—" : words.groupOnly)}</td>
                  <td className="py-2 pr-4 text-muted">{proof(c)}</td>
                  <td className="py-2 text-text">
                    {c.status === "accepted"
                      ? c.placed
                        ? words.checks.placed(c.placed)
                        : c.byRahat
                          ? words.checks.acceptedByRahat
                          : words.checks.accepted
                      : c.status === "refused"
                        ? words.checks.refused(c.reason ? words.reasons[c.reason] : "")
                        : words.checks.toCheck}
                    {c.note ? <span className="block text-[15px] text-muted">{c.note}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="text-[15px] text-text">{max > 0 ? words.total(total, max) : words.lotteryOnly}</p>
      {max > 0 ? (
        <p className="text-[15px] font-medium text-text">
          {checked.toCheck === 0 ? words.checkedTotal(checked.points, max) : words.checkedSoFar(checked.points, checked.toCheck)}
        </p>
      ) : null}
      <p className="text-[15px] text-muted">
        {words.check}{" "}
        <Link href={checkHref} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
          {words.checkLink}
        </Link>
      </p>
    </div>
  );
}

function Block({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col gap-3 ${className}`}>
      <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2]">{title}</h2>
      {children}
    </section>
  );
}

/** Label and value pairs; a missing value says "—". */
function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  return (
    <dl className="mt-1 grid grid-cols-[minmax(8rem,auto)_minmax(0,1fr)] gap-x-6 gap-y-2 text-[15px]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="min-w-0 text-text [overflow-wrap:anywhere]">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Where an entry-level application stands on its latest list, in the office's words (steps 21a and 21b). */
function offerWords(offer: OfferView, status: string, copy: ApplicationCopy, lists: ListsCopy, claims: readonly ApplicationClaim[]): string {
  const words = copy.offer;
  const next = offer.nextOn !== null;
  if (offer.ended) {
    const when = receivedAt(offer.ended.at);
    if (offer.ended.reason === "original_mismatch") {
      return words.ended.original_mismatch(when, claims.find((c) => c.kind === offer.ended!.claimKind)?.label ?? offer.ended.claimKind ?? "", next);
    }
    return words.ended[offer.ended.reason](when, next);
  }
  if (!offer.up || offer.outcome === null) return offer.listOn ? words.notYet(formatDate(offer.listOn)) : words.notOnList;
  const seats = offer.seatGroup ? lists.groupPhrase(offer.seatGroup) : "";
  if (offer.outcome === "offered") {
    if (status === "accepted") return words.admitted(offer.round);
    return offer.deadline ? words.offered(offer.round, seats, formatDate(offer.deadline)) : words.offeredNoDeadline(offer.round, seats);
  }
  if (offer.outcome === "waiting") return words.waiting(offer.round, offer.place ?? 0, seats, next);
  return words.draw(offer.round);
}
