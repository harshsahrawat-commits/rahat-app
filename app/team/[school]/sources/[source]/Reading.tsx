/**
 * One reading of a file in a school's case, drawn for a member of the Rahat
 * team to check against the original (docs/adapting-plan.md, section 5.2,
 * step 1; pull request A3): its parts in order, each a heading, plain lines,
 * a table where there are rows, and the words of a rebuilt page; then any
 * logo the reader cut out. What it shows is worked out in reading-view.ts.
 * No hooks: it renders on the server.
 */

import { READ_COPY } from "../../reading-copy";
import type { ProposalView } from "../../reading-view";

const cell = "border-b border-border px-3 py-2 text-left align-top";

export default function Reading({ reading }: { reading: ProposalView }) {
  if (reading.cannotShow) return <p className="mt-4 text-[18px] leading-[1.55] text-text">{READ_COPY.read.cannotShow}</p>;
  return (
    <>
      {reading.sections.map((s, i) => (
        <section key={i} className="mt-6">
          <h4 className="text-[15px] font-semibold uppercase tracking-wide text-muted">{s.title}</h4>
          {s.lines.map((line, j) => (
            <p key={j} className="mt-2 max-w-[80ch] text-[18px] leading-[1.55] text-text [overflow-wrap:anywhere]">
              {line}
            </p>
          ))}
          {s.words !== null ? (
            <p className="mt-3 max-h-[28rem] max-w-[80ch] overflow-y-auto whitespace-pre-wrap rounded-md border border-border p-4 text-[15px] leading-[1.6] text-text [overflow-wrap:anywhere]">{s.words}</p>
          ) : null}
          {s.table ? (
            <div className="mt-3 max-h-[36rem] overflow-auto">
              <table aria-label={s.table.label} className="w-full border-collapse text-[15px] leading-[1.5]">
                <thead>
                  <tr>
                    {s.table.columns.map((c) => (
                      <th key={c} scope="col" className={`${cell} sticky top-0 bg-bg font-medium text-muted`}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.table.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((value, c) => (
                        <td key={c} className={`${cell} text-text [overflow-wrap:anywhere]`}>
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {s.table?.cut ? <p className="mt-2 text-[15px] text-muted">{s.table.cut}</p> : null}
        </section>
      ))}
      {reading.pictures.length > 0 ? (
        <ul className="mt-6 flex flex-wrap gap-6">
          {reading.pictures.map((p) => (
            <li key={p.id} className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a ten-minute private link, not an optimisable image */}
              <img src={p.href} alt={p.label} className="h-28 w-auto max-w-[14rem] rounded-md border border-border object-contain p-2" />
              <span className="text-[15px] text-muted">{p.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
