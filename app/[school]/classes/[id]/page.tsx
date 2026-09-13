import Link from "next/link";
import { notFound } from "next/navigation";
import AddStudentRow from "@/components/app/AddStudentRow";
import ArchivedRosterRow from "@/components/app/ArchivedRosterRow";
import RosterRow from "@/components/app/RosterRow";
import ShowArchivedToggle from "@/components/app/ShowArchivedToggle";
import { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { canAccessClass, currentSchoolId } from "@/lib/supabase/access";

// Static metadata would emit "Roster — Rahat" in the tab even when the
// layout calls notFound() (cross-tenant access, archived class, etc.) —
// the body renders 404 but the tab still says "Roster". Resolve title
// at request time so the not-found case shows a matching tab title.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!(await canAccessClass(id))) {
    return { title: "Page not found — Rahat" };
  }
  return { title: "Roster — Rahat" };
}

export default async function RosterPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; id: string }>;
  searchParams: Promise<{ archived?: string }>;
}) {
  const { school, id } = await params;
  const { archived } = await searchParams;
  const showArchived = archived === "1";
  const supabase = await createClient();

  // Defense-in-depth: scope every read by school_id even though RLS
  // already enforces it, matching the student-profile page.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  // Always fetch active students for the main list. Also count archived
  // students so the toggle knows whether to render — a separate `count`
  // query is cheaper than fetching rows we'd discard.
  const [activeResult, archivedCountResult] = await Promise.all([
    supabase
      .from("class_roster")
      .select("id, roll_no, admission_no, full_name, position, verified_at")
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("class_roster")
      .select("id", { count: "exact", head: true })
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .not("archived_at", "is", null),
  ]);

  // A genuine read error throws (→ couldn't-load) rather than rendering the
  // "No students yet." empty state on what is actually an outage.
  // class_roster is a view, so Postgres types every column nullable. For an
  // enrolled student id/full_name are always present — coerce to the honest shape.
  const list = (readData(activeResult) ?? []) as Array<{
    id: string;
    roll_no: string | null;
    admission_no: string | null;
    full_name: string;
    verified_at: string | null;
  }>;
  const archivedCount = readCount(archivedCountResult);

  // Only fetch archived rows when the toggle is on. Ordered by archive
  // time (most-recently archived first) — the teacher's mental model is
  // "the one I just removed" so newest archive at top.
  const archivedList = (showArchived
    ? readData(
        await supabase
          .from("class_roster")
          .select("id, roll_no, admission_no, full_name, archived_at")
          .eq("class_id", id)
          .eq("school_id", schoolId)
          .not("archived_at", "is", null)
          .order("archived_at", { ascending: false }),
      ) ?? []
    : []) as Array<{
    id: string;
    roll_no: string | null;
    admission_no: string | null;
    full_name: string;
    archived_at: string | null;
  }>;

  // Hide the toggle when nothing is archived AND the user hasn't already
  // turned it on via URL — keeps fresh-class UI uncluttered. The OR keeps
  // it visible when the URL says ?archived=1 even after the last restore,
  // so the teacher can flip it back off from the UI.
  const showToggle = archivedCount > 0 || showArchived;

  return (
    <section className="px-6 md:px-10 py-10 md:py-14">
      <div className="max-w-[1080px] mx-auto">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
              Roster
            </h2>
            <p className="mt-2 text-muted text-[15px]">
              {list.length} {list.length === 1 ? "student" : "students"}
            </p>
          </div>

          <div className="flex items-center gap-4 flex-wrap">
            {showToggle ? (
              <ShowArchivedToggle
                classId={id}
                showArchived={showArchived}
                archivedCount={archivedCount}
              />
            ) : null}
            <Link
              href={`/${school}/classes/${id}/import`}
              className="inline-flex items-center justify-center bg-bg text-text border border-border font-medium rounded-md transition-colors duration-150 hover:border-muted/60 min-h-[40px] px-4 text-[14px]"
            >
              Import roster
            </Link>
          </div>
        </div>

        {list.length > 0 || archivedList.length > 0 ? (
          <ul className="mt-8 divide-y divide-border border border-border rounded-md overflow-hidden">
            {list.map((s) => (
              <RosterRow
                key={s.id}
                student={{
                  id: s.id,
                  roll_no: s.roll_no,
                  admission_no: s.admission_no,
                  full_name: s.full_name,
                  verified_at: s.verified_at,
                }}
                classId={id}
              />
            ))}
            {archivedList.length > 0 ? (
              <li
                aria-hidden="true"
                className="bg-surface/40 px-4 py-2 text-muted/80 text-[12px] uppercase tracking-wider font-medium"
              >
                Archived
              </li>
            ) : null}
            {archivedList.map((s) => (
              <ArchivedRosterRow
                key={s.id}
                student={{
                  id: s.id,
                  roll_no: s.roll_no,
                  admission_no: s.admission_no,
                  full_name: s.full_name,
                }}
                classId={id}
              />
            ))}
          </ul>
        ) : (
          <div className="mt-8 bg-surface border border-border rounded-md p-8 text-center">
            <h3 className="font-heading font-semibold text-text text-[18px] md:text-[20px]">
              No students yet.
            </h3>
            <p className="mt-3 text-muted text-[15px] max-w-[440px] mx-auto">
              Add your first student below, or paste your full class list at
              once with{" "}
              <Link
                href={`/${school}/classes/${id}/import`}
                className="text-primary underline underline-offset-4 hover:no-underline"
              >
                Import roster
              </Link>
              .
            </p>
          </div>
        )}

        <div className="mt-6">
          <AddStudentRow classId={id} />
        </div>
      </div>
    </section>
  );
}
