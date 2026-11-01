/**
 * "What changed" on a child's page (the memory plan, pull request 6, Q2 (a)):
 * the child's story at the school by date, newest first, and "See Priya as
 * of" a day, which answers where the child was then and who their Class
 * teacher was (place_as_of). The day travels in the address (?asOf=), so the
 * form works without the browser running anything and the answer can be
 * shared as a link; the page reads it and passes the answer in.
 */

import { NOTES_COPY } from "@/components/memory/copy";
import type { TimelineLine } from "@/lib/memory/timeline";

const COPY = NOTES_COPY;

/** How many lines show before the rest fold away. */
const SHOWN = 12;

type Props = {
  /** The page's own address, for the form. */
  action: string;
  first: string;
  lines: TimelineLine[];
  /** The day asked about, as YYYY-MM-DD, or "" when none. */
  asOf: string;
  /** The answer for that day, in words, or null when no day was asked about. */
  answer: string | null;
};

function Lines({ lines }: { lines: TimelineLine[] }) {
  return (
    <ol className="divide-y divide-border rounded-xl border border-border">
      {lines.map((l) => (
        <li key={l.key} className="px-5 py-3.5">
          <p className="text-[15px] leading-[1.5] text-muted">{l.when}</p>
          <p className="mt-0.5 text-[18px] leading-[1.45] text-text">{l.what}</p>
        </li>
      ))}
    </ol>
  );
}

export default function WhatChanged({ action, first, lines, asOf, answer }: Props) {
  const shown = lines.slice(0, SHOWN);
  const rest = lines.slice(SHOWN);
  return (
    <section id="what-changed" aria-labelledby="what-changed-heading" className="min-w-0 scroll-mt-8">
      <h2 id="what-changed-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {COPY.whatChanged}
      </h2>
      <form method="get" action={`${action}#what-changed`} className="mt-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
        <label htmlFor="as-of" className="block text-[15px] font-medium text-text">
          {COPY.asOfLabel(first)}
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <input
            id="as-of"
            name="asOf"
            type="date"
            defaultValue={asOf}
            required
            className="min-h-[44px] w-full rounded-md border border-edge bg-bg px-3 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:w-[11.5rem]"
          />
          <button
            type="submit"
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text transition-colors duration-150 hover:bg-text/[0.06] active:bg-text/[0.12]"
          >
            {COPY.asOfShow}
          </button>
        </div>
        {answer ? (
          <p role="status" className="mt-4 text-[18px] leading-[1.5] text-text">
            {answer}
          </p>
        ) : null}
      </form>

      <div className="mt-4">
        {lines.length === 0 ? (
          <p className="text-[15px] text-muted">{COPY.nothingChanged}</p>
        ) : (
          <>
            <Lines lines={shown} />
            {rest.length > 0 ? (
              <details className="mt-3">
                <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] font-medium text-primary hover:text-primary-hover">
                  {COPY.earlier(rest.length)}
                </summary>
                <div className="mt-2">
                  <Lines lines={rest} />
                </div>
              </details>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
