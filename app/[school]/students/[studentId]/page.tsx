import Link from "next/link";
import { classesBackLabel, classesBackPath } from "@/lib/school/child-back";
import { notFound } from "next/navigation";
import { receivedAt } from "@/lib/admissions/applications";
import { arrivalFrom } from "@/lib/admissions/parent-sign-in-arrival";
import { teacherToldFrom } from "@/lib/admissions/teacher-told";
import { readOtherChildren, readParentsOnRecord } from "@/lib/admissions/parent-sign-in-state";
import { can } from "@/lib/permissions/check";
import { codesForChild, staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isUuid } from "@/lib/school/sessions";
import { sectionLabel } from "@/lib/school/labels";
import { isAdminRole } from "@/lib/roles";
import { todayInIndia } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import ChildMarks from "../../marks/ChildMarks";
import { readChildResults } from "../../marks/results";
import ChildRemarks from "../../remarks/ChildRemarks";
import { readChildRemarks } from "../../remarks/read";
import HomeworkList from "@/components/homework/HomeworkList";
import { HOMEWORK_COPY } from "../../homework/copy";
import { readChildHomework, staffHomeworkFile } from "../../homework/read";
import CertificateRequests from "./CertificateRequests";
import ChildDocuments from "./ChildDocuments";
import TeacherToldNote from "../TeacherToldNote";
import ParentSignIn, { type RecordParent } from "./ParentSignIn";
import WhatChanged from "./WhatChanged";
import NotesPanel from "@/components/memory/NotesPanel";
import RahatLines from "@/components/memory/RahatLines";
import { readChildPageLines } from "@/lib/memory/child-page-lines";
import { mayMarkFromAnswer } from "@/lib/memory/shouldnt-have-gone";
import ScrollToHash from "@/components/app/ScrollToHash";
import ChildRides from "@/components/transport/ChildRides";
import { readChildBus } from "@/lib/transport/child-bus";
import { TRANSPORT_WORDS } from "@/lib/transport/words";
import { NOTES_COPY } from "@/components/memory/copy";
import { aboutChild, childTimeline, placeAsOf } from "@/lib/memory/operations";
import { readToldAboutChild } from "@/lib/memory/tellings";
import { timelineLines } from "@/lib/memory/timeline";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import { readChildDocuments } from "@/lib/documents/child-documents";
import { readCertificateRequests } from "@/lib/documents/certificate-request-reads";
import { certificatesToMake, officeActsOn } from "@/lib/documents/certificate-requests";
import { readRequestsAbout, staffMe } from "@/lib/requests/read";
import { showsChildConversations } from "@/lib/requests/on-record";
import { readNames } from "../../messages/names";
import ChildConversations from "./ChildConversations";
import Leaving from "./Leaving";
import { readCertificatesOfThisStay, readLastDayCorrections } from "./last-day-read";
import { istDayOf } from "@/lib/admissions/status-view";
import { readLeaving, transferCertificateFormats } from "@/lib/admissions/leaving";
import { keepsFeesAt } from "@/lib/fees/reads";
import EnteredInError from "./EnteredInError";
import ChildGroups from "./ChildGroups";
import { readChildGroups } from "./groups-read";
import ChildLeaves from "./ChildLeaves";
import ChildEarlyCollection from "./ChildEarlyCollection";
import { readChildCollect } from "@/lib/early-collection/read";
import { readChildLeaves, readMayRecordLeave } from "@/lib/children-leave/read";
import { EMERGENCY_COPY, emergencyRows, ERROR_COPY, FAMILY_DETAILS_COPY, familyChangeLines, FEES_LINK_COPY, moveCopy } from "./copy";
import MoveSection from "./MoveSection";
import PlannedMove from "./PlannedMove";
import { calledOffReason, readSectionMove } from "@/lib/school/section-move";
import { aadhaarShown } from "@/lib/parent/details";
import { seesFullHealth } from "@/lib/school/health-readers";
import ChildHealth from "./ChildHealth";
import { confirmationBox } from "../confirmation";
import FamilyConfirmation from "./FamilyConfirmation";
import { checkLabel, confirmationLine, toChecks, toConfirmation } from "@/lib/parent/confirmation";
import ChildVisits from "./ChildVisits";
import { readChildVisits } from "@/lib/medical-room/reads";
import { readAdmissionEntry, stillFresh } from "@/lib/admissions/entered-in-error";
import { readSchoolFormats } from "@/lib/documents/layouts";
import { readLeaverOwed } from "@/lib/fees/reads";
import { leaverOwedDay } from "@/lib/fees/owed";
import { readCardTerms } from "@/lib/documents/card-records";
import { transferClockState, udiseWaitingFor, type PackageRow } from "@/lib/leaving/transfer-package";
import { alreadyDone } from "@/lib/leaving/correct-last-day";
import { daysOver, familyReadsUntil } from "@/lib/leaving/leaver-days";
import type { FamilyKeeps } from "@/lib/leaving/send-package";
import TransferPackage, { type PackageSend } from "./TransferPackage";
import ChildIds from "./ChildIds";
import FirstAdmission from "./FirstAdmission";
import { readCertificatesLeftAsIs, readClassChoices, readFirstAdmission, readFirstAdmissionCorrections } from "./first-admission-read";

export const metadata = { title: "Student — Rahat" };

