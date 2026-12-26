"use client";

/**
 * School set-up › Clubs, houses and teams › House points: every running
 * house's total of this session, the form that writes what the houses earned
 * at one event, and the entries behind the totals, newest first. One Save
 * keeps the whole event or none of it. An entry is never changed: one written
 * by mistake is taken back, after asking, and stays in the list.
 *
 * The houses stand by name, never by rank: the points are for the admin to
 * follow, and no page names a leading house (the owner, 22 December 2026).
 * Who may see and write them is the database's (migration 20261224020000).
 */

import { useId, useRef, useState } from "react";
import { giveHousePoints, takeBackHousePoints } from "@/app/actions/setup-clubs";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import { pointsInWords, totalInWords, typedPoints } from "@/lib/school/house-points";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { ConfirmRemove, PrimaryButton } from "../../ui/buttons";
import { FormMessage, TextField, WIDTH } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";
import ColourSpot from "../ColourSpot";
import { clubsCopy, type ClubsCopy } from "../copy";
import type { PointsEntry, PointsPage } from "./read";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const day = (iso: string) => dayInWords(iso) ?? iso;

export default function PointsManager({
  school,
  terms,
  session,
  houses,
  entries,
  more,
}: {
  school: string;
  terms: Terms;
  session: NonNullable<PointsPage["session"]>;
  houses: PointsPage["houses"];
  entries: PointsPage["entries"];
  more: boolean;
}) {
  const copy = clubsCopy(terms).points;
  const [announce, setAnnounce] = useState<string | null>(null);
  const given = useRef<HTMLHeadingElement>(null);

  return (
    <>
      {houses.length > 0 ? (
        <section aria-labelledby="totals" className="mt-8">
          <h2 id="totals" className={H2}>
            {copy.totals(session.name)}
          </h2>
          <dl className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-5">
            {houses.map((h) => (
              <div key={h.id} className="rounded-md border border-border bg-surface px-5 py-4">
                <dt className="text-[18px] leading-[1.4] text-text [overflow-wrap:anywhere]">
                  {h.colour ? <ColourSpot colour={h.colour} /> : null}
                  {h.name}
                </dt>
                <dd className="mt-1 font-heading text-[32px] font-semibold leading-[1.2] tabular-nums text-text">{totalInWords(h.points)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {/* With every house closed there is no form, and the list has the whole page. */}
      <div className={`mt-10 grid items-start gap-x-12 gap-y-10 ${houses.length > 0 ? "@min-[60rem]:grid-cols-[25rem_minmax(0,1fr)]" : ""}`}>
        {houses.length > 0 ? <AddPoints school={school} copy={copy} session={session} houses={houses} /> : null}
        <section aria-labelledby="given" className="@container min-w-0">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-border pb-3">
            <h2 ref={given} id="given" tabIndex={-1} className={H2}>
              {copy.given}
            </h2>
            <FormMessage done={announce} />
          </div>
          {entries.length === 0 ? (
            <p className="mt-4 text-[15px] text-muted">{copy.none}</p>
          ) : (
            <ul aria-labelledby="given">
              {entries.map((e) => (
                <li key={e.id} className="border-b border-border py-1.5">
                  <EntryRow
                    school={school}
                    copy={copy}
                    entry={e}
                    onTaken={(message) => {
                      setAnnounce(message);
                      given.current?.focus();
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
          {more ? (
            // A plain link: Next.js 15.5 stalls its Link on long pages (#252).
            <a
              href={`/${school}/admin/clubs/points?all=1`}
              className="mt-3 inline-flex min-h-[44px] items-center text-[15px] text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted"
            >
              {copy.showAll}
            </a>
          ) : null}
        </section>
      </div>
    </>
  );
}

type PointsCopy = ClubsCopy["points"];

// ─── what the houses earned at one event ─────────────────────────────────────

function AddPoints({ school, copy, session, houses }: { school: string; copy: PointsCopy; session: { from: string; to: string }; houses: PointsPage["houses"] }) {
  const action = useSetupAction();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [on, setOn] = useState(session.to);
  const [field, setField] = useState<SetupField | null>(null);
  /** The houses whose box held something that is no number of points when Save was pressed. */
  const [wrong, setWrong] = useState<readonly string[]>([]);
  /** This save's own key, kept until Rahat has said what it holds of it, so one sent again counts once. */
  const key = useRef<string | null>(null);
  const idBase = useId();
  const errorFor = (at: SetupField) => (field === at ? action.error : null);

  const save = () => {
    const read = houses.map((h) => ({ house: h, points: typedPoints(typed[h.id] ?? "") }));
    const bad = read.filter((r) => r.points === "wrong").map((r) => r.house.id);
    setWrong(bad);
    setField(null);
    if (bad.length > 0) {
      action.setError(null);
      document.getElementById(`${idBase}-${bad[0]}`)?.focus();
      return;
    }
    const points = read.flatMap((r) => (typeof r.points === "number" ? [{ house: r.house.id, points: r.points }] : []));
    if (points.length === 0) {
      action.setError(copy.nothing);
      return;
    }
    const saveKey = (key.current ??= crypto.randomUUID());
    action.run(
      async () => {
        const result = await giveHousePoints(school, { points, key: saveKey, reason, on });
        if (result.ok) key.current = null;
        else if ("kept" in result) {
          // An earlier sending was kept and its answer lost: the houses that have their points leave the form with its key.
          key.current = null;
          setTyped((all) => Object.fromEntries(Object.entries(all).filter(([house]) => !result.kept.includes(house))));
        }
        if (!result.ok) setField(result.field ?? null);
        return result;
      },
      {
        doneMessage: copy.saved(read.flatMap((r) => (typeof r.points === "number" ? [`${r.house.name} ${pointsInWords(r.points)}`] : []))),
        // The day stays: a Sports Day has many events.
        onDone: () => {
          setTyped({});
          setReason("");
        },
      },
    );
  };

  return (
    <section aria-labelledby={`${idBase}-add`} className="rounded-md border border-border bg-surface px-5 py-5">
      <h2 id={`${idBase}-add`} className={H2}>
        {copy.add}
      </h2>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!action.pending) save();
        }}
        className="mt-3 flex flex-col gap-5"
      >
        <p id={`${idBase}-hint`} className="text-[15px] leading-[1.5] text-muted">
          {copy.hint}
        </p>
        <div role="group" aria-labelledby={`${idBase}-add`} aria-describedby={`${idBase}-hint`} className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] items-start gap-x-6 gap-y-4">
          {houses.map((h) => (
            <TextField
              key={h.id}
              id={`${idBase}-${h.id}`}
              label={
                <span className="[overflow-wrap:anywhere]">
                  {h.colour ? <ColourSpot colour={h.colour} quiet /> : null}
                  {h.name}
                </span>
              }
              value={typed[h.id] ?? ""}
              onChange={(e) => {
                setTyped((all) => ({ ...all, [h.id]: e.target.value }));
                setWrong((ids) => ids.filter((id) => id !== h.id));
              }}
              autoComplete="off"
              readOnly={action.pending}
              error={wrong.includes(h.id) ? copy.wrong : null}
              width={WIDTH.number}
            />
          ))}
        </div>
        {/* No limit on the box itself, which would cut the end off a pasted reason without a word: Save says it is too long. */}
        <TextField
          id={`${idBase}-reason`}
          label={copy.reason}
          optional={clubsCopy().fields.optional}
          placeholder={copy.reasonExample}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          readOnly={action.pending}
          error={errorFor("description")}
        />
        <TextField
          id={`${idBase}-on`}
          type="date"
          label={copy.day}
          value={on}
          min={session.from}
          max={session.to}
          onChange={(e) => setOn(e.target.value)}
          readOnly={action.pending}
          error={errorFor("from")}
          after={dayWithWeekday(on)}
          width={WIDTH.date}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? copy.saving : ADMIN_COPY.common.save}
          </PrimaryButton>
          <FormMessage error={field === "description" || field === "from" ? null : action.error} done={action.done} />
        </div>
      </form>
    </section>
  );
}

// ─── one entry ───────────────────────────────────────────────────────────────

function EntryRow({ school, copy, entry: e, onTaken }: { school: string; copy: PointsCopy; entry: PointsEntry; onTaken: (message: string) => void }) {
  const action = useSetupAction();
  const words = copy.takeBack;
  const points = pointsInWords(e.points);
  const back = e.takenBackOn !== null;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {/* Beside the form the list is narrow: what the points were for then has a line of its own, under the house. When
          they were taken back is always said there, never beside, where it would leave the rest no room; the room the
          others need for "Take back" stays empty, so the points stand in one column. */}
      <p
        className={`grid min-w-0 flex-1 basis-[21rem] grid-cols-[8.5rem_minmax(0,1fr)_4.5rem] items-baseline gap-x-4 gap-y-0.5 text-[15px] @min-[48rem]:basis-[30rem] @min-[48rem]:grid-cols-[10rem_minmax(7rem,12rem)_4.5rem_minmax(0,1fr)] ${back ? "text-muted @min-[28rem]:mr-[6.5625rem]" : "text-text"}`}
      >
        <span className="text-muted">{day(e.on)}</span>
        <span className="min-w-0 break-words">
          {e.house.colour ? <ColourSpot colour={e.house.colour} quiet /> : null}
          {e.house.name}
          {e.house.closed ? <span className="text-muted"> ({copy.closed})</span> : null}
        </span>
        <span className={`text-right font-medium tabular-nums ${back ? "line-through" : ""}`}>{points}</span>
        {e.reason ? <span className="col-span-2 col-start-2 min-w-0 break-words @min-[48rem]:col-span-1 @min-[48rem]:col-start-auto">{e.reason}</span> : null}
        {back ? <span className="col-start-2 -col-end-1">{words.on(day(e.takenBackOn!))}</span> : null}
      </p>
      {back ? null : (
        // The question takes the whole line, so the entry above it stays readable.
        <div className="has-[[role=group]]:basis-full">
          <ConfirmRemove
            label={words.button}
            ariaLabel={words.aria(e.house.name, points, day(e.on))}
            question={words.question(e.house.name, points)}
            confirmLabel={words.button}
            pendingLabel={words.taking}
            cancelLabel={ADMIN_COPY.common.cancel}
            pending={action.pending}
            error={action.error}
            onConfirm={() => action.run(() => takeBackHousePoints(school, e.id), { onDone: () => onTaken(words.taken(e.house.name, points)) })}
            onCancel={() => action.setError(null)}
          />
        </div>
      )}
    </div>
  );
}
