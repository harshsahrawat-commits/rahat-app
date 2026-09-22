"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchChild } from "./parent-api";
import { childPath, type ChildRecord, type Loaded } from "./parent-view";
import { useFamily } from "./FamilyGate";
import { PARENT_COPY } from "./copy";
import { PAGE_GUTTER } from "@/lib/page-frame";
import AttendanceSection from "./AttendanceSection";
import DetailsSection from "./DetailsSection";

/**
 * One child's page: who they are, then each thing the school has shared about
 * them, a section at a time.
 *
 * THE IDENTITY READ DECIDES WHETHER THE PAGE EXISTS. An address can carry any
 * id — a sibling's, a stranger's, a typo — and the identity endpoint answers
 * all the wrong ones with the same 404 in the same words. So nothing else on the
 * page is asked for until that read says this child is the caller's: one refusal
 * on screen, not one per section.
 *
 * Each section then loads on its own, so a slow or failed one never blanks its
 * neighbours.
 *
 * THE PAGE USES THE WHOLE SCREEN (lib/page-frame.ts). Wide screens get what the
 * school records on the left, taking all the room there is, and the child's
 * details in a rail of fixed, readable width on the right. A phone gets one
 * column, in that order.
 */
export default function ChildDashboard({ studentId }: { studentId: string }) {
  const family = useFamily();
  const [record, setRecord] = useState<Loaded<ChildRecord> | null>(null);

  useEffect(() => {
    let live = true;
    setRecord(null);
    void fetchChild(studentId).then((result) => {
      if (live) setRecord(result);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  const listRow = family.children.find((child) => child.id === studentId);

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <div>
        {family.total > 1 ? (
          <nav aria-label={PARENT_COPY.family.switcher} className="-mx-1 mb-8 flex flex-wrap gap-2">
            {family.children.map((child) =>
              child.id === studentId ? (
                <span
                  key={child.id}
                  aria-current="page"
                  className="inline-flex items-center min-h-[44px] px-4 rounded-md bg-text text-bg text-[15px]"
                >
                  {child.fullName}
                </span>
              ) : (
                <Link
                  key={child.id}
                  href={childPath(child.id)}
                  className="inline-flex items-center min-h-[44px] px-4 rounded-md border border-border text-text text-[15px] hover:border-muted/50 transition-colors"
                >
                  {child.fullName}
                </Link>
              ),
            )}
          </nav>
        ) : null}

        {record === null ? (
          <p role="status" aria-live="polite" className="text-muted text-[17px]">
            {PARENT_COPY.loading}
          </p>
        ) : !record.ok ? (
          <div className="max-w-[720px]">
            <h1 className="font-heading font-semibold text-text text-[28px] sm:text-[34px] leading-[1.15] tracking-tight">
              {PARENT_COPY.failed.heading}
            </h1>
            {/* The endpoint's own words, unrewritten. */}
            <p className="mt-4 text-muted text-[17px] leading-[1.6]">{record.error}</p>
            <Link
              href="/parent"
              className="mt-8 inline-flex items-center text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors text-[16px] min-h-[44px]"
            >
              {PARENT_COPY.family.home}
            </Link>
          </div>
        ) : (
          <>
            <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[40px] leading-[1.1] tracking-tight">
              {record.value.fullName}
            </h1>
            {listRow?.classLabel || listRow?.schoolName ? (
              <p className="mt-3 text-[16px] leading-[1.5]">
                {listRow.classLabel ? (
                  <span className="block text-text">{listRow.classLabel}</span>
                ) : null}
                {listRow.schoolName ? (
                  <span className="block text-muted">{listRow.schoolName}</span>
                ) : null}
              </p>
            ) : null}

            <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-14 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-16 2xl:grid-cols-[minmax(0,1fr)_360px] 2xl:gap-24">
              <AttendanceSection studentId={studentId} />
              <DetailsSection child={record.value} schoolName={listRow?.schoolName ?? null} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
