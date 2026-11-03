"use client";

/**
 * "Download all for printing" (the documents' core, pull request 11, part
 * c, second half; the owner's answer 3a of 3 November 2026): every card
 * issued for the Section and term, in roll-number order, as one PDF to print
 * and hand over at the parent-teacher meeting.
 *
 * The server finds the cards as they stand at the press and hands back a
 * short-lived link to each issued PDF (reportCardsToPrint); the browser
 * fetches them a few at a time, joins them with pdf-lib (loaded only now,
 * lib/documents/print/join.ts) and saves the one file. Each card is copied
 * page for page, so its number, strip and QR are as they were printed. If
 * any card can't be fetched nothing is saved, so a pack never goes to the
 * printer with a child missing.
 *
 * While it works, the button ignores presses (busy) instead of being
 * disabled, so the keyboard keeps its place (#121).
 */

import { useState } from "react";
import { reportCardsToPrint } from "@/app/actions/report-cards";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { ISSUER_CARDS_COPY as COPY } from "../copy";

/** Cards fetched at once: quicker than one by one, gentle on a school's connection. */
const AT_ONCE = 4;

/** Each link's bytes, in the links' order, a few at a time; `step` hears each one arrive. */
async function fetchAll(links: readonly string[], step: () => void): Promise<ArrayBuffer[]> {
  const out: ArrayBuffer[] = new Array(links.length);
  let next = 0;
  async function worker() {
    while (next < links.length) {
      const i = next++;
      const res = await fetch(links[i]!);
      if (!res.ok) throw new Error(`card ${i + 1}: ${res.status}`);
      out[i] = await res.arrayBuffer();
      step();
    }
  }
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, links.length) }, worker));
  return out;
}

/** Saves the bytes as a file with this name, as a download would. */
function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // The browser has taken the file once the click is handled.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export default function PrintAll({ school, sectionId, termId, label }: { school: string; sectionId: string; termId: string; label: string }) {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const working = status !== null;

  async function printAll() {
    if (working) return;
    setError(null);
    setDone(null);
    setStatus(COPY.finding);
    try {
      const found = await reportCardsToPrint(school, { sectionId, termId });
      if (!found.ok) {
        setError(found.error);
        return;
      }
      const { title, links } = found.value;
      let got = 0;
      setStatus(COPY.joining(0, links.length));
      let files: ArrayBuffer[];
      try {
        files = await fetchAll(links, () => setStatus(COPY.joining(++got, links.length)));
      } catch (err) {
        console.error("[report-cards/print] fetching a card failed:", err);
        setError(COPY.printFailed);
        return;
      }
      const { joinPdfs } = await import("@/lib/documents/print/join");
      save(await joinPdfs(files, title), `${title.replace(/[\\/:*?"<>|]/g, "-")}.pdf`);
      setDone(COPY.printed(links.length));
    } catch (err) {
      console.error("[report-cards/print] joining the cards failed:", err);
      setError(COPY.printFailed);
    } finally {
      setStatus(null);
    }
  }

  return (
    <section aria-labelledby="print-all" className="mt-5 flex max-w-[72ch] flex-col gap-3 rounded-md border border-edge bg-surface p-4">
      <h2 id="print-all" className="font-heading font-semibold text-text text-[18px] leading-[1.3]">
        {COPY.printHeading}
      </h2>
      <p className="text-[16px] leading-[1.5] text-text">{COPY.printHint(label)}</p>
      <div>
        <SecondaryButton type="button" busy={working} onClick={() => void printAll()}>
          {status ?? COPY.print}
        </SecondaryButton>
      </div>
      <FormMessage error={error} done={done} />
    </section>
  );
}