/**
 * The school-level student record: one child, as the person looking may see
 * them (the owner's access rule of 3 October 2026, #64). View-only, except
 * the parent's sign-in (docs/admissions.md, step 9a): whoever admits children
 * (the office by default) corrects the email a parent signs in with, gives the
 * sign-in to the child's other parent, or takes it away (ParentSignIn.tsx); the
 * admin sees it. And the child's APAAR ID and PEN, beside the admission number:
 * the admin and whoever admits children read them, and whoever admits children
 * types and corrects them (ChildIds.tsx; the families-own-details plan, P6).
 *
 * Every member of staff finds any child: their name, admission number,
 * Class and Section today, and house, clubs and teams (ChildGroups.tsx). The
 * rest is shown by what reaches this child for the person, as the database
 * answers it: the personal details (date of
 * birth) and the family (the parents' names, and the parents' and guardians'
 * phone numbers and emails) through child_record and child_family_contacts,
 * which give each part only to whoever the rule reaches with
 * "pupils.details" or "pupils.family"; health information by codes_for_child
 * ("health.see", or the medical room's "health.manage"; seesFullHealth()). A
 * teacher holds these for the children she teaches or looks after; the
 * principal, counsellor and office for every child (health: not the office,
 * who see only the emergency box); the admin every child of the school (the
 * owner's rule of 21 November 2026; #1051), and records no health (audit F-003). The page never reads those parts from
 * the child's own row: the tidy-up keeps them out of it for everyone.
 *
 * It shows only what the record itself holds. Details read from photographed
 * forms belonged to the paperwork pipeline, which the owner cut off from
 * Rahat and parked on 2 October 2026 (#210).
 *
 * Marks: the child's published tests the person may see, newest first, with
 * each test's class average (step 1's marks flow). The table rules decide
 * which come back (marks_read; #64): the child's Class teacher and subject
 * teachers, the principal, office and counsellor. The part is left out when
 * there is nothing the person may see, so it never says "none" to someone
 * who simply cannot see them.
 *
 * Homework: what the child's teachers set, as his family reads it, for whoever
 * may read that class's homework (child_homework(); the owner, 22 December
 * 2026), with "Change" for a teacher of the class and the admin. Left out when
 * there is none, as Marks is.
 *
 * Remarks: the remarks about the child the person may read (the table rule
 * on remarks: the writer's own and, for the child's Class teacher, every one
 * not shared yet; once shared, whoever sees the child's details and the
 * admin), with "Write a remark" for whoever writes remarks about the child
 * (step 1's remarks flow).
 *
 * Not shown: the hidden primary/secondary split, which is an internal access
 * rule, not a fact about the child (issue #84).
 *
 * The school is the one in the address, never the person's first staff
 * record, so a child of another school the person works at is not found here
 * (#209).
 *
 * Notes and "What changed" (the memory plan, pull request 6): whoever the
 * details rule reaches writes a note about the child, only for themselves or
 * for the record (read by the staff the rule reaches, never by the family),
 * reads the notes on record, and reads the child's story by date with "See
 * the child as of" a day. The admin, whom the details rule reaches for every
 * child (#1051), does all of that and alone removes a note on record. Both answers come from the database's own reads (memory_about,
 * child_timeline, place_as_of), which answer only what this reader may see.
 * A child's card on My memory and "Read the note" in "For your information"
 * open the page at its notes (#notes), brought into view once the page has
 * streamed in (ScrollToHash).
 *
 * Conversations (requests, capability 3, R6): the person's own conversations
 * about the child, as asker or recipient, and the office's for its clerks,
 * never anyone else's (row-level security; decision 9), with "Write"
 * for whoever the details rule reaches for the child, which opens New
 * message about the child (ChildConversations.tsx).
 *
 * Leave (docs/children-leave.md): the leaves the child's family told the
 * school about, for the child's Class teacher, the principal, the office and
 * the admin, as the table rule answers them; the Class teacher, the office
 * and the admin also record one for a parent who phoned and take one back
 * (ChildLeaves.tsx). The part is left out for everyone else.
 *
 * School bus (docs/transport.md, part 3): which bus takes the child to school
 * and home, for whoever keeps transport, the principal, the admin and the
 * child's Class teacher, as child_bus() answers them. Left out when there is
 * nothing to show (readChildBus()), as at a school that uses no transport.
 *
 * Leaving the school (the documents' signing tail, S3): whoever admits
 * children records the last day and the reason, and once recorded, the
 * office and whoever may issue for the child make the transfer certificate
 * from the school's own format (Leaving.tsx). The part shows the day and the
 * reason to everyone who may read the child's admission. Then the school
 * transfer package shows the office and the admin which documents stand and
 * which still wait, and from the last day takes "UDISE+ done"
 * (TransferPackage.tsx, L8b).
 *
 * Fees: whoever keeps fees and the admin open the child's fees page from
 * here. The Fees pages list only the children in a Section today, so this is
 * the way to a child who left, whose family asks for the yearly fee
 * certificate for income tax after the school's days for a family are over
 * (docs/fees.md, part 9).
 *
 * Moving to another Section (docs/build-plan.md, 4.1): whoever places
 * children in the child's Section and another of the Class this school year
 * (the Section allotment teacher for the Class, or the admin; never the
 * office by default) moves the child from today or plans the move for a later
 * day (MoveSection.tsx), and may call a waiting plan off (PlannedMove.tsx). A
 * move recorded ahead or planned shows under the child's Section for every
 * member of staff, with any reason Rahat could not make it yet, and a plan
 * called off says so for 30 days.
 *
 * Certificates asked for (the office plan's A3): what the child's family
 * asked the school for, for the office and the admin to make, give on paper
 * or decline (CertificateRequests.tsx); left out while they asked for none.
 */

type Row = { label: string; value: string | null; numbers?: true };

/** A part's heading, as the staff pages write theirs. */
const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

