/**
 * The findings Rahat read in a file of a school's case, drawn beside the
 * original for a member of the Rahat team to check (docs/adapting-plan.md,
 * section 5.2, step 3; pull request A5): each with its page and kind, the
 * document's own words it rests on, what to look at where Rahat was not
 * sure, and Rahat's own words beside a correction; then the ones struck out.
 * What it shows is worked out in findings-view.ts. No hooks: it renders on
 * the server, with the buttons of each finding in FindingControls.
 */

import Parts from "@/app/[school]/admin/ui/Parts";
import { PROSE } from "@/lib/page-frame";
import type { FindingView, FindingsView } from "../../findings-view";
import { READ_COPY } from "../../reading-copy";
import FindingControls from "./FindingControls";

const words = READ_COPY.findings;

function Finding({ slug, finding, editable }: { slug: string; finding: FindingView; editable: boolean }) {
  const struck = finding.struckWords !== null;
  return (
    <li className="border-b border-border py-5">
      <p className="text-[15px] leading-[1.5] text-muted">
        <Parts parts={[finding.page, finding.kind, finding.correctedWords, finding.struckWords].filter((p): p is string => p !== null)} />
      </p>
      <p className={`mt-1 max-w-[80ch] text-[18px] leading-[1.55] [overflow-wrap:anywhere] ${struck ? "text-muted line-through decoration-muted/60" : "text-text"}`}>{finding.sentence}</p>
      {finding.words ? (
        <figure className="mt-2 max-w-[80ch]">
          <figcaption className="sr-only">{words.words}</figcaption>
          <blockquote className="border-l-4 border-border pl-4 text-[15px] leading-[1.55] text-muted [overflow-wrap:anywhere]">{finding.words}</blockquote>
        </figure>
      ) : null}
      {finding.unsure && !struck ? (
        <p className="mt-3 max-w-[80ch] rounded-md border-l-4 border-primary bg-primary-tint px-4 py-2 text-[15px] leading-[1.5] text-text [overflow-wrap:anywhere]">
          <span className="font-semibold">{words.unsure}: </span>
          {finding.unsure}
        </p>
      ) : null}
      {finding.asRead ? <p className="mt-2 max-w-[80ch] text-[15px] leading-[1.5] text-muted [overflow-wrap:anywhere]">{finding.asRead}</p> : null}
      {editable ? <FindingControls slug={slug} finding={{ id: finding.id, number: finding.number, sentence: finding.sentence, kindKey: finding.kindKey, struck }} /> : null}
    </li>
  );
}

export default function Findings({ slug, view, editable }: { slug: string; view: FindingsView; editable: boolean }) {
  return (
    <article aria-labelledby="findings-title" className="mt-8 rounded-md border border-border p-5 sm:p-6">
      <h3 id="findings-title" className="text-[20px] font-semibold leading-[1.3] text-text [overflow-wrap:anywhere]">
        {words.title}
      </h3>
      {view.title || view.facts.length > 0 ? (
        <p className="mt-1 text-[15px] leading-[1.5] text-muted [overflow-wrap:anywhere]">
          <Parts parts={view.title ? [view.title, ...view.facts] : view.facts} />
        </p>
      ) : null}
      <p className={`${PROSE} mt-3 text-[15px] leading-[1.5] text-muted`}>{words.lead}</p>
      {view.notes.map((note, i) => (
        <p key={i} className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-text`}>
          {note}
        </p>
      ))}
      {view.standing.length > 0 ? (
        <ol aria-label={words.title} className="mt-4 border-t border-border">
          {view.standing.map((finding) => (
            <Finding key={finding.id} slug={slug} finding={finding} editable={editable} />
          ))}
        </ol>
      ) : null}
      {view.struck.length > 0 ? (
        <details className="mt-8">
          <summary className="cursor-pointer text-[18px] font-semibold text-text">{`${words.struck} (${view.struck.length})`}</summary>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{words.struckLead}</p>
          <ul className="mt-3 border-t border-border">
            {view.struck.map((finding) => (
              <Finding key={finding.id} slug={slug} finding={finding} editable={editable} />
            ))}
          </ul>
        </details>
      ) : null}
    </article>
  );
}
