"use client";

/**
 * The children on a Class's list for next year, and what whoever arranges it
 * does with them (docs/school-architecture.md, part 8): tick one child or
 * many, then Move them to a Section, Repeat (the child goes to their own
 * Class's list, for its holder to place) or Leaving; and Save, which the
 * database refuses while a child has no place, naming the child. Each child
 * shows this year's Section, the average of this year's published marks with
 * a link to the marks themselves (on the child's page, or beside the list for
 * someone who sees them only here), and what placed them: Rahat, with its
 * reason, or a person by name.
 *
 * Someone who only looks (the principal) gets the same table with nothing to
 * tick or press.
 */

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { saveNextYearList, setNextYearPlaces, type NextYearResult } from "@/app/actions/next-year-sections";
import Button from "@/components/ui/Button";
import { COULDNT_REACH } from "@/lib/documents/words";
import { CHILD_MARKS_ANCHOR } from "@/lib/memory/child-page-lines";
import { inOrder, ORDERS, tickedOf, type NextYearChild, type Order } from "@/lib/school/next-year";
import type { Terms } from "@/lib/terms";
import { TextButton } from "../../admin/ui/buttons";
import { SelectField, WIDTH } from "../../admin/ui/fields";
import { nextYearCopy } from "../copy";

const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.3]";
const LINK = "underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted";
const CELL = "px-3 py-2.5 align-middle";

