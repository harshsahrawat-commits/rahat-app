"use client";

import Link from "next/link";
import { useParams, useSelectedLayoutSegment } from "next/navigation";
import ArchiveClassButton from "./ArchiveClassButton";
import ClassTabs from "./ClassTabs";

type ClassRow = {
  id: string;
  name: string;
  subject: string;
  academic_year: string;
};

/**
 * Renders the class-level header + tabs + archive button around its children,
 * EXCEPT when the active sub-route is a student profile. Drilling into one
 * student is a zoom-in to a different hierarchy level — showing class-scoped
 * "Attendance / Marks / Analysis" tabs above a single student's record mixes
 * two mental models and was confusing in user testing. The student profile
 * page renders its own breadcrumb back to the class.
 */
export default function ClassChrome({
  classRow,
  children,
}: {
  classRow: ClassRow;
  children: React.ReactNode;
}) {
  const { school } = useParams<{ school: string }>();
  const segment = useSelectedLayoutSegment();
  if (segment === "students") {
    return <section>{children}</section>;
  }

  return (
    <div>
      <section className="px-6 md:px-10 pt-10 md:pt-14 pb-6 border-b border-border">
        <div className="max-w-[1080px] mx-auto">
          <Link
            href={`/${school}`}
            className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[14px] inline-flex items-center gap-1 transition-colors duration-150"
          >
            ← All classes
          </Link>

          <div className="mt-3 flex items-baseline gap-3 flex-wrap">
            <h1 className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
              {classRow.name}
            </h1>
            <p className="text-muted text-[16px]">
              {classRow.subject} &middot; {classRow.academic_year}
            </p>
          </div>

          <ArchiveClassButton classId={classRow.id} className={classRow.name} />
        </div>
      </section>

      <ClassTabs classId={classRow.id} />

      <section>{children}</section>
    </div>
  );
}
