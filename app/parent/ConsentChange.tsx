"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { consentToChange, type Consent } from "@/lib/parent/consent";
import { fetchConsent } from "./parent-api";
import { childPath, type Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";
import ConsentPage from "./ConsentPage";

/**
 * The consent page again, for one child, to change the answer: from "Change"
 * on the child's page, or from the card of a child whose pages a "Don't
 * agree" closed. It reads for itself and stands outside the family gate,
 * because a parent who said no has no family page to come from.
 */
export default function ConsentChange({ studentId }: { studentId: string | null }) {
  const router = useRouter();
  const [consent, setConsent] = useState<Loaded<Consent> | null>(null);
  // How many times the page has changed under the parent: each time it is drawn afresh and says so.
  const [changed, setChanged] = useState(0);
  const read = useCallback(async () => setConsent(await fetchConsent(true)), []);
  useEffect(() => {
    void read();
  }, [read]);

  const group = consent?.ok ? consentToChange(consent.value, studentId) : null;
  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      {consent === null ? (
        <p role="status" aria-live="polite" className="text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !consent.ok || group === null ? (
        <div className="max-w-[720px]">
          <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
            {consent.ok ? PARENT_COPY.failed.notYours : PARENT_COPY.failed.heading}
          </h1>
          <p className="mt-4 text-muted text-[18px] leading-[1.6]">{consent.ok ? PARENT_COPY.consent.none : consent.error}</p>
          <Link
            href="/parent"
            className="mt-8 inline-flex items-center text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors text-[18px] min-h-[44px]"
          >
            {PARENT_COPY.family.home}
          </Link>
        </div>
      ) : (
        <ConsentPage
          key={`${group.key}#${changed}`}
          group={group}
          languages={consent.ok ? consent.value.languages : []}
          standing={group.children[0]!.answer}
          changed={changed > 0}
          // A yes opens the child's page; after a no the home says what is closed, if anything is.
          onAnswered={(agreed) => router.push(agreed ? childPath(group.children[0]!.studentId) : "/parent")}
          onWordsChanged={async () => {
            const now = await fetchConsent(true);
            setConsent(now);
            setChanged((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}
