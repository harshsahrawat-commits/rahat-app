"use client";

/**
 * One entry Class's public lists (docs/admissions.md, step 17): a search by
 * name or reference, then each table (the children who applied, their points,
 * or the first list group by group). The server shapes the rows; this only
 * filters them. On a phone a table keeps the place, the child and the total,
 * and each criterion's points move into a line under the name; from a laptop
 * width every column shows. Printing shows every row whatever the search.
 */

import { useState } from "react";
import { matchesSearch } from "@/lib/admissions/entry-public";
import type { Terms } from "@/lib/terms";
import { publicListsCopy } from "./copy";

export type PublicRow = {
  key: string;
  /** "Offered a seat", "Waiting list 2"; null before the first list. */
  place: string | null;
  firstName: string;
  lastName: string | null;
  reference: string;
  notes: string[];
  /** The seats applied for, before the first list. */
  applied: string | null;
  /** Each criterion's points as shown ("70", "—", "being checked"); empty before the points are up. */
  cells: string[];
  total: string | null;
};

export type PublicSection = { key: string; heading: string | null; lines: string[]; rows: PublicRow[] };

export default function ClassLists({ sections, columns, terms }: { sections: PublicSection[]; columns: string[]; terms: Terms }) {
  const copy = publicListsCopy(terms);
  const [search, setSearch] = useState("");
  const all = sections.reduce((n, s) => n + s.rows.length, 0);
  // Rows the search leaves out are hidden on screen only (search-hidden), so printing gives the whole list.
  const hit = (r: PublicRow) => matchesSearch({ first_name: r.firstName, last_name: r.lastName, reference: r.reference }, search);
  const found = sections.reduce((n, s) => n + s.rows.filter(hit).length, 0);
  const withPlace = sections.some((s) => s.rows.some((r) => r.place !== null));
  const withApplied = sections.some((s) => s.rows.some((r) => r.applied !== null));
  const withPoints = sections.some((s) => s.rows.some((r) => r.total !== null));

  return (
    <div className="flex flex-col gap-8">
      <div className="no-print flex max-w-[28rem] flex-col gap-1">
        <label htmlFor="find-child" className="text-[15px] font-medium text-text">
          {copy.search.label}
        </label>
        <p id="find-child-hint" className="text-[15px] text-muted">
          {copy.search.hint}
        </p>
        <input
          id="find-child"
          type="search"
          aria-describedby="find-child-hint"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-[44px] rounded-md border border-edge bg-bg px-3 text-[18px] text-text"
        />
        {search.trim() ? (
          <p role="status" className="text-[15px] text-muted">
            {found === 0 ? copy.search.none : copy.search.shown(found, all)}
          </p>
        ) : null}
      </div>

      {sections.map((s) => (
        <section key={s.key} className={`flex flex-col gap-3 ${s.rows.length > 0 && !s.rows.some(hit) ? "search-hidden" : ""}`}>
          {s.heading ? <h3 className="font-heading font-semibold text-text text-[22px] leading-[1.3]">{s.heading}</h3> : null}
          {s.lines.map((line) => (
            <p key={line} className="text-[15px] leading-[1.5] text-muted">
              {line}
            </p>
          ))}
          {s.rows.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-border">
              {/* From a laptop width, the same columns in every group, so the tables line up down the page. */}
              <table className="w-full border-collapse text-left text-[15px] md:table-fixed">
                <colgroup>
                  {withPlace ? <col className="md:w-[11rem]" /> : null}
                  <col className="md:w-[20rem]" />
                  {withApplied ? <col className="md:w-[18rem]" /> : null}
                  {withPoints ? columns.map((c) => <col key={c} />) : null}
                  {withPoints ? <col className="md:w-[6rem]" /> : null}
                </colgroup>
                <thead className="bg-surface text-muted">
                  <tr>
                    {withPlace ? (
                      <th scope="col" className="px-3 py-2 font-medium sm:px-4">
                        {copy.table.place}
                      </th>
                    ) : null}
                    <th scope="col" className="px-3 py-2 font-medium sm:px-4">
                      {copy.table.child}
                    </th>
                    {withApplied ? (
                      <th scope="col" className="hidden px-4 py-2 font-medium md:table-cell">
                        {copy.table.applied}
                      </th>
                    ) : null}
                    {withPoints
                      ? columns.map((c) => (
                          <th key={c} scope="col" className="hidden px-4 py-2 text-right font-medium md:table-cell">
                            {c}
                          </th>
                        ))
                      : null}
                    {withPoints ? (
                      <th scope="col" className="px-3 py-2 text-right font-medium sm:px-4">
                        {copy.table.total}
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r) => (
                    <tr key={r.key} className={`border-t border-border align-top ${hit(r) ? "" : "search-hidden"}`}>
                      {withPlace ? <td className="px-3 py-2 text-text sm:px-4">{r.place}</td> : null}
                      <td className="px-3 py-2 sm:px-4">
                        <span className="block text-[18px] font-medium text-text">{[r.firstName, r.lastName].filter(Boolean).join(" ")}</span>
                        <span className="block text-muted tabular-nums">{r.reference}</span>
                        {r.notes.map((n) => (
                          <span key={n} className="block text-muted">
                            {n}
                          </span>
                        ))}
                        {/* On a phone: what the wider columns show. */}
                        {r.applied ? <span className="block text-muted md:hidden">{r.applied}</span> : null}
                        {withPoints ? (
                          <span className="block text-muted md:hidden">
                            {columns
                              .map((c, i) => [c, r.cells[i]] as const)
                              .filter(([, v]) => v && v !== copy.table.noClaim)
                              .map(([c, v]) => `${c} ${v}`)
                              .join(" · ")}
                          </span>
                        ) : null}
                      </td>
                      {withApplied ? <td className="hidden px-4 py-2 text-text md:table-cell">{r.applied}</td> : null}
                      {withPoints
                        ? columns.map((c, i) => (
                            <td key={c} className="hidden px-4 py-2 text-right tabular-nums text-text md:table-cell">
                              {r.cells[i]}
                            </td>
                          ))
                        : null}
                      {withPoints ? <td className="px-3 py-2 text-right text-[18px] font-semibold tabular-nums text-text sm:px-4">{r.total}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ))}
    </div>
  );
}