export default function ArrangeList({
  school,
  classId,
  yearId,
  listId,
  canChange,
  canSave,
  items,
  sections,
  repeating,
  terms,
}: {
  school: string;
  classId: string;
  yearId: string;
  listId: string;
  canChange: boolean;
  canSave: boolean;
  items: NextYearChild[];
  sections: { id: string; label: string }[];
  repeating: { studentId: string; name: string; fromLabel: string }[];
  terms: Terms;
}) {
  const w = nextYearCopy(terms);
  const [order, setOrder] = useState<Order>("next");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [toId, setToId] = useState("");
  const [busy, setBusy] = useState<"change" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLInputElement>());
  const shown = useMemo(() => inOrder(items, sections, order), [items, sections, order]);
  const labelOf = new Map(sections.map((s) => [s.id, s.label] as const));
  // A tick stays while the table is drawn again; a child who has left the list since is not acted on.
  const ticked = tickedOf(chosen, items);
  const all = items.length > 0 && ticked.length === items.length;

  async function run(what: "change" | "save", act: () => Promise<NextYearResult>) {
    if (busy) return;
    setBusy(what);
    setError(null);
    const done = await act().catch(() => null);
    if (done?.ok) {
      // A plain reload, so the table and the Sections' balance show the change: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(null);
    setError(done ? done.error : COULDNT_REACH);
    // The child the refusal names, chosen and brought into view, so the next press places them.
    if (done?.studentId && what === "save") {
      setChosen(new Set([done.studentId]));
      const box = rows.current.get(done.studentId);
      box?.scrollIntoView({ block: "center" });
      box?.focus({ preventScroll: true });
    }
  }
  const change = (studentIds: string[], outcome: "placed" | "repeats" | "leaves", toSectionId?: string) =>
    void run("change", () => setNextYearPlaces(school, { listId, studentIds, outcome, toSectionId }));

  const alert = error ? (
    <p role="alert" className="rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
      {error}
    </p>
  ) : null;

  const save = canSave ? (
    <Button type="button" busy={busy !== null} onClick={() => void run("save", () => saveNextYearList(school, listId))}>
      {busy === "save" ? w.saving : w.save}
    </Button>
  ) : null;

  return (
    <div className="flex flex-col gap-10">
      {/* Nobody comes up to the school's first Class: its list is empty, and is saved all the same. */}
      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-4">
          <p className="text-[18px] text-text">{w.empty}</p>
          {save}
          {alert}
        </div>
      ) : (
        <section aria-labelledby="next-year-children">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="next-year-children" className={H2}>
              {w.list}
            </h2>
            <SelectField id="next-year-order" label={w.order} value={order} onChange={(e) => setOrder(e.target.value as Order)} width={WIDTH.short}>
              {ORDERS.map((o) => (
                <option key={o} value={o}>
                  {w.orders[o]}
                </option>
              ))}
            </SelectField>
          </div>

          {canChange ? (
            <div className="sticky top-0 z-10 mt-4 flex flex-col gap-3 rounded-md border border-edge bg-bg px-4 py-3">
              <p aria-live="polite" className="text-[15px] text-text">
                {busy === "change" ? w.changing : w.chosen(ticked.length)}
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <SelectField
                  id="next-year-section"
                  label={w.section}
                  value={toId}
                  onChange={(e) => {
                    setToId(e.target.value);
                    setError(null);
                  }}
                  width="w-full sm:w-[13rem]"
                >
                  <option value="">{w.chooseSection}</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </SelectField>
                <Button type="button" busy={busy !== null} disabled={ticked.length === 0 || toId === ""} onClick={() => change(ticked, "placed", toId)}>
                  {w.move}
                </Button>
                <Button type="button" variant="secondary" busy={busy !== null} disabled={ticked.length === 0} onClick={() => change(ticked, "repeats")}>
                  {w.repeat}
                </Button>
                <Button type="button" variant="secondary" busy={busy !== null} disabled={ticked.length === 0} onClick={() => change(ticked, "leaves")}>
                  {w.leave}
                </Button>
                {save ? <div className="ml-auto">{save}</div> : null}
              </div>
              {alert}
            </div>
          ) : null}

          <div className="mt-4 overflow-x-auto rounded-md border border-border">
            <table className="w-full border-collapse text-left text-[16px]">
              <thead>
                <tr className="border-b border-border bg-surface text-[15px] text-muted">
                  {canChange ? (
                    <th scope="col" className={`${CELL} w-12`}>
                      <input
                        type="checkbox"
                        aria-label={w.chooseAll}
                        checked={all}
                        onChange={() => setChosen(all ? new Set() : new Set(items.map((c) => c.studentId)))}
                        className="h-5 w-5 cursor-pointer accent-primary"
                      />
                    </th>
                  ) : null}
                  {[w.columns.child, w.columns.now, w.columns.average, w.columns.next, w.columns.filledBy].map((c) => (
                    <th key={c} scope="col" className={`${CELL} font-medium`}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => {
                  const by = w.filledBy(c);
                  const marks = `/${school}/students/${c.studentId}#${CHILD_MARKS_ANCHOR}`;
                  const marksHere = `/${school}/next-year/${classId}?session=${yearId}&marks=${c.studentId}`;
                  return (
                    <tr key={c.studentId} className={`border-b border-border last:border-b-0 ${chosen.has(c.studentId) ? "bg-surface" : ""}`}>
                      {canChange ? (
                        <td className={CELL}>
                          <input
                            ref={(el) => {
                              if (el) rows.current.set(c.studentId, el);
                              else rows.current.delete(c.studentId);
                            }}
                            type="checkbox"
                            aria-label={w.choose(c.name)}
                            checked={chosen.has(c.studentId)}
                            onChange={() =>
                              setChosen((was) => {
                                const next = new Set(was);
                                if (!next.delete(c.studentId)) next.add(c.studentId);
                                return next;
                              })
                            }
                            className="h-5 w-5 cursor-pointer accent-primary"
                          />
                        </td>
                      ) : null}
                      <th scope="row" className={`${CELL} font-medium text-text`}>
                        {c.name}
                      </th>
                      <td className={`${CELL} text-text`}>
                        {c.fromLabel}
                        {c.repeating && c.outcome !== "leaves" ? <span className="block text-[14px] text-muted">{w.repeats}</span> : null}
                      </td>
                      <td className={`${CELL} tabular-nums`}>
                        {!c.marksOpen ? (
                          <span className="text-[15px] text-muted">{w.marksClosed}</span>
                        ) : c.average === null ? (
                          c.marksHere ? (
                            // Absent or left blank in every test: the tests themselves still open.
                            <Link href={marksHere} scroll={false} prefetch={false} aria-label={`${w.noMarks}, ${w.marksOf(c.name)}`} className={`text-[15px] text-muted ${LINK}`}>
                              {w.noMarks}
                            </Link>
                          ) : (
                            <span className="text-[15px] text-muted">{c.testsClosed ? w.testsClosed : w.noMarks}</span>
                          )
                        ) : c.marksHere ? (
                          // Beside the list, which keeps its ticks and its place on the page.
                          <Link href={marksHere} scroll={false} prefetch={false} aria-label={`${w.average(c.average)}, ${w.marksOf(c.name)}`} className={`text-text ${LINK}`}>
                            {w.average(c.average)}
                          </Link>
                        ) : (
                          <a href={marks} aria-label={`${w.average(c.average)}, ${w.marksOf(c.name)}`} className={`text-text ${LINK}`}>
                            {w.average(c.average)}
                          </a>
                        )}
                        {c.testsClosed && c.average !== null ? <span className="block text-[14px] text-muted">{w.testsClosed}</span> : null}
                      </td>
                      <td className={`${CELL} ${c.outcome === null ? "font-medium text-primary-hover" : "text-text"}`}>
                        {c.outcome === null ? w.notPlaced : c.outcome === "leaves" ? w.leaving : (labelOf.get(c.toSectionId ?? "") ?? "")}
                      </td>
                      <td className={`${CELL} text-[15px] text-muted ${by?.rahat ? "whitespace-nowrap" : ""}`}>
                        {by?.rahat ? (
                          <span className="mr-2 inline-flex items-center rounded-[6px] border border-primary px-2 text-[14px] font-semibold leading-[1.5] text-primary">{w.rahat}</span>
                        ) : null}
                        {by?.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {repeating.length > 0 ? (
        <section aria-labelledby="next-year-repeating">
          <h2 id="next-year-repeating" className={H2}>
            {w.repeatingHeading}
          </h2>
          <p className="mt-1 max-w-[70ch] text-[15px] leading-[1.5] text-muted">{canChange ? `${w.repeatingHint} ${w.takeBackHint}` : w.repeatingHint}</p>
          <ul className="mt-3 divide-y divide-border rounded-md border border-border">
            {repeating.map((c) => (
              <TakeBack key={c.studentId} child={c} sections={sections} canChange={canChange} busy={busy !== null} words={w} onTake={(section) => change([c.studentId], "placed", section)} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** A child marked as repeating, with the way back: choose a Section of this Class for them. */
function TakeBack({
  child,
  sections,
  canChange,
  busy,
  words: w,
  onTake,
}: {
  child: { studentId: string; name: string; fromLabel: string };
  sections: { id: string; label: string }[];
  canChange: boolean;
  busy: boolean;
  words: ReturnType<typeof nextYearCopy>;
  onTake: (sectionId: string) => void;
}) {
  const [toId, setToId] = useState("");
  return (
    <li className="flex flex-wrap items-center gap-4 px-4 py-3">
      <p className="mr-auto text-[16px] text-text">
        <span className="font-medium">{child.name}</span> <span className="text-muted">{child.fromLabel}</span>
      </p>
      {canChange ? (
        <>
          <select
            aria-label={`${w.section}, ${child.name}`}
            value={toId}
            onChange={(e) => setToId(e.target.value)}
            className="min-h-[44px] rounded-md border border-edge bg-bg px-3 py-2 pr-8 text-[16px] text-text"
          >
            <option value="">{w.chooseSection}</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <TextButton type="button" busy={busy} disabled={toId === ""} onClick={() => onTake(toId)}>
            {w.takeBack}
          </TextButton>
        </>
      ) : null}
    </li>
  );
}
