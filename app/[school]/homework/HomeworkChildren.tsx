"use client";

/**
 * The children one piece of homework is for, beside its form: from the day
 * it is due its teacher taps "Not done" beside a child who did not do it, and
 * taps again to take that back (Harsh, 22 December 2026). Only that child's
 * family reads it, on his page. Rahat marks nobody by itself, so a child
 * without a mark is never called missing.
 *
 * Each tap is kept at once, without a Save. The box turns as it is pressed;
 * when Rahat could not keep it, it turns back and the reason stands beside
 * the child. A second press on the same child waits for the first.
 *
 * Where a family handed the work in through Rahat, the day and the photos or
 * PDFs stand under the child's name, also before the due day, when nobody can
 * be marked yet (`mayMark` false). Nothing says who did not hand it in online:
 * he may have handed it in on paper.
 */

import { useState } from "react";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import { markHomeworkNotDone } from "@/app/actions/homework";
import { HomeworkFileLinks } from "@/components/homework/HomeworkFileLinks";
import { handedInLine } from "@/lib/homework/by-day";
import { staffHandedInFile } from "@/lib/homework/rules";
import { HOMEWORK_COPY } from "./copy";
import type { HomeworkChild } from "./read";

const COPY = HOMEWORK_COPY.children;

export default function HomeworkChildren({
  slug,
  homeworkId,
  childrenOfIt,
  mayMark,
}: {
  slug: string;
  homeworkId: string;
  childrenOfIt: readonly HomeworkChild[];
  mayMark: boolean;
}) {
  const [marked, setMarked] = useState<ReadonlySet<string>>(() => new Set(childrenOfIt.filter((c) => c.notDone).map((c) => c.id)));
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});

  async function mark(child: HomeworkChild) {
    const notDone = !marked.has(child.id);
    const turn = (to: boolean) => setMarked((all) => withOrWithout(all, child.id, to));
    turn(notDone);
    setSaving((all) => withOrWithout(all, child.id, true));
    setErrors((all) => {
      const rest = { ...all };
      delete rest[child.id];
      return rest;
    });
    let error: string | null;
    try {
      const result = await markHomeworkNotDone(slug, { homeworkId, studentId: child.id, notDone });
      error = result.ok ? null : result.error;
    } catch {
      // The request itself failed: said beside the child, never as the app's error page (#1016).
      error = HOMEWORK_COPY.refusals.tryAgain;
    }
    if (error !== null) {
      turn(!notDone);
      setErrors((all) => ({ ...all, [child.id]: error }));
    }
    setSaving((all) => withOrWithout(all, child.id, false));
  }

  return (
    <div className="@container">
      <ul className="mt-4 grid gap-x-10 border-t border-border @2xl:grid-cols-2 @5xl:grid-cols-3">
        {childrenOfIt.map((child) => (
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
              <CheckChip checked={marked.has(child.id)} readOnly={saving.has(child.id)} onChange={() => void mark(child)}>
                <span>
                  {COPY.notDone}
                  <span className="sr-only">{`: ${child.name}`}</span>
                </span>
              </CheckChip>
            ) : null}
            {errors[child.id] ? (
              <p role="alert" className="basis-full pl-12 text-[15px] leading-[1.5] text-primary-hover">
                {errors[child.id]}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function withOrWithout(all: ReadonlySet<string>, id: string, has: boolean): ReadonlySet<string> {
  const next = new Set(all);
  if (has) next.add(id);
  else next.delete(id);
  return next;
}
