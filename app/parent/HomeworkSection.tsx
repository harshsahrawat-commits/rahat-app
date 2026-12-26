"use client";

import { useEffect, useState } from "react";
import HomeworkList from "@/components/homework/HomeworkList";
import type { ChildHomework } from "@/lib/parent/homework";
import { homeworkItems } from "./homework-view";
import { fetchHomework, homeworkFileAt } from "./parent-api";
import type { Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";

const COPY = PARENT_COPY.homework;

/**
 * A child's homework on their page (the owner, 22 December 2026): what the
 * teachers of the child's own classes set, under the day it is due, soonest
 * first, then the last 30 days folded away. Each piece carries its subject,
 * the teacher's words, any worksheets and photos to open, their name and the
 * day they set it, and says when it was changed since.
 *
 * A child who has left keeps only what was set before; with nothing there the
 * section goes, since no homework is coming.
 */
export default function HomeworkSection({
  studentId,
  childName,
  left,
}: {
  studentId: string;
  childName: string;
  left: boolean;
}) {
  const [result, setResult] = useState<Loaded<ChildHomework> | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    void fetchHomework(studentId).then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  if (left && result?.ok && result.value.homework.length === 0) return null;
  return (
    // "homework" is where a line about new homework will open.
    <section id="homework" aria-labelledby="homework-heading" className="scroll-mt-6">
      <h2 id="homework-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {COPY.heading}
      </h2>
      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : (
        <HomeworkList
          items={homeworkItems(result.value)}
          today={result.value.today}
          none={COPY.none(childName)}
          fileAt={(fileId) => homeworkFileAt(studentId, fileId)}
          wide
        />
      )}
    </section>
  );
}
