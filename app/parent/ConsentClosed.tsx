"use client";

import Link from "next/link";
import { answeredLine, consentFill, consentGroups } from "@/lib/parent/consent";
import { consentPath, type ClosedChildren } from "./parent-view";
import ConsentLine from "./ConsentLine";
import { useConsentLanguage } from "./useConsentLanguage";

/**
 * The children whose family pages a "Don't agree" closed, each with what is
 * closed, the day the parent said so, and "Change", which opens the same page
 * again: taking a no back is one press from here, as giving it was
 * (docs/parents-consent.md). In the words of the page itself, so in the
 * parent's language. `alone`: the family has no other child here, so this is
 * the whole home.
 */
export default function ConsentClosed({ closed, alone = false }: { closed: ClosedChildren; alone?: boolean }) {
  const [{ words, language }] = useConsentLanguage(closed.languages);
  const Heading = alone ? "h1" : "h2";
  return (
    <div lang={language} className="flex flex-col gap-6">
      {closed.children.map((child) => {
        const names = consentFill(consentGroups([child])[0]!, language, null);
        return (
          <section key={child.studentId} className="max-w-[760px] rounded-md border border-border bg-surface px-6 py-6">
            <p className="text-muted text-[15px]">{child.studentName}</p>
            <Heading className="mt-1 font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
              <ConsentLine line={words.refused.title} names={names} />
            </Heading>
            {child.answer ? <p className="mt-2 text-text text-[16px]">{answeredLine(words, child.answer, language)}</p> : null}
            {words.refused.lines.map((line, i) => (
              <p key={i} className="mt-3 text-muted text-[18px] leading-[1.6]">
                <ConsentLine line={line} names={names} />
              </p>
            ))}
            <Link
              href={consentPath(child.studentId)}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 text-text text-[16px] font-medium hover:border-muted"
            >
              {words.refused.change}
            </Link>
          </section>
        );
      })}
    </div>
  );
}
