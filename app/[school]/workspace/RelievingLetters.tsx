"use client";

/**
 * "Relieving letters" on the Workspace page, for whoever issues the school's
 * relieving letters, who makes them too (audit F-062; Harsh, 5 December
 * 2026: a responsibility each school gives to any member of staff, most
 * often someone in the office, HR or legal). The page shows it only to a
 * holder of "Issue relieving letters" (the admin always), and the database
 * refuses anyone else (create_staff_letter(), migration 20261223160000).
 *
 * Each row is a member of staff whose last day is saved, in the past year or
 * still to come (lib/leaving/relieving-letter-read.ts): the letter issued for
 * them, or the one being written in the person's own Workspace, to open, or
 * who else is writing it, else Make letter, which has Rahat write it from
 * their staff record and opens it in the person's Workspace, as the admin's
 * "Make letter" on the leaver's page in School set-up does. Nobody makes a
 * letter someone else is writing, and nobody but the admin sees their own
 * row.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Button from "@/components/ui/Button";
import { makeRelievingLetter } from "@/app/actions/relieving-letter";
import { RELIEVING_WORDS as words } from "@/lib/leaving/relieving-letter";
import type { LeaverToRelieve } from "@/lib/leaving/relieving-letter-read";
import { dayInWords } from "@/lib/school/dates";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const LINK = "inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline";

export default function RelievingLetters({ school, leavers }: { school: string; leavers: LeaverToRelieve[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ staffId: string; text: string } | null>(null);
  const w = words.workspace;

  async function make(staffId: string) {
    if (busy) return;
    setBusy(staffId);
    setError(null);
    const result = await makeRelievingLetter(school, { staffId }).catch(() => null);
    if (result?.ok) {
      // Stays busy while the letter opens.
      router.push(`/${school}/workspace/${result.documentId}`);
      return;
    }
    setBusy(null);
    setError({ staffId, text: result ? result.error : words.errors.tryAgain });
  }

  if (leavers.length === 0) return null;
  return (
    <section aria-labelledby="workspace-relieving-letters" className="mt-10 min-w-0 border-t border-border pt-8">
      <h2 id="workspace-relieving-letters" className={H2}>
        {w.heading}
      </h2>
      <p className="mt-2 max-w-[60rem] text-[15px] text-muted">{w.intro}</p>
      <ul className="mt-4 max-w-[60rem] divide-y divide-border rounded-xl border border-border bg-surface">
        {leavers.map((p) => (
          <li key={p.staffId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2">
            <span className="min-w-0">
              <span className="block truncate text-[17px] font-medium text-text">{p.name}</span>
              <span className="text-[14px] text-muted">
                {w.lastDay(dayInWords(p.lastDay) ?? p.lastDay)}
                {p.issued ? `. ${w.issued(p.issued)}` : p.writingId ? `. ${w.writing}` : p.writer !== null ? `. ${w.writtenBy(p.writer)}` : ""}
              </span>
              {error?.staffId === p.staffId ? (
                <span role="alert" className="mt-1 block rounded-md bg-error px-3 py-2 text-[14px] text-on-error">
                  {error.text}
                </span>
              ) : null}
            </span>
            {p.writingId && !p.issued ? (
              <Link href={`/${school}/workspace/${p.writingId}`} className={LINK} aria-label={`${w.open}, ${p.name}`}>
                {w.open}
              </Link>
            ) : p.issued || p.writer !== null ? null : (
              <Button type="button" variant="secondary" busy={busy === p.staffId} onClick={() => void make(p.staffId)} aria-label={`${w.make}, ${p.name}`}>
                {busy === p.staffId ? w.making : w.make}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
