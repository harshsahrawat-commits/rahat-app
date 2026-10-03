import Link from "next/link";
import { notFound } from "next/navigation";
import { codesForChild, staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isUuid } from "@/lib/school/sessions";
import { sectionLabel } from "@/lib/school/labels";
import { isAdminRole } from "@/lib/roles";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";

export const metadata = { title: "Student — Rahat" };

/**
 * The school-level student record: one child, as the person looking may see
 * them (the owner's access rule of 3 October 2026, #64). View-only.
 *
 * Every member of staff finds any child: their name, admission number, and
 * Class and Section today. The rest is shown by what reaches this child for
 * the person, as the database answers it (codes_for_child): the personal
 * details (date of birth) with "pupils.details", the family (the parents'
 * names) with "pupils.family", and health information with "health.manage".
 * A teacher holds these for the children she teaches or looks after; the
 * principal, counsellor and office for every child (health: not the office);
 * the admin sees every record of the school and changes none (the owner, 3
 * October 2026). Health is read through its own table, whose rules the
 * database keeps; the parents' phone numbers and emails join the family
 * panel when the family's own rules are rebuilt.
 *
 * It shows only what the record itself holds. Details read from photographed
 * forms belonged to the paperwork pipeline, which the owner cut off from
 * Rahat and parked on 2 October 2026 (#210).
 *
 * Not shown: the hidden primary/secondary split, which is an internal access
 * rule, not a fact about the child (issue #84).
 *
 * The school is the one in the address, never the person's first staff
 * record, so a child of another school the person works at is not found here
 * (#209).
 */

type Row = { label: string; value: string | null; numbers?: true };

/** A part's heading, as the staff pages write theirs. */
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.2] tracking-tight";

function Panel({ heading, rows }: { heading: string; rows: Row[] }) {
  return (
    <section aria-label={heading} className="mt-10">
      <h2 className={H2}>{heading}</h2>
      {/* The whole width (owner's rule; issue #94): three columns on a laptop,
          four on a large monitor. */}
      <dl className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {rows.map(({ label, value, numbers }) => (
          <div key={label}>
            <dt className="text-muted text-[13px]">{label}</dt>
            <dd className={`mt-0.5 text-text text-[16px]${numbers ? " tabular-nums" : ""}`}>{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default async function StudentRecordPage({
  params,
}: {
  params: Promise<{ school: string; studentId: string }>;
}) {
  const { school, studentId } = await params;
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
      .select("id, full_name, admission_no, date_of_birth, father_name, mother_name, archived_at")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  if (!student) notFound();

  const isAdmin = isAdminRole(actor.role);
  const [settings, codes, place] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    codesForChild(actor, studentId),
    supabase
      .from("enrollments")
      .select("roll_no, sections(name, class_levels(name, short_name))")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const placeNow = readData(place);
  const sees = {
    details: isAdmin || codes.includes("pupils.details"),
    family: isAdmin || codes.includes("pupils.family"),
    health: isAdmin || codes.includes("health.manage"),
  };
  const health = sees.health
    ? readData(
        await supabase
          .from("student_health")
          .select("blood_group, conditions, allergies, notes")
          .eq("school_id", schoolId)
          .eq("student_id", studentId)
          .maybeSingle(),
      )
    : null;

  const section = placeNow?.sections?.class_levels
    ? sectionLabel(
        { name: placeNow.sections.class_levels.name, shortName: placeNow.sections.class_levels.short_name },
        placeNow.sections.name,
      )
    : null;
  const hidden = !sees.details || !sees.family || !sees.health;
  const terms = termsFor(settings);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <div>
        <Link
          href={`/${school}/students`}
          className="text-muted text-[14px] hover:text-text underline underline-offset-4 decoration-muted/40"
        >
          ← Students
        </Link>

        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <h1 className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
            {student.full_name}
          </h1>
          {student.archived_at ? (
            <span className="text-muted text-[13px]">archived</span>
          ) : null}
        </div>

        <dl className="mt-8 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          <div>
            <dt className="text-muted text-[13px]">Admission number</dt>
            <dd className="mt-0.5 text-text text-[16px] tabular-nums">{student.admission_no ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted text-[13px]">{`${terms.Class} and ${terms.Section}`}</dt>
            <dd className="mt-0.5 text-text text-[16px]">{section ?? `Not in a ${terms.Section} today`}</dd>
          </div>
          {placeNow?.roll_no ? (
            <div>
              <dt className="text-muted text-[13px]">Roll number</dt>
              <dd className="mt-0.5 text-text text-[16px] tabular-nums">{placeNow.roll_no}</dd>
            </div>
          ) : null}
        </dl>

        {sees.details ? <Panel heading="Personal details" rows={[{ label: "Date of birth", value: student.date_of_birth }]} /> : null}
        {sees.family ? (
          <Panel
            heading="Family"
            rows={[
              { label: "Father's name", value: student.father_name },
              { label: "Mother's name", value: student.mother_name },
            ]}
          />
        ) : null}
        {sees.health ? (
          health ? (
            <Panel
              heading="Health"
              rows={[
                { label: "Blood group", value: health.blood_group },
                { label: "Conditions", value: health.conditions },
                { label: "Allergies", value: health.allergies },
                { label: "Notes", value: health.notes },
              ]}
            />
          ) : (
            <section aria-label="Health" className="mt-10">
              <h2 className={H2}>Health</h2>
              <p className="mt-3 text-[15px] text-muted">Nothing recorded yet.</p>
            </section>
          )
        ) : null}

        {hidden ? (
          <p className="mt-10 max-w-[70ch] text-[14px] leading-[1.55] text-muted">
            A child's other details are for the staff who teach or look after them.
          </p>
        ) : null}
      </div>
    </section>
  );
}
