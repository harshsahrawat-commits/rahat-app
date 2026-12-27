"use client";

/**
 * The children one piece of homework is for, beside its form: from the day
 * it is due its teacher taps "Not done" beside a child who did not do it, and
 * taps again to take that back (Harsh, 22 December 2026). His family reads it
 * on his page, and so do the staff who see his homework; no other family
 * does. Rahat marks nobody by itself, so a child without a mark is never
 * called missing.
 *
 * Each tap is kept at once, without a Save. The box turns as it is pressed;
 * when Rahat could not keep it, it turns back and the reason stands beside
 * the child. A child tapped again while the first tap is on its way ends as
 * the last tap left him.
 *
 * A tap goes to an address of its own, never as a server action, so one still
 * on its way when the teacher opens another page arrives (#1633). When no
 * answer comes, Rahat may or may not have kept it, so the tap is sent again,
 * which is safe to repeat, and is given up only after some tries. The marks
 * live in marks.ts, so a page opened again goes on with the same taps. The
 * list says "Saving…" until Rahat holds them all, the browser asks before it
 * closes the page with one unsaved, and a Save waits.
 *
 * Where a family handed the work in through Rahat, the day and the photos or
 * PDFs stand under the child's name, also before the due day, when nobody can
 * be marked yet (`mayMark` false). Nothing says who did not hand it in online:
 * he may have handed it in on paper.
 */

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import { HomeworkFileLinks } from "@/components/homework/HomeworkFileLinks";
import { handedInLine } from "@/lib/homework/by-day";
import { staffHandedInFile } from "@/lib/homework/rules";
import { useFormAtWork } from "./OneAtATime";
import { HOMEWORK_COPY } from "./copy";
import { NO_MARKS, isSaving, leaveMarks, markShown, marksOf, onMarks, tapNotDone } from "./marks";
import type { HomeworkChild } from "./read";

const COPY = HOMEWORK_COPY.children;

export default function HomeworkChildren({
  slug,
  homeworkId,
  childrenOfIt,
  drawnAt,
  mayMark,
}: {
  slug: string;
  homeworkId: string;
  childrenOfIt: readonly HomeworkChild[];
  /** The server's moment before this page was read, which tells whether it knows of a mark. */
  drawnAt: number;
  mayMark: boolean;
}) {
  const router = useRouter();
  const formAtWork = useFormAtWork();
  const marks = useSyncExternalStore(onMarks, () => marksOf(homeworkId), () => NO_MARKS);

  useEffect(() => {
    const hold = (e: BeforeUnloadEvent) => {
      if (isSaving(marksOf(homeworkId))) e.preventDefault();
    };
    window.addEventListener("beforeunload", hold);
    return () => {
      window.removeEventListener("beforeunload", hold);
      leaveMarks(homeworkId);
    };
  }, [homeworkId]);

  function tap(child: HomeworkChild) {
    if (!formAtWork.current) void tapNotDone({ slug, homeworkId, child, drawnAt }, () => router.refresh());
  }

  return (
    <div className="@container">
      {mayMark ? (
        <p role="status" className="mt-1 min-h-6 text-[15px] leading-6 text-muted">
          {isSaving(marks) ? COPY.saving : marks.saved ? COPY.saved : ""}
        </p>
      ) : null}
      <ul className="mt-2 grid gap-x-10 border-t border-border @2xl:grid-cols-2 @5xl:grid-cols-3">
        {childrenOfIt.map((child) => {
          const { notDone, reason } = markShown(marks, child, drawnAt);
          return (
            <li key={child.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border py-2">
              <span className="w-8 shrink-0 text-[15px] text-muted tabular-nums">{child.rollNo ?? ""}</span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-[18px] text-text">{child.name}</p>
                {child.handedIn ? (
                  <>
                    <p className="mt-1 text-[15px] text-muted">{handedInLine(child.handedIn)}</p>
                    <HomeworkFileLinks label={`Handed in for ${child.name}`} files={child.handedIn.files} at={staffHandedInFile} />
                  </>
                ) : null}
              </div>
              {mayMark ? (
                <CheckChip checked={notDone} onChange={() => tap(child)}>
                  {/* Spoken whole, in one piece: a hidden half beside the words puts a space before the colon. */}
                  <span aria-hidden="true">{COPY.notDone}</span>
                  <span className="sr-only">{`${COPY.notDone}: ${child.name}`}</span>
                </CheckChip>
              ) : null}
              {reason ? (
                <p role="alert" className="basis-full pl-12 text-[15px] leading-[1.5] text-primary-hover">
                  {reason}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
