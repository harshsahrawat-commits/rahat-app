"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { answerLine, type ConsentChild } from "@/lib/parent/consent";
import { fetchConsent } from "./parent-api";
import { consentPath } from "./parent-view";
import { PARENT_COPY } from "./copy";

/**
 * On the child's page: the answer this parent gave on keeping the child's
 * record in Rahat, and "Change", so taking a yes back is as near as giving it
 * was (docs/parents-consent.md). Nothing while nobody is asked, and nothing
 * when it could not be read: the rest of the page does not wait on it.
 */
export default function ConsentAnswer({ studentId }: { studentId: string }) {
  const [answer, setAnswer] = useState<ConsentChild["answer"]>(null);
  useEffect(() => {
    let live = true;
    setAnswer(null);
    void fetchConsent().then((read) => {
      if (live && read.ok) setAnswer(read.value.children.find((c) => c.studentId === studentId)?.answer ?? null);
    });
    return () => {
      live = false;
    };
  }, [studentId]);
  if (!answer) return null;
  return (
    <section aria-labelledby="consent-heading">
      <h2 id="consent-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {PARENT_COPY.consent.heading}
      </h2>
      <p className="mt-3 text-text text-[18px] leading-[1.6]">{answerLine(answer)}</p>
      <p className="mt-1 text-muted text-[15px] leading-[1.6]">{PARENT_COPY.consent.about}</p>
      <Link
        href={consentPath(studentId)}
        className="mt-2 inline-flex min-h-[44px] items-center text-text text-[16px] font-medium underline underline-offset-4 decoration-muted hover:decoration-text"
      >
        {PARENT_COPY.consent.change}
      </Link>
    </section>
  );
}
