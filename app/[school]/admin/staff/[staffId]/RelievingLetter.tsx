"use client";

/**
 * "Relieving letter" on a leaver's page in School set-up (L11b of
 * docs/leaving-plan.md, Part 9; docs/leaving.md, "The relieving letter"),
 * once their last day is saved: Make the relieving letter, which Rahat
 * writes from their staff record and opens in the admin's Workspace; the
 * letters being written there, to open; and each issue, being signed by the
 * principal or issued with its number, to download. Make letter waits while
 * someone else who issues relieving letters is writing one about them, in a
 * Workspace the admin cannot open, as create_staff_letter() refuses a second
 * maker (audit F-062).
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { makeRelievingLetter } from "@/app/actions/relieving-letter";
import { RELIEVING_WORDS as words } from "@/lib/leaving/relieving-letter";
import type { RelievingLettersView } from "@/lib/leaving/relieving-letter-read";
import { dayInWords } from "@/lib/school/dates";
import { PrimaryButton } from "../../ui/buttons";
import { FormMessage } from "../../ui/fields";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const LINK = "inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline";

export default function RelievingLetter({
  school,
  schoolId,
  staffId,
  name,
  view,
}: {
  school: string;
  schoolId: string;
  staffId: string;
  name: string;
  view: RelievingLettersView;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const w = words.page;

  async function make() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await makeRelievingLetter(school, { staffId }).catch(() => null);
    if (result?.ok) {
      // Stays busy while the letter opens in the Workspace.
      router.push(`/${school}/workspace/${result.documentId}`);
      return;
    }
    setBusy(false);
    setError(result ? result.error : words.errors.tryAgain);
  }

  return (
    <section aria-labelledby="person-relieving-letter" className="mt-10 min-w-0 border-t border-border pt-8">
      <h2 id="person-relieving-letter" className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 max-w-[60rem] text-[15px] text-muted">{w.intro(name)}</p>
      <p className="mt-1 max-w-[60rem] text-[15px] text-muted">{w.whoReads(name)}</p>

      {view.writing.length > 0 ? (
        <ul className="mt-4 max-w-[60rem] divide-y divide-border rounded-xl border border-border bg-surface">
          {view.writing.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2">
              <span className="min-w-0">
                <span className="block truncate text-[17px] font-medium text-text">{d.title}</span>
                <span className="text-[14px] text-muted">{w.writing}</span>
              </span>
              <Link href={`/${school}/workspace/${d.id}`} className={LINK} aria-label={`${w.open}, ${d.title}`}>
                {w.open}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {view.issued.length > 0 ? (
        <>
          <h3 className="mt-6 text-[18px] font-semibold text-text">{w.issuedHeading}</h3>
          <ul className="mt-2 max-w-[60rem] divide-y divide-border rounded-xl border border-border bg-surface">
            {view.issued.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-[17px] font-medium text-text">{i.title}</span>
                  <span className="text-[14px] text-muted">
                    {i.state === "issued"
                      ? w.issuedOn(i.number, dayInWords(i.issuedOn) ?? i.issuedOn)
                      : `${i.number}: ${i.state === "signing" ? w.beingSigned : w.withdrawn}`}
                    {i.replacedBy ? `. ${w.replacedBy(i.replacedBy)}` : ""}
                  </span>
                </span>
                {i.state === "issued" ? (
                  <a href={`/api/issued/${i.id}/pdf?school=${schoolId}`} className={LINK} aria-label={`${w.download}, ${i.number}`}>
                    {w.download}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {view.writtenBy !== null ? (
        <p className="mt-4 max-w-[60rem] text-[15px] text-muted">{w.writtenBy(view.writtenBy, view.writerShared)}</p>
      ) : (
        <div className="mt-4 flex max-w-[60rem] flex-col gap-2">
          <div>
            <PrimaryButton type="button" busy={busy} onClick={() => void make()}>
              {busy ? w.making : w.make}
            </PrimaryButton>
          </div>
          <FormMessage error={error} />
        </div>
      )}
    </section>
  );
}
