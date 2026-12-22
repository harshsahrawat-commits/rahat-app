"use client";

import { useCallback } from "react";
import Link from "next/link";
import { fetchAttendanceRules, fetchChild } from "./parent-api";
import { failedHeading, leftSchool } from "./parent-view";
import { useFamily } from "./FamilyGate";
import { PARENT_COPY } from "./copy";
import { PAGE_GUTTER } from "@/lib/page-frame";
import ScrollToHash from "@/components/app/ScrollToHash";
import { todayWords } from "@/lib/waiting/child-attendance";
import AskTheSchool from "./AskTheSchool";
import AttendanceSection from "./AttendanceSection";
import BusSection from "./BusSection";
import CertificatesSection from "./CertificatesSection";
import HomeworkSection from "./HomeworkSection";
import LeaveSection from "./LeaveSection";
import ConsentAnswer from "./ConsentAnswer";
import EarlyCollectionSection from "./EarlyCollectionSection";
import DetailsSection from "./DetailsSection";
import DocumentsSection from "./DocumentsSection";
import LeavingSection from "./LeavingSection";
import MedicalRoomSection from "./MedicalRoomSection";
import RemarksSection from "./RemarksSection";
import ResultsSection from "./ResultsSection";
import GroupsSection from "./GroupsSection";
import FamilyLists from "./FamilyLists";
import { useParentLists } from "./ParentLists";
import { useReadAgain } from "./use-read-again";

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
 * Under the child's name, "Ask Ritu Sharma" and "Ask office", each
 * opening New message about the child (AskTheSchool.tsx; requests, R5).
 *
 * ON TOP, what concerns the parent today (the owner, 29 October 2026): one
 * quiet line with today's mark ("Today: Present, marked at 9:10 am in 4-A's
 * register"), then "Waiting for you" and "For your information" for this
 * child alone (FamilyLists.tsx), then "Homework", what the child's teachers set
 * and the day it is due, which a family opens the page for on a school evening
 * (HomeworkSection.tsx; the owner, 22 December 2026), then the child's bus,
 * when they ride one (BusSection.tsx; docs/transport.md, part 3), then
 * "Leave", where the parent tells the school ahead that the child will be
 * away (LeaveSection.tsx;
 * docs/children-leave.md), then "Early collection", who may collect the
 * child at reception and the family's list where the family keeps it
 * (EarlyCollectionSection.tsx; docs/early-collection.md), then the register. An item about the
 * register opens it here (#register), once the page and the lists are in.
 * The child's results follow (ResultsSection.tsx): a chart per subject and
 * every test shared (step 1's marks flow). Then the remarks their teachers
 * wrote for each parent-teacher meeting, once the Class teacher has shared
 * them (RemarksSection.tsx, step 1's remarks flow). Then the house, clubs and
 * teams the child is in, if any (GroupsSection.tsx). Then the child's visits to
 * the medical room (MedicalRoomSection.tsx). Then the documents the
 * school issued for the child and showed the family, each to download
 * (DocumentsSection.tsx, the documents' core, pull request 10, part c).
 * Then "Ask for a certificate", where the parent asks the office for one and
 * sees where it has got to (CertificatesSection.tsx; the office plan's A3).
 * Last, "Leaving the school", where the parent tells the school the child is
 * leaving (LeavingSection.tsx; docs/leaving-plan.md, Part 1).
 *
 * A CHILD WHO HAS LEFT (docs/leaving-plan.md, Part 8): from the day after
 * his last day the page says so under his name, with the last day his family
 * reads it (the school's days on, 90 by default), and "Leaving the school" goes, since his leaving is
 * already recorded. "Leave" keeps only the leaves still waiting for their
 * reason, with "Give reason", so the family can still do what "Waiting
 * for you" asks of them; with none waiting it goes too, since there are no
 * school days left to tell the school about. Everything else stays to read,
 * and "Ask" offers the office and the principal, as his address book does now.
 *
 * A brother or sister is one row away in the side menu (ParentSideMenu.tsx),
 * which lists each child by name, so the page carries no row of its own.
 *
 * THE PAGE USES THE WHOLE SCREEN (lib/page-frame.ts). Wide screens get what the
 * school records on the left, taking all the room there is, and the child's
 * details in a rail of fixed, readable width on the right. A phone gets one
 * column, in that order.
 */
export default function ChildDashboard({ studentId }: { studentId: string }) {
  const family = useFamily();
  const readRecord = useCallback(() => fetchChild(studentId), [studentId]);
  // After the family changes the child's name the heading reads it again; a failed read keeps what is on screen.
  const [record, rereadRecord, putRecord] = useReadAgain(readRecord);
  // A saved name shows at once, from the save's answer; the record is read again as well.
  const nameChanged = (fullName?: string) => {
    if (fullName && record?.ok) putRecord({ ...record.value, fullName });
    void rereadRecord();
  };

  // The child's attendance rules, read once for the page: the register shows where the child stands and the
  // leave form counts a leave against them. Read again after a leave is told or taken back (docs/attendance-rules.md).
  const readRules = useCallback(() => fetchAttendanceRules(studentId), [studentId]);
  const [rules, rereadRules] = useReadAgain(readRules);

  const listRow = family.children.find((child) => child.id === studentId);
  const left = leftSchool(listRow);
  const { lists } = useParentLists();
  const today = lists?.ok ? (lists.value.children.find((c) => c.studentId === studentId)?.today ?? null) : null;

  return (
    <section data-page-school={record?.ok ? record.value.schoolId : undefined} className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <div>
        {record === null ? (
          <p role="status" aria-live="polite" className="text-muted text-[18px]">
            {PARENT_COPY.loading}
          </p>
        ) : !record.ok ? (
          <div className="max-w-[720px]">
            <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
              {failedHeading(record)}
            </h1>
            {/* The endpoint's own words, unrewritten. */}
            <p className="mt-4 text-muted text-[18px] leading-[1.6]">{record.error}</p>
            <Link
              href="/parent"
              className="mt-8 inline-flex items-center text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors text-[18px] min-h-[44px]"
            >
              {PARENT_COPY.family.home}
            </Link>
          </div>
        ) : (
          <>
            <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">
              {record.value.fullName}
            </h1>
            {listRow?.classLabel || listRow?.schoolName ? (
              <p className="mt-3 text-[18px] leading-[1.5]">
                {listRow.classLabel ? (
                  <span className="block text-text">{listRow.classLabel}</span>
                ) : null}
                {listRow.schoolName ? (
                  <span className="block text-muted">{listRow.schoolName}</span>
                ) : null}
              </p>
            ) : null}
            {left ? (
              <div className="mt-5 max-w-[720px] border-l-2 border-edge pl-4 text-[18px] leading-[1.5]">
                <p className="text-text">
                  {PARENT_COPY.left.lastDayWas}
                  {left.lastDay}.
                </p>
                <p className="mt-1 text-muted">
                  {PARENT_COPY.left.readUntil}
                  {left.readsUntil}
                  {PARENT_COPY.left.readUntilEnd}
                </p>
              </div>
            ) : null}
            {today ? <p className="mt-4 text-muted text-[18px] leading-[1.5]">{todayWords(today)}</p> : null}
            <AskTheSchool studentId={studentId} childName={firstName(record.value.fullName)} />

            <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-14 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-16 2xl:grid-cols-[minmax(0,1fr)_360px] 2xl:gap-24">
              <div className="min-w-0 space-y-14">
                <FamilyLists studentId={studentId} />
                <HomeworkSection studentId={studentId} childName={firstName(record.value.fullName)} left={left !== null} />
                <BusSection studentId={studentId} />
                <LeaveSection
                  studentId={studentId}
                  childName={firstName(record.value.fullName)}
                  rules={rules}
                  onToldChanged={rereadRules}
                  left={left !== null}
                />
                <EarlyCollectionSection studentId={studentId} childName={firstName(record.value.fullName)} />
                <AttendanceSection studentId={studentId} childName={firstName(record.value.fullName)} rules={rules} />
                <ResultsSection studentId={studentId} childName={firstName(record.value.fullName)} />
                <RemarksSection studentId={studentId} childName={firstName(record.value.fullName)} />
                <GroupsSection studentId={studentId} childName={firstName(record.value.fullName)} />
                <MedicalRoomSection studentId={studentId} />
                <DocumentsSection studentId={studentId} childName={firstName(record.value.fullName)} />
                <CertificatesSection studentId={studentId} childName={firstName(record.value.fullName)} left={left !== null} />
                {left ? null : <LeavingSection studentId={studentId} childName={firstName(record.value.fullName)} recordedLastDay={listRow?.lastDay ?? null} />}
              </div>
              <div className="flex flex-col gap-12">
                <DetailsSection
                  studentId={studentId}
                  child={record.value}
                  schoolId={record.value.schoolId}
                  schoolName={listRow?.schoolName ?? null}
                  left={left !== null}
                  onNameChanged={nameChanged}
                />
                <ConsentAnswer studentId={studentId} />
              </div>
            </div>
            {lists !== null ? <ScrollToHash settle /> : null}
          </>
        )}
      </div>
    </section>
  );
}

/** "Aarav" from "Aarav Sharma", for the sections that speak of the child by name. */
function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}