function Panel({ heading, rows }: { heading: string; rows: Row[] }) {
  return (
    <section aria-label={heading} className="mt-10">
      <h2 className={H2}>{heading}</h2>
      {/* The whole width (owner's rule; issue #94): three columns on a laptop,
          four on a large monitor. */}
      <dl className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {rows.map(({ label, value, numbers }) => (
          <div key={label}>
            <dt className="text-muted text-[15px]">{label}</dt>
            <dd className={`mt-0.5 text-text text-[18px] whitespace-pre-line break-words${numbers ? " tabular-nums" : ""}`}>{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default async function StudentRecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; studentId: string }>;
  searchParams: Promise<{ from?: string | string[]; back?: string | string[]; signIn?: string | string[]; teacher?: string | string[]; corrected?: string | string[]; asOf?: string | string[] }>;
}) {
  const { school, studentId } = await params;
  const query = await searchParams;
  // What admitting just did to the parent's sign-in (?signIn=, step 9b).
  const arrived = arrivalFrom(query.signIn);
  // And whether the Class teacher was emailed about the child (?teacher=, #324).
  const teacherTold = teacherToldFrom(query.teacher);
  const teacherCorrected = teacherToldFrom(query.corrected);
  // A mistyped or cut-short address names no child: say so, rather than let
  // the look-up fail and offer a "Try again" that can never work (#202).
  if (!isUuid(studentId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;
  const today = todayInIndia();

  const student = readData(
    await supabase
      .from("students")
      .select("id, full_name, admission_no, archived_at")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  if (!student) notFound();

  const isAdmin = isAdminRole(actor.role);
  // Who is reading, so a document they issued themselves says "by you".
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [settings, codes, record, place, homework, results, remarks, issued, conversations, leaving, entry, childLeaves, mayRecordLeave, ownChild, keepsFees, childCollect, bus, groups] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    codesForChild(actor, studentId),
    supabase.rpc("child_record", { p_student: studentId }),
    supabase
      .from("enrollments")
      .select("id, admission_id, section_id, session_id, valid_from, valid_to, status, roll_no, sections(name, class_level_id, class_levels(name, short_name))")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
    readChildHomework(actor, studentId),
    readChildResults(actor, studentId),
    readChildRemarks(actor, studentId),
    readChildDocuments(supabase, { schoolId, studentId, userId: user?.id ?? "" }),
    // The person's own conversations about the child (requests, R6): row-level
    // security keeps them to the two sides.
    staffMe(supabase, actor.staffId).then((me) => readRequestsAbout(supabase, schoolId, me, { studentId })),
    // The child's newest admission, as the person may read it: when and why they left.
    readLeaving(supabase, { schoolId, studentId }),
    // Whether that admission can still be taken back as entered in error, or was (#575).
    readAdmissionEntry(supabase, { schoolId, studentId }),
    // The child's leaves, for whoever may read them; anyone else is answered none (docs/children-leave.md).
    readChildLeaves(supabase, { schoolId, userId: actor.userId, studentId }).then(readData),
    // And whether the person records one: the child's Class teacher today, the office or the admin.
    readMayRecordLeave(supabase, { schoolId, studentId }).then(readData),
    // And whether the child is the person's own: a parent's telling is saved as the family's, from this page too.
    supabase.rpc("is_guardian_of", { s: schoolId, stu: studentId }).then(readData),
    keepsFeesAt(actor),
    // Early collection: the school's rule, the child's list and his collections, for whoever reads them (docs/early-collection.md).
    readChildCollect(supabase, { schoolId, studentId }).then(readData),
    // The child's bus, for whoever may read it, at a school that uses transport (docs/transport.md, part 3).
    readChildBus(supabase, { schoolId, studentId, today }).then(readData),
    // The house, clubs and teams the child is in today, which every member of staff reads.
    readChildGroups(supabase, schoolId, studentId, today),
  ]);
  const placeNow = readData(place);
  // One row for a member of staff of the child's school (the page found the child, so they are).
  const details = (readData(record) ?? [])[0] ?? null;
  const sees = {
    details: details?.sees_details === true,
    family: details?.sees_family === true,
    health: seesFullHealth(isAdmin, codes),
  };
  const contacts = sees.family
    ? (readData(await supabase.rpc("child_family_contacts", { p_student: studentId })) ?? [])
    : [];
  // What the family changed in these details, newest first (audit F-010): child_detail_changes() gives each line only
  // to whoever reads that detail, so a person who reads neither part is not asked.
  const familyChanges =
    sees.details || sees.family ? familyChangeLines(readData(await supabase.rpc("child_detail_changes", { p_student: studentId })) ?? [], contacts, today) : [];
  // The "In an emergency" box: every member of staff of the school reads it
  // (child_emergency_card(), Harsh, 14 December 2026), the full Health part
  // below stays with those who care for the child.
  const emergency = (readData(await supabase.rpc("child_emergency_card", { p_student: studentId })) ?? [])[0] ?? null;
  // The full Health part: his standing facts and the dated notes beside them
  // (the families-own-details plan, P3); whether the person works in the
  // medical room, who alone changes the facts here (schools_i_record_health()
  // with health.manage for him, as student_health_update decides,
  // 20261221200000; the family changes them from their own page); and whether
  // the database would save a note of theirs (staff_may_add_health_note(),
  // 20261222135000), asked rather than worked out here, because the medical
  // room cannot read his last day.
  const [health, healthNotes, recordsHealth, mayNoteHealth] = sees.health
    ? await Promise.all([
        supabase
          .from("student_health")
          .select("blood_group, conditions, allergies, medicines, notes")
          .eq("school_id", schoolId)
          .eq("student_id", studentId)
          .maybeSingle()
          .then(readData),
        supabase
          .from("student_health_notes")
          .select("id, body, written_by_name, noted_at")
          .eq("school_id", schoolId)
          .eq("student_id", studentId)
          .order("noted_at", { ascending: false })
          .then(readData),
        codes.includes("health.manage")
          ? supabase.rpc("schools_i_record_health").then((r) => (readData(r) ?? []).includes(schoolId))
          : Promise.resolve(false),
        supabase.rpc("staff_may_add_health_note", { p_student: studentId }).then((r) => readData(r) === true),
      ])
    : [null, null, false, false];

  // His visits to the medical room, for the same readers (medical_visits' read rule, 20261223200000).
  const visits = sees.health ? await readChildVisits(actor, studentId) : null;

  const section = placeNow?.sections?.class_levels
    ? sectionLabel(
        { name: placeNow.sections.class_levels.name, shortName: placeNow.sections.class_levels.short_name },
        placeNow.sections.name,
      )
    : null;
  // The parent's sign-in, for whoever changes it and for the admin: who signs
  // in and what each has answered, and each parent's other children, whom a
  // change to their sign-in also reaches.
  const canChange = can(actor, "pupils.admit");
  // Whether they admit children for this child: the permission can be given for some Classes, or taken away for some
  // (#1814). It decides Record leaving, taking the admission back, the APAAR ID and PEN and the transfer package.
  const admitsChild = canChange && readData(await supabase.rpc("i_admit_child", { p_student: studentId })) === true;
  const signIns = canChange || isAdmin ? await readParentsOnRecord(supabase, schoolId, studentId) : [];
  const otherChildren = canChange ? await readOtherChildren(supabase, schoolId, signIns.map((p) => p.guardianId), studentId) : {};
  // The child's APAAR ID and PEN (the families-own-details plan, P6): child_ids() answers the admin and whoever
  // admits children for him, and nobody else on the staff, so nobody else is asked; whoever is answered types them.
  const childIds = admitsChild || isAdmin ? ((readData(await supabase.rpc("child_ids", { p_student: studentId })) ?? [])[0] ?? null) : null;
  const recordParents: RecordParent[] = signIns.map(({ at, ...p }) => ({
    ...p,
    atWords: at ? receivedAt(at) : null,
    others: otherChildren[p.guardianId] ?? [],
  }));
  // Whether the family confirmed his details this session, and the office's open asks to check one (the families
  // plan, P5): for whoever reads his details or family, and whoever admits children (family_confirm_reader()).
  // Only while he is at the school, and "Ask family" only for whoever admits children for him, not for others only.
  const box = confirmationBox({
    archived: Boolean(student.archived_at),
    leftOn: leaving?.leftOn ?? null,
    readsLastDay: isAdmin || canChange || codes.includes("pupils.details"),
    placedToday: placeNow !== null,
    admits: isAdmin || codes.includes("pupils.admit"),
    today,
  });
  const readsConfirmation = box.shown && (sees.details || sees.family || box.mayAsk);
  const [confirmationRow, openChecks] = readsConfirmation
    ? await Promise.all([
        supabase.rpc("child_details_confirmation", { p_student: studentId }).then(readData),
        supabase.rpc("child_detail_checks", { p_student: studentId }).then(readData),
      ])
    : [null, null];
  const confirmation = toConfirmation((confirmationRow ?? [])[0] ?? null);
  const hidden = !sees.details || !sees.family || !sees.health;
  // Leaving: "Record leaving" for whoever admits children for him while the child is
  // admitted; once left, the transfer certificate for the office and for
  // whoever may issue for the child, from the school's certificates.
  const mayRecordLeaving = admitsChild && leaving?.admitted === true && !student.archived_at;
  // The family's open notice that the child is leaving, which fills in Record leaving (docs/leaving-plan.md, Part 1).
  const familyNotice = mayRecordLeaving
    ? readData(
        await supabase
          .from("child_leaving_notices")
          .select("last_day, reason, new_school, told_by_name, told_at")
          .eq("school_id", schoolId)
          .eq("student_id", studentId)
          .is("taken_back_at", null)
          .is("settled_at", null)
          .maybeSingle(),
      )
    : null;
  // An admission entered in error (#575) is not a child who left: the record
  // says so in its own words, and no transfer certificate is made for it.
  const backPath = classesBackPath(school, query.from);
  const takenBack = entry.error;
  // The child's first admission, as certificates print it, and its corrections (#1895, option B): for the admin and
  // whoever admits children for him, who read his admissions; "Correct" for whoever admits him while it stands, who is
  // also shown the certificates a correction leaves as they are, and the school's Classes to choose from.
  const mayCorrectAdmission = admitsChild && !takenBack;
  const [firstAdmission, admissionCorrections, classChoices, leftAsIs] =
    admitsChild || isAdmin
      ? await Promise.all([
          readFirstAdmission(supabase, { schoolId, studentId }),
          readFirstAdmissionCorrections(supabase, { schoolId, studentId }),
          mayCorrectAdmission ? readClassChoices(supabase, schoolId) : [],
          mayCorrectAdmission ? readCertificatesLeftAsIs(supabase, { schoolId, studentId }) : { printed: [], signing: [] },
        ])
      : [null, [], [], { printed: [], signing: [] }];
  // "Admitted by mistake?" for whoever admits children, while the admission is fresh enough to take back.
  const mayTakeBack = admitsChild && !student.archived_at && entry.open !== null && stillFresh(entry.open, today);
  // A child admitted from a coming day has no Section today, but the take-back still writes to the Class teacher of the
  // Section they are to join, so the line before the tap names that Section (#907).
  const comingPlace =
    mayTakeBack && !section
      ? readData(
          await supabase
            .from("enrollments")
            .select("sections(name, class_levels(name, short_name))")
            .eq("school_id", schoolId)
            .eq("student_id", studentId)
            .gt("valid_from", today)
            .order("valid_from", { ascending: true })
            .limit(1)
            .maybeSingle(),
        )
      : null;
  const comingSection = comingPlace?.sections?.class_levels
    ? sectionLabel({ name: comingPlace.sections.class_levels.name, shortName: comingPlace.sections.class_levels.short_name }, comingPlace.sections.name)
    : null;
  // What the family still owes up to the last day, recorded or told, for whoever keeps fees and sees the Leaving part (audit F-021, item d55).
  const leaverDay = leaverOwedDay({ takenBack: Boolean(takenBack), leftOn: leaving?.leftOn ?? null, toldLastDay: familyNotice?.last_day ?? null });
  const leaverOwed = leaverDay ? await readLeaverOwed(actor, studentId, leaverDay) : null;
  const mayMakeTc = Boolean(leaving?.leftOn) && !takenBack && (admitsChild || issued.kinds.includes("certificate"));
  // The certificates his family asked for (the office plan's A3), for the office and the admin.
  const certificateRequests = canChange ? await readCertificateRequests(actor, studentId) : [];
  const mayMakeRequested = certificateRequests.some(officeActsOn);
  const formats = mayMakeTc || mayMakeRequested ? await readSchoolFormats(supabase, schoolId) : [];
  const tcFormats = mayMakeTc ? transferCertificateFormats(formats) : [];
  const requestFormats = mayMakeRequested ? certificatesToMake(formats) : [];
  const tcTerms = [...tcFormats, ...requestFormats].some((f) => f.needs.term) ? await readCardTerms(supabase, schoolId, today, leaving?.leftOn ? studentId : undefined) : { terms: [], first: null };
  const terms = termsFor(settings);
  // The school transfer package (L8b): for the office and the admin (who holds pupils.admit) once the last day is
  // recorded, with "UDISE+ done" from that day until marked (migration 20261202120000).
  const packageRows: PackageRow[] =
    admitsChild && leaving?.leftOn && !takenBack
      ? ((readData(await supabase.rpc("transfer_package", { p_school: schoolId, p_student: studentId })) ?? []) as PackageRow[])
      : [];
  const packageDay = packageRows[0];
  // Which of his APAAR ID and PEN the cover page would leave blank, while it is still to come (reading 3 of the L8 plan).
  const coverToCome = packageRows.some((r) => r.part === "cover_page" && r.applies && !r.ready);
  const idsMissing = coverToCome ? (readData(await supabase.rpc("transfer_ids_missing", { p_school: schoolId, p_student: studentId })) ?? []) : [];
  // Whether Rahat's clock will still make his progress record and cover page (transfer_packages_due()): the card
  // promises them only then.
  const rahatToCome = packageRows.some((r) => (r.part === "progress_record" || r.part === "cover_page") && r.applies && !r.ready);
  const prefixSet = rahatToCome
    ? Boolean(readData(await supabase.from("document_settings").select("number_prefix").eq("school_id", schoolId).maybeSingle())?.number_prefix)
    : true;
  const clock = packageDay ? transferClockState(packageDay.last_day, today, prefixSet) : "on";
  // Until when the family keeps the package in Documents: the recorded last day plus the school's days for families
  // (family_window_open()), so the page never says they still have it once their days are over (#1572 review).
  const familyKeeps: FamilyKeeps | null = leaving?.leftOn
    ? {
        until: familyReadsUntil(leaving.leftOn, settings.familyLeaverAccessDays),
        over: daysOver(leaving.leftOn, settings.familyLeaverAccessDays, today),
      }
    : null;
  // The reminder speaks only from the last day on. A mark is read whatever the day is: it stays when the day is
  // corrected to one still to come, and "Correct" then names it (#1871).
  const udiseDue = packageDay ? packageDay.last_day <= today : false;
  let udise: "waiting" | { on: string } | null = null;
  if (packageDay?.recorded) {
    const waiting = udiseDue ? (readData(await supabase.rpc("transfer_udise_waiting", { p_school: schoolId })) ?? []) : [];
    if (udiseWaitingFor(waiting, studentId, packageDay.last_day)) udise = "waiting";
    else {
      // The mark of this leaving only: releases are kept per admission, and his newest admission is the one that ended.
      const admission = readData(
        await supabase
          .from("student_admissions")
          .select("id")
          .eq("school_id", schoolId)
          .eq("student_id", studentId)
          .is("entered_in_error_at", null)
          .order("admitted_on", { ascending: false })
          .limit(1)
          .maybeSingle(),
      );
      const marked = admission
        ? readData(
            await supabase
              .from("transfer_udise_releases")
              .select("marked_at")
              .eq("school_id", schoolId)
              .eq("admission_id", admission.id)
              .maybeSingle(),
          )
        : null;
      if (marked) udise = { on: istDayOf(marked.marked_at) };
    }
  }
  // Each time the package was emailed to the new school (L9) during his newest stay, newest first, with who sent
  // it: a child admitted again does not show the sends of an earlier leaving under this one.
  const stayFrom = packageDay?.recorded
    ? readData(
        await supabase
          .from("student_admissions")
          .select("admitted_on")
          .eq("school_id", schoolId)
          .eq("student_id", studentId)
          .is("entered_in_error_at", null)
          .order("admitted_on", { ascending: false })
          .limit(1)
          .maybeSingle(),
      )?.admitted_on
    : null;
  const sendRows = packageDay?.recorded
    ? (readData(
        await supabase
          .from("transfer_package_sends")
          .select("id, to_email, issue_ids, sent_by_staff_id, sent_at")
          .eq("school_id", schoolId)
          .eq("student_id", studentId)
          .gte("sent_at", stayFrom ? `${stayFrom}T00:00:00+05:30` : "1970-01-01T00:00:00Z")
          .order("sent_at", { ascending: false })
          .limit(20),
      ) ?? [])
    : [];
  const senderIds = [...new Set(sendRows.flatMap((r) => (r.sent_by_staff_id ? [r.sent_by_staff_id] : [])))];
  const senders =
    senderIds.length > 0 ? (readData(await supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", senderIds)) ?? []) : [];
  const senderName = new Map(senders.map((p) => [p.id, p.full_name] as const));
  const packageSends: PackageSend[] = sendRows.map((r) => ({
    id: r.id,
    toEmail: r.to_email,
    sentAt: r.sent_at,
    documents: r.issue_ids.length,
    byName: r.sent_by_staff_id ? (senderName.get(r.sent_by_staff_id) ?? null) : null,
  }));
  // "Correct" beside a recorded last day (#1871), for whoever records the leaving; the corrections already made show
  // to whoever may read the leaving (student_last_days_staff_read answers anyone else none).
  const mayCorrectLastDay = admitsChild && Boolean(leaving?.leftOn) && !takenBack && !student.archived_at;
  const certificates = mayCorrectLastDay ? await readCertificatesOfThisStay(supabase, { schoolId, studentId, stayFrom: stayFrom ?? null }) : { characters: [], signings: [] };
  const lastDayCorrections = leaving?.leftOn && !takenBack ? await readLastDayCorrections(supabase, { schoolId, studentId, leftOn: leaving.leftOn }) : [];
  // Leave: recording is for a child on the roll; the part shows to whoever records or has a leave to read.
  const leaves = childLeaves ?? [];
  const recordsLeave = mayRecordLeave === true && !student.archived_at;
  const leaveShown = recordsLeave || leaves.length > 0;
  // Moving the child to another Section of the Class (lib/school/section-move.ts): a move recorded ahead or planned
  // for everyone, and the form or "Call off" for whoever places children in both Sections (the Section allotment
  // teacher, the admin).
  const {
    pending: movePending,
    plan: movePlan,
    calledOff: moveCalledOff,
    move,
  } = await readSectionMove(supabase, {
    schoolId,
    studentId,
    place: placeNow
      ? {
          id: placeNow.id,
          admission_id: placeNow.admission_id,
          section_id: placeNow.section_id,
          session_id: placeNow.session_id,
          valid_from: placeNow.valid_from,
          valid_to: placeNow.valid_to,
          status: placeNow.status,
          class_level_id: placeNow.sections?.class_level_id ?? null,
        }
      : null,
    today,
    mayPlace: can(actor, "pupils.place") && !student.archived_at && !entry.error,
  });

  // Early collection shows once the school names who may collect, or when a collection is on record; while it is off,
  // only the office and the admin see it, so they know why "Collect early" is missing (F-100 c).
  const collectShown =
    childCollect !== null && (childCollect.rule !== null || childCollect.collections.length > 0 || isAdmin || codes.includes("pupils.admit"));

  // Memory (the memory plan, pull request 6). Whoever the details rule
  // reaches writes notes about the child, reads the notes on record and the
  // child's story by date, the admin included for every child (#1051); the
  // admin alone removes a note on record. The database answers only what
  // this reader may see.
  const writes = codes.includes("pupils.details");
  const memoryShown = writes || isAdmin;
  const first = student.full_name.trim().split(/\s+/)[0] || student.full_name;
  const asked = typeof query.asOf === "string" && dayWithWeekday(query.asOf) ? query.asOf : "";
  const [noteRows, events, placeThen, told, rahatLines, marksWrongAnswer] = memoryShown
    ? await Promise.all([
        aboutChild(supabase, schoolId, studentId),
        writes ? childTimeline(supabase, schoolId, studentId) : Promise.resolve([]),
        writes && asked ? placeAsOf(supabase, schoolId, studentId, asked) : Promise.resolve(null),
        // What the family was told about the notes on record (memory's idea B).
        readToldAboutChild(supabase, schoolId, studentId),
        // Rahat's lines repeating notes, and pattern lines with proof: the
        // database hands this reader only those it may read (20261214030000).
        readChildPageLines(supabase, schoolId, studentId, first, school, new Date()),
        // "Shouldn't have gone" under what Rahat told the family on its own: the child's Class
        // teacher and the admin alone (Harsh, 16 December 2026), as the database decides it.
        supabase.rpc("may_mark_telling_wrong", { p_school: schoolId, p_student: studentId }).then(readData),
      ])
    : [[], [], null, new Map(), { lines: [], patterns: [] }, false];
  const askedWords = asked ? (dayWithWeekday(asked) ?? asked) : "";
  // "Write" for whoever the details rule reaches for the child,
  // as send_request() checks; the part shows when there is that or a
  // conversation (lib/requests/on-record.ts).
  const mayWriteAbout = writes && !student.archived_at;
  const conversationsShown = showsChildConversations(conversations.length, mayWriteAbout);
  const conversationNames = conversationsShown && conversations.length > 0 ? await readNames(actor, conversations) : null;
  const asOfAnswer = asked
    ? placeThen
      ? NOTES_COPY.asOfPlace(askedWords, first, placeThen.section, placeThen.class_teacher)
      : NOTES_COPY.asOfNone(askedWords, first, terms.Section)
    : null;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <ScrollToHash />
      <div>
        {/* Opened from a Section's pages in Classes: back to that page, named by the page when it gave a name (#1424), otherwise by the Section (#540). */}
        <Link
          href={backPath ?? `/${school}/students`}
          className="text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
        >
          {backPath ? `← ${classesBackLabel(query.back) ?? section ?? "Classes"}` : "← Students"}
        </Link>

        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
            {student.full_name}
          </h1>
          {student.archived_at ? (
            <span className="text-muted text-[15px]">{takenBack ? ERROR_COPY.tag : "archived"}</span>
          ) : null}
        </div>
        {takenBack ? (
          <div className="mt-4 flex max-w-[80ch] flex-col gap-1 rounded-md border border-edge bg-bg px-4 py-3 text-[15px] leading-[1.55] text-text">
            <p>{ERROR_COPY.was(first, dayInWords(takenBack.on) ?? takenBack.on, takenBack.by)}</p>
            {takenBack.admissionNo ? <p className="text-muted">{ERROR_COPY.number(takenBack.admissionNo)}</p> : null}
            {takenBack.note ? <p className="text-muted">{ERROR_COPY.wrong(takenBack.note)}</p> : null}
          </div>
        ) : null}
        {teacherTold && canChange ? <TeacherToldNote told={teacherTold} /> : null}
        {teacherCorrected && canChange && takenBack ? <TeacherToldNote told={teacherCorrected} correction /> : null}

        <dl className="mt-8 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          <div>
            <dt className="text-muted text-[15px]">Admission number</dt>
            <dd className="mt-0.5 text-text text-[18px] tabular-nums">{student.admission_no ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted text-[15px]">{`${terms.Class} and ${terms.Section}`}</dt>
            <dd className="mt-0.5 text-text text-[18px]">{section ?? `Not in a ${terms.Section} today`}</dd>
            {movePending ?? movePlan ? (
              <dd className="mt-0.5 text-muted text-[15px]">
                {moveCopy(terms).pending((movePending ?? movePlan)!.toLabel, dayWithWeekday((movePending ?? movePlan)!.firstDay) ?? (movePending ?? movePlan)!.firstDay)}
              </dd>
            ) : null}
            {movePlan?.refusal && section ? <dd className="mt-0.5 max-w-[40ch] text-muted text-[15px]">{moveCopy(terms).notYet(movePlan.refusal, section)}</dd> : null}
            {moveCalledOff ? (
              <dd className="mt-0.5 max-w-[40ch] text-muted text-[15px]">
                {moveCopy(terms).calledOff(moveCalledOff.toLabel, dayWithWeekday(moveCalledOff.firstDay) ?? moveCalledOff.firstDay, calledOffReason(moveCalledOff.reason, Boolean(leaving?.leftOn)))}
              </dd>
            ) : null}
          </div>
          {placeNow?.roll_no ? (
            <div>
              <dt className="text-muted text-[15px]">Roll number</dt>
              <dd className="mt-0.5 text-text text-[18px] tabular-nums">{placeNow.roll_no}</dd>
            </div>
          ) : null}
          {admitsChild || isAdmin ? (
            <FirstAdmission
              school={school}
              studentId={studentId}
              first={first}
              admission={firstAdmission}
              corrections={admissionCorrections}
              canCorrect={mayCorrectAdmission}
              classes={classChoices}
              leftAsIs={leftAsIs}
              today={today}
            />
          ) : null}
          {childIds ? (
            <ChildIds
              school={school}
              studentId={studentId}
              first={first}
              ids={{ apaar: childIds.apaar_id, pen: childIds.pen }}
              canChange={admitsChild && !takenBack}
            />
          ) : null}
          <ChildGroups school={school} groups={groups} terms={terms} />
          {keepsFees ? (
            <div>
              <dt className="text-muted text-[15px]">{FEES_LINK_COPY.label}</dt>
              <dd className="mt-0.5 text-[18px]">
                <a href={`/${school}/fees/children/${studentId}`} aria-label={FEES_LINK_COPY.aria(first)} className="text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary">
                  {FEES_LINK_COPY.open}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>

        {emergency ? (
          <>
            <Panel heading={EMERGENCY_COPY.heading} rows={emergencyRows(emergency)} />
            <p className="mt-2 text-[15px] text-muted">{EMERGENCY_COPY.hint(first)}</p>
          </>
        ) : null}

        {bus ? (
          <section id="bus" aria-labelledby="bus-heading" className="mt-10 scroll-mt-6">
            <h2 id="bus-heading" className={H2}>
              {TRANSPORT_WORDS.childBus}
            </h2>
            <div className="mt-4">
              <ChildRides rides={bus} />
            </div>
          </section>
        ) : null}

        {memoryShown ? (
          // Two columns on a laptop and wider: the notes, and the story by date.
          <div className="mt-12 grid items-start gap-12 xl:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]">
            <NotesPanel
              slug={school}
              rows={noteRows}
              studentId={studentId}
              applicationId={null}
              boxLabel={NOTES_COPY.boxLabelChild}
              recordHint={NOTES_COPY.recordHintChild(first)}
              recordLead={NOTES_COPY.onRecordLeadChild(first)}
              sourcePlace="child page"
              canWrite={writes}
              isAdmin={isAdmin}
              today={today}
              told={told}
              marksWrong={mayMarkFromAnswer(marksWrongAnswer)}
            />
            {writes ? (
              <WhatChanged
                action={`/${school}/students/${studentId}`}
                lines={timelineLines(events)}
                asOf={asked}
                answer={asOfAnswer}
              />
            ) : null}
          </div>
        ) : null}

        {memoryShown ? (
          <div className="mt-12">
            <RahatLines slug={school} first={first} lines={rahatLines.lines} patterns={rahatLines.patterns} told={rahatLines.told} marksWrong={mayMarkFromAnswer(marksWrongAnswer)} />
          </div>
        ) : null}

        {sees.details ? (
          <Panel
            heading={FAMILY_DETAILS_COPY.personal}
            rows={[
              { label: FAMILY_DETAILS_COPY.dateOfBirth, value: details?.date_of_birth ? formatDate(details.date_of_birth) : null },
              { label: FAMILY_DETAILS_COPY.aadhaar, value: details?.aadhaar ? aadhaarShown(details.aadhaar) : null, numbers: true },
              { label: FAMILY_DETAILS_COPY.address, value: details?.address ?? null },
            ]}
          />
        ) : null}
        {sees.family ? (
          <>
            <Panel
              heading="Family"
              rows={[
                { label: "Father's name", value: details?.father_name ?? null },
                { label: "Mother's name", value: details?.mother_name ?? null },
              ]}
            />
            <div className="mt-6">
              <p className="text-muted text-[15px]">Parents and guardians on record</p>
              {contacts.length === 0 ? (
                <p className="mt-1 text-[15px] text-muted">None recorded yet.</p>
              ) : (
                <ul className="mt-2 grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {contacts.map((c) => (
                    <li key={c.guardian_id} className="text-[18px] leading-[1.5] text-text">
                      <span className="block">
                        {c.full_name}
                        {c.relation ? <span className="text-muted">{`, ${c.relation}`}</span> : null}
                        {c.is_primary_contact ? <span className="text-muted"> (main contact)</span> : null}
                      </span>
                      {c.phone ? <span className="block tabular-nums">{c.phone}</span> : null}
                      {c.email ? <span className="block break-all">{c.email}</span> : null}
                      {c.pan ? <span className="block text-muted text-[15px]">{FAMILY_DETAILS_COPY.pan(c.pan)}</span> : null}
                      {c.blood_group ? <span className="block text-muted text-[15px]">{FAMILY_DETAILS_COPY.bloodGroup(c.blood_group)}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : null}
        {sees.details || sees.family ? (
          <section aria-labelledby="family-changes-heading" className="mt-10">
            <h2 id="family-changes-heading" className={H2}>
              {FAMILY_DETAILS_COPY.changes}
            </h2>
            <p className="mt-2 text-[15px] text-muted">{FAMILY_DETAILS_COPY.changesHint}</p>
            {familyChanges.length === 0 ? (
              <p className="mt-3 text-[15px] text-muted">{FAMILY_DETAILS_COPY.noChanges}</p>
            ) : (
              <ul aria-label={FAMILY_DETAILS_COPY.changes} className="mt-4 grid gap-x-10 gap-y-4 lg:grid-cols-2 2xl:grid-cols-3">
                {familyChanges.map((c) => (
                  <li key={c.id} className="text-[15px] leading-[1.5]">
                    <span className="block text-text text-[18px] whitespace-pre-line break-words">{c.what}</span>
                    {c.was ? <span className="block text-muted whitespace-pre-line break-words">{c.was}</span> : null}
                    <span className="block text-muted">{c.by}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
        {confirmation ? (
          <FamilyConfirmation
            school={school}
            studentId={studentId}
            line={confirmationLine(confirmation)}
            reason={confirmation.confirmedAt ? null : confirmation.reason}
            checks={toChecks(openChecks ?? []).map((c) => ({ id: c.id, label: checkLabel(c.field), by: c.askedBy, note: c.note }))}
            mayAsk={box.mayAsk}
          />
        ) : null}
        {/* A taken-back record names a child who never joined: no welcome goes out from it, and its panel
            only takes a sign-in away (#894). It stays while the record has parents, also once nobody signs
            in, so "Done" is still there to read after the last sign-in is taken away. */}
        {(canChange || isAdmin) && (!takenBack || recordParents.length > 0) ? (
          <ParentSignIn
            school={school}
            studentId={studentId}
            child={student.full_name.trim().split(/\s+/)[0] || student.full_name}
            parents={recordParents}
            canChange={canChange}
            isAdmin={isAdmin}
            arrived={takenBack ? null : arrived}
            takenBack={Boolean(takenBack)}
          />
        ) : null}
        {sees.health ? (
          <ChildHealth
            school={school}
            studentId={studentId}
            facts={health ?? null}
            notes={(healthNotes ?? []).map((n) => ({ id: n.id, body: n.body, byName: n.written_by_name, when: receivedAt(n.noted_at) }))}
            // Both as the database decides: the facts as student_health_update
            // lets the medical room, a note as staff_may_add_health_note() says
            // (none by the admin, none once he is archived or past his last day).
            records={recordsHealth}
            mayNote={mayNoteHealth}
          />
        ) : null}
        {visits ? <ChildVisits visits={visits} today={today} /> : null}

        {homework.length > 0 ? (
          <section aria-label={HOMEWORK_COPY.child.heading} className="mt-10">
            <h2 className={H2}>{HOMEWORK_COPY.child.heading}</h2>
            <HomeworkList
              items={homework}
              today={today}
              none={HOMEWORK_COPY.child.none}
              fileAt={staffHomeworkFile}
              open={(p) => (p.mayChange ? `/${school}/homework/${p.id}?child=${studentId}` : null)}
              wide
            />
          </section>
        ) : null}

        {results.length > 0 ? <ChildMarks school={school} results={results} /> : null}

        <ChildRemarks school={school} studentId={studentId} remarks={remarks} writes={codes.includes("remarks.write")} />

        {conversationsShown ? (
          <ChildConversations
            school={school}
            studentId={studentId}
            first={first}
            requests={conversations}
            names={conversationNames ?? { children: new Map(), staff: new Map(), myDepartments: new Map(), admin: false }}
            staffId={actor.staffId}
            today={today}
            mayWrite={mayWriteAbout}
          />
        ) : null}

        {leaveShown ? (
          <ChildLeaves school={school} studentId={studentId} first={first} today={today} leaves={leaves} mayRecord={recordsLeave} ownChild={ownChild === true} />
        ) : null}

        {move ? <MoveSection school={school} studentId={studentId} first={first} move={move} today={today} terms={terms} /> : null}
        {movePlan?.mayCallOff && section ? (
          <PlannedMove school={school} studentId={studentId} first={first} fromLabel={section} plan={movePlan} terms={terms} />
        ) : null}

        {collectShown && childCollect ? (
          <ChildEarlyCollection school={school} studentId={studentId} first={first} today={today} collect={childCollect} />
        ) : null}

        {!takenBack && (mayRecordLeaving || leaving?.leftOn) ? (
          <Leaving
            school={school}
            studentId={studentId}
            first={first}
            leaving={leaving}
            mayRecord={mayRecordLeaving}
            told={
              familyNotice
                ? {
                    lastDay: familyNotice.last_day,
                    reason: familyNotice.reason,
                    newSchool: familyNotice.new_school,
                    toldByName: familyNotice.told_by_name,
                    toldOn: istDayOf(familyNotice.told_at),
                  }
                : null
            }
            noticeDays={settings.familyNoticeDays}
            owed={leaverOwed}
            familyDays={settings.familyLeaverAccessDays}
            corrections={lastDayCorrections}
            correct={mayCorrectLastDay ? { alreadyDone: alreadyDone({ rows: packageRows, characters: certificates.characters, udise, sends: packageSends, signings: certificates.signings }) } : null}
            tc={mayMakeTc ? { formats: tcFormats, terms: tcTerms.terms, firstTerm: tcTerms.first } : null}
            today={today}
          />
        ) : null}

        {packageRows.length > 0 && familyKeeps ? (
          <TransferPackage school={school} studentId={studentId} first={first} rows={packageRows} clock={clock} udise={udiseDue ? udise : null} idsMissing={idsMissing} sends={packageSends} familyKeeps={familyKeeps} />
        ) : null}

        {mayTakeBack ? <EnteredInError school={school} studentId={studentId} first={first} place={section ?? comingSection} /> : null}

        {certificateRequests.length > 0 ? (
          <CertificateRequests school={school} first={first} requests={certificateRequests} formats={requestFormats} terms={tcTerms.terms} firstTerm={tcTerms.first} />
        ) : null}

        {sees.details || isAdmin || issued.documents.length > 0 || issued.signed.length > 0 || issued.family.length > 0 ? (
          <ChildDocuments
            school={school}
            schoolId={schoolId}
            studentId={studentId}
            first={first}
            documents={issued.documents}
            signed={issued.signed}
            family={issued.family}
            mayIssue={issued.mayIssue}
            kinds={issued.kinds}
          />
        ) : null}

        {hidden ? (
          <p className="mt-10 max-w-[70ch] text-[15px] leading-[1.55] text-muted">
            A child's other details are for the staff who teach or look after them.
          </p>
        ) : null}
      </div>
    </section>
  );
}
