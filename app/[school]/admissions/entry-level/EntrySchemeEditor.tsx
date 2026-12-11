"use client";

/**
 * The entry-level scheme's set-up (docs/admissions.md, step 13): the seats of
 * each entry Class, the criteria from Rahat's checked list with their points
 * (distance in bands, each with its localities), Delhi's schedule, and
 * publishing. Each part saves on its own (app/actions/entry-scheme.ts), which
 * the database checks again; publishing uses what is saved, so the page says
 * when something above is not. Once published, everything shows as it stands
 * and nothing can change.
 *
 * Keyboard and screen readers (see ../../admin/ui/fields.tsx): each outcome is
 * said in a status line.
 */

import Link from "next/link";
import { useState } from "react";
import { publishEntryScheme, saveEntryCriteria, saveEntrySchedule, saveEntrySeats } from "@/app/actions/entry-scheme";
import {
  GROUP_KINDS,
  MAX_BANDS,
  REQUIRED_STEPS,
  STEPS,
  generalSeats,
  lotterySeats,
  missingBeforePublishing,
  openSeats,
  parseLocalities,
  totalPoints,
  type CriterionDraft,
  type CriterionKind,
  type Fill,
  type GroupKind,
  type SeatGroup,
  type StepCode,
  type StepDate,
} from "@/lib/admissions/entry-scheme-rules";
import { formatDate } from "@/lib/dates";
import type { Terms } from "@/lib/terms";
import { PrimaryButton, SecondaryButton, TextButton } from "../../admin/ui/buttons";
import CheckChip from "../../admin/ui/CheckChip";
import { FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "../../admin/ui/fields";
import { useSetupAction } from "../../admin/ui/useSetupAction";
import { entryLevelCopy } from "./copy";

export type SessionChoice = { id: string; name: string; current: boolean };
export type EntryClass = { id: string; name: string; seats: number | null; generalFill: Fill; groups: SeatGroup[] };
type SchemeView = {
  id: string;
  status: "draft" | "published";
  publishedAt: string | null;
  updatedAt: string;
  criteria: CriterionDraft[];
  steps: StepDate[];
} | null;
type Copy = ReturnType<typeof entryLevelCopy>;

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const PANEL = "rounded-md border border-border bg-surface p-5 sm:p-6 flex flex-col gap-5 min-w-0";
const INTRO = "text-[15px] leading-[1.5] text-muted max-w-[80ch]";

/** A whole number from what was typed, or NaN, which the checks refuse in words. */
const whole = (typed: string) => (/^\d+$/.test(typed.trim()) ? Number(typed.trim()) : Number.NaN);

type UiBand = { label: string; points: string; localities: string };
type UiCriterion = { on: boolean; points: string; community: string; choices: Record<string, string>; bands: UiBand[] };

function uiCriteria(kinds: CriterionKind[], saved: CriterionDraft[]): Record<string, UiCriterion> {
  return Object.fromEntries(
    kinds.map((k) => {
      const s = saved.find((c) => c.kind === k.code);
      return [
        k.code,
        {
          on: Boolean(s),
          points: s?.answer === "yes" ? String(s.points) : "",
          community: s?.answer === "yes" ? (s.community ?? "") : "",
          choices: Object.fromEntries((k.choices ?? []).map((c) => [c.code, s?.answer === "choice" ? String(s.choices[c.code] ?? "") : ""])),
          bands:
            s?.answer === "bands"
              ? s.bands.map((b) => ({ label: b.label, points: String(b.points), localities: b.localities.join("\n") }))
              : [{ label: "", points: "", localities: "" }],
        },
      ];
    }),
  );
}

function drafts(kinds: CriterionKind[], ui: Record<string, UiCriterion>): CriterionDraft[] {
  return kinds
    .filter((k) => ui[k.code]?.on)
    .map((k): CriterionDraft => {
      const c = ui[k.code]!;
      if (k.answer === "choice") {
        return { kind: k.code, answer: "choice", choices: Object.fromEntries(Object.entries(c.choices).map(([code, p]) => [code, whole(p)])) };
      }
      if (k.answer === "bands") {
        return {
          kind: k.code,
          answer: "bands",
          bands: c.bands.map((b) => ({ label: b.label.trim(), points: whole(b.points), localities: parseLocalities(b.localities) })),
        };
      }
      return { kind: k.code, answer: "yes", points: whole(c.points), ...(k.minorityOnly ? { community: c.community } : {}) };
    });
}

export default function EntrySchemeEditor({
  school,
  terms,
  sessions,
  session,
  kinds,
  classes,
  scheme,
}: {
  school: string;
  terms: Terms;
  sessions: SessionChoice[];
  session: { id: string; name: string };
  kinds: CriterionKind[];
  classes: EntryClass[];
  scheme: SchemeView;
}) {
  const copy = entryLevelCopy(terms);
  const locked = scheme?.status === "published";
  // Parts changed here and not saved yet: publishing uses what is saved.
  const [unsaved, setUnsaved] = useState<Record<string, boolean>>({});
  const mark = (part: string, on: boolean) => setUnsaved((all) => ({ ...all, [part]: on }));

  return (
    <div className="mt-8 flex flex-col gap-6">
      {sessions.length > 1 ? (
        <nav aria-label={copy.sessionPicker} className="flex flex-wrap gap-2">
          {sessions.map((s) => (
            <Link
              key={s.id}
              href={`/${school}/admissions/entry-level?session=${s.id}`}
              aria-current={s.id === session.id ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-md border px-4 text-[15px] ${
                s.id === session.id ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
              }`}
            >
              {copy.sessionName(s.name, s.current)}
            </Link>
          ))}
        </nav>
      ) : null}

      <p role="status" className={`text-[18px] ${locked ? "text-text" : "text-muted"}`}>
        {locked && scheme?.publishedAt ? copy.status.published(formatDate(scheme.publishedAt.slice(0, 10))) : copy.status.draft}
      </p>

      <SeatsPanel school={school} copy={copy} session={session.id} classes={classes} locked={locked} onChange={(on) => mark("seats", on)} />
      <SchedulePanel school={school} copy={copy} session={session.id} steps={scheme?.steps ?? []} locked={locked} onChange={(on) => mark("steps", on)} />
      <CriteriaPanel school={school} copy={copy} session={session.id} kinds={kinds} saved={scheme?.criteria ?? []} locked={locked} onChange={(on) => mark("criteria", on)} />
      {locked ? null : (
        <PublishPanel
          school={school}
          copy={copy}
          scheme={scheme}
          classes={classes}
          unsaved={Object.values(unsaved).some(Boolean)}
        />
      )}
    </div>
  );
}

type UiSeats = { seats: string; generalFill: Fill; groups: Record<GroupKind, { seats: string; fill: Fill }> };

function uiSeats(c: EntryClass): UiSeats {
  return {
    seats: c.seats === null ? "" : String(c.seats),
    generalFill: c.generalFill,
    groups: Object.fromEntries(
      GROUP_KINDS.map((kind) => {
        const g = c.groups.find((x) => x.kind === kind);
        return [kind, { seats: g ? String(g.seats) : "", fill: g && g.fill !== "discretion" ? g.fill : "points" }];
      }),
    ) as UiSeats["groups"],
  };
}

/** The groups typed for a Class, as the action takes them: an empty box is no group. */
function groupsOf(ui: UiSeats): SeatGroup[] {
  return GROUP_KINDS.filter((kind) => ui.groups[kind].seats.trim()).map((kind) => ({
    kind,
    seats: whole(ui.groups[kind].seats),
    fill: kind === "management" ? "discretion" : ui.groups[kind].fill,
  }));
}

function SeatsPanel({
  school,
  copy,
  session,
  classes,
  locked,
  onChange,
}: {
  school: string;
  copy: Copy;
  session: string;
  classes: EntryClass[];
  locked: boolean;
  onChange: (unsaved: boolean) => void;
}) {
  const [ui, setUi] = useState<Record<string, UiSeats>>(Object.fromEntries(classes.map((c) => [c.id, uiSeats(c)])));
  const action = useSetupAction();
  const change = (id: string, next: Partial<UiSeats>) => {
    setUi((all) => ({ ...all, [id]: { ...all[id]!, ...next } }));
    onChange(true);
  };
  const fillWord = (fill: Fill | "discretion") => (fill === "discretion" ? copy.seats.byManagement : copy.seats.fills[fill].toLowerCase());
  return (
    <section aria-labelledby="entry-seats" className={PANEL}>
      <div className="flex flex-col gap-1">
        <h2 id="entry-seats" className={H2}>
          {copy.seats.heading}
        </h2>
        <p className={INTRO}>{locked ? copy.seats.intro : `${copy.seats.intro} ${copy.seats.introEdit}`}</p>
      </div>
      <ul className="grid gap-4 lg:grid-cols-2">
        {classes.map((c) => {
          const u = ui[c.id]!;
          const n = whole(u.seats);
          const counted = Number.isInteger(n) && n > 0;
          const groups = groupsOf(u);
          const general = counted ? generalSeats(n, groups.filter((g) => Number.isInteger(g.seats))) : null;
          if (locked) {
            return (
              <li key={c.id} className="flex flex-col gap-1 rounded-md border border-border bg-bg p-4">
                <p className="text-[18px] text-text">
                  <span className="font-medium">{c.name}</span>: {c.seats === null ? copy.seats.none : c.seats}
                </p>
                {c.seats !== null ? (
                  <>
                    <p className="text-[15px] text-muted tabular-nums">{copy.seats.split(lotterySeats(c.seats), openSeats(c.seats))}</p>
                    {c.groups.map((g) => (
                      <p key={g.kind} className="text-[15px] text-text tabular-nums">
                        {copy.seats.groupLine(copy.seats.groups[g.kind], g.seats, fillWord(g.fill))}
                      </p>
                    ))}
                    <p className="text-[15px] text-text tabular-nums">{copy.seats.general(generalSeats(c.seats, c.groups), copy.seats.fills[c.generalFill])}</p>
                  </>
                ) : null}
              </li>
            );
          }
          return (
            <li key={c.id} className="flex flex-col gap-4 rounded-md border border-border bg-bg p-4">
              <div className="flex flex-col gap-1">
                <TextField
                  id={`seats-${c.id}`}
                  label={copy.seats.label(c.name)}
                  inputMode="numeric"
                  value={u.seats}
                  onChange={(e) => change(c.id, { seats: e.target.value })}
                  readOnly={action.pending}
                  width={WIDTH.short}
                />
                <p className="text-[15px] text-muted tabular-nums">
                  {counted ? copy.seats.split(lotterySeats(n), openSeats(n)) : copy.seats.none}
                </p>
              </div>
              {counted ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <p className="text-[15px] font-medium text-text">{copy.seats.groupsHeading}</p>
                    <p className="text-[15px] text-muted max-w-[70ch]">{copy.seats.groupsHint}</p>
                  </div>
                  {GROUP_KINDS.map((kind) => (
                    <div key={kind} className="flex flex-wrap items-end gap-3">
                      <TextField
                        id={`group-${c.id}-${kind}`}
                        label={copy.seats.groups[kind]}
                        inputMode="numeric"
                        value={u.groups[kind].seats}
                        onChange={(e) => change(c.id, { groups: { ...u.groups, [kind]: { ...u.groups[kind], seats: e.target.value } } })}
                        readOnly={action.pending}
                        width={WIDTH.short}
                      />
                      {kind === "management" ? (
                        <p className="max-w-[40ch] pb-2 text-[15px] text-muted">{copy.seats.managementHint}</p>
                      ) : (
                        <SelectField
                          id={`group-${c.id}-${kind}-fill`}
                          label={copy.seats.fill}
                          value={u.groups[kind].fill}
                          onChange={(e) =>
                            change(c.id, { groups: { ...u.groups, [kind]: { ...u.groups[kind], fill: e.target.value as Fill } } })
                          }
                          disabled={action.pending}
                          width={WIDTH.short}
                        >
                          <option value="points">{copy.seats.fills.points}</option>
                          <option value="lottery">{copy.seats.fills.lottery}</option>
                        </SelectField>
                      )}
                    </div>
                  ))}
                  <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
                    <p className="pb-2 text-[15px] font-medium text-text tabular-nums">
                      {copy.seats.general(general ?? 0, copy.seats.fills[u.generalFill])}
                    </p>
                    <SelectField
                      id={`general-${c.id}-fill`}
                      label={copy.seats.generalFill}
                      value={u.generalFill}
                      onChange={(e) => change(c.id, { generalFill: e.target.value as Fill })}
                      disabled={action.pending}
                      width={WIDTH.short}
                    >
                      <option value="points">{copy.seats.fills.points}</option>
                      <option value="lottery">{copy.seats.fills.lottery}</option>
                    </SelectField>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {locked ? null : (
        <div className="flex flex-wrap items-center gap-4">
          <PrimaryButton
            type="button"
            busy={action.pending}
            onClick={() =>
              action.run(
                () =>
                  saveEntrySeats(
                    school,
                    session,
                    classes.map((c) => {
                      const u = ui[c.id]!;
                      return u.seats.trim()
                        ? { classLevelId: c.id, seats: whole(u.seats), generalFill: u.generalFill, groups: groupsOf(u) }
                        : { classLevelId: c.id, seats: null };
                    }),
                  ),
                { doneMessage: copy.seats.saved, onDone: () => onChange(false) },
              )
            }
          >
            {copy.seats.save}
          </PrimaryButton>
          <FormMessage error={action.error} done={action.done} />
        </div>
      )}
    </section>
  );
}

function SchedulePanel({
  school,
  copy,
  session,
  steps,
  locked,
  onChange,
}: {
  school: string;
  copy: Copy;
  session: string;
  steps: StepDate[];
  locked: boolean;
  onChange: (unsaved: boolean) => void;
}) {
  const [dates, setDates] = useState<Record<StepCode, { from: string; until: string }>>(
    Object.fromEntries(
      STEPS.map((s) => {
        const saved = steps.find((x) => x.step === s.code);
        return [s.code, { from: saved?.startsOn ?? "", until: saved?.endsOn ?? "" }];
      }),
    ) as Record<StepCode, { from: string; until: string }>,
  );
  const action = useSetupAction();
  const set = (code: StepCode, part: "from" | "until", value: string) => {
    setDates((all) => ({ ...all, [code]: { ...all[code], [part]: value } }));
    onChange(true);
  };
  return (
    <section aria-labelledby="entry-schedule" className={PANEL}>
      <div className="flex flex-col gap-1">
        <h2 id="entry-schedule" className={H2}>
          {copy.schedule.heading}
        </h2>
        <p className={INTRO}>{copy.schedule.intro}</p>
      </div>
      <ol className="flex flex-col divide-y divide-border border-y border-border">
        {STEPS.map((s) => {
          const d = dates[s.code];
          const required = REQUIRED_STEPS.includes(s.code);
          const guide =
            "delhi2026Until" in s
              ? copy.schedule.guideWindow(formatDate(s.delhi2026), formatDate(s.delhi2026Until))
              : copy.schedule.guide(formatDate(s.delhi2026));
          return (
            <li key={s.code} className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 py-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-[15px] font-medium text-text">
                  {copy.schedule.steps[s.code]}
                  {required && !locked ? <span className="ml-2 text-[15px] font-normal text-muted">({copy.schedule.required})</span> : null}
                </p>
                <p className="text-[15px] text-muted">{guide}</p>
              </div>
              {locked ? (
                <p className="text-[15px] text-text tabular-nums">
                  {d.from ? (s.window && d.until ? `${formatDate(d.from)} to ${formatDate(d.until)}` : formatDate(d.from)) : copy.readOnly.notSet}
                </p>
              ) : (
                <div className="flex flex-wrap gap-3">
                  <TextField
                    id={`step-${s.code}`}
                    label={s.window ? copy.schedule.from : copy.schedule.day}
                    type="date"
                    value={d.from}
                    onChange={(e) => set(s.code, "from", e.target.value)}
                    readOnly={action.pending}
                    width={WIDTH.date}
                  />
                  {s.window ? (
                    <TextField
                      id={`step-${s.code}-until`}
                      label={copy.schedule.until}
                      type="date"
                      value={d.until}
                      onChange={(e) => set(s.code, "until", e.target.value)}
                      readOnly={action.pending}
                      width={WIDTH.date}
                    />
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {locked ? null : (
        <div className="flex flex-wrap items-center gap-4">
          <PrimaryButton
            type="button"
            busy={action.pending}
            onClick={() =>
              action.run(
                () =>
                  saveEntrySchedule(
                    school,
                    session,
                    STEPS.map((s) => ({ step: s.code, startsOn: dates[s.code].from, endsOn: s.window ? dates[s.code].until || null : null })),
                  ),
                { doneMessage: copy.schedule.saved, onDone: () => onChange(false) },
              )
            }
          >
            {copy.schedule.save}
          </PrimaryButton>
          <FormMessage error={action.error} done={action.done} />
        </div>
      )}
    </section>
  );
}

function CriteriaPanel({
  school,
  copy,
  session,
  kinds,
  saved,
  locked,
  onChange,
}: {
  school: string;
  copy: Copy;
  session: string;
  kinds: CriterionKind[];
  saved: CriterionDraft[];
  locked: boolean;
  onChange: (unsaved: boolean) => void;
}) {
  const [ui, setUi] = useState<Record<string, UiCriterion>>(() => uiCriteria(kinds, saved));
  const action = useSetupAction();
  const change = (code: string, next: Partial<UiCriterion>) => {
    setUi((all) => ({ ...all, [code]: { ...all[code]!, ...next } }));
    onChange(true);
  };
  const chosen = drafts(kinds, ui);
  const total = totalPoints(chosen.map((c) => sanitize(c)));

  if (locked) {
    return (
      <section aria-labelledby="entry-criteria" className={PANEL}>
        <h2 id="entry-criteria" className={H2}>
          {copy.criteria.heading}
        </h2>
        {saved.length === 0 ? <p className="text-[15px] text-muted">{copy.criteria.none}</p> : null}
        <ul className="flex flex-col gap-4">
          {saved.map((c) => {
            const k = kinds.find((x) => x.code === c.kind);
            return (
              <li key={c.kind} className="flex flex-col gap-1">
                <p className="text-[18px] font-medium text-text">
                  {k?.label ?? c.kind}
                  {c.answer === "yes" && c.community ? `: ${c.community}` : ""}
                </p>
                {c.answer === "yes" ? (
                  <p className="text-[15px] text-text tabular-nums">{c.points} {copy.criteria.points.toLowerCase()}</p>
                ) : c.answer === "choice" ? (
                  <p className="text-[15px] text-text tabular-nums">
                    {(k?.choices ?? []).map((ch) => `${ch.label}: ${c.choices[ch.code] ?? 0}`).join(" · ")}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {c.bands.map((b) => (
                      <li key={b.label} className="text-[15px] text-text">
                        <span className="tabular-nums">
                          {b.label}: {b.points} {copy.criteria.points.toLowerCase()}
                        </span>
                        <span className="block text-[15px] text-muted">{b.localities.length ? b.localities.join(", ") : copy.readOnly.noLocalities}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-[15px] text-text tabular-nums">{copy.criteria.total(totalPoints(saved))}</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="entry-criteria" className={PANEL}>
      <div className="flex flex-col gap-1">
        <h2 id="entry-criteria" className={H2}>
          {copy.criteria.heading}
        </h2>
        <p className={INTRO}>{copy.criteria.intro}</p>
      </div>
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {kinds.map((k) => {
          const c = ui[k.code]!;
          return (
            <li key={k.code} className="flex flex-col gap-3 py-4">
              <div className="flex flex-col gap-1">
                <CheckChip checked={c.on} onChange={() => change(k.code, { on: !c.on })} readOnly={action.pending}>
                  {k.label}
                </CheckChip>
                <p className="text-[15px] text-muted max-w-[80ch]">{k.hint}</p>
              </div>
              {!c.on ? null : k.answer === "yes" ? (
                <div className="flex flex-wrap gap-4">
                  {k.minorityOnly ? (
                    <TextField
                      id={`community-${k.code}`}
                      label={copy.criteria.community}
                      hint={copy.criteria.communityHint}
                      value={c.community}
                      maxLength={60}
                      onChange={(e) => change(k.code, { community: e.target.value })}
                      readOnly={action.pending}
                    />
                  ) : null}
                  <TextField
                    id={`points-${k.code}`}
                    label={copy.criteria.points}
                    inputMode="numeric"
                    value={c.points}
                    onChange={(e) => change(k.code, { points: e.target.value })}
                    readOnly={action.pending}
                    width={WIDTH.short}
                  />
                </div>
              ) : k.answer === "choice" ? (
                <div className="flex flex-wrap gap-4">
                  {(k.choices ?? []).map((ch) => (
                    <TextField
                      key={ch.code}
                      id={`points-${k.code}-${ch.code}`}
                      label={`${ch.label}: ${copy.criteria.points.toLowerCase()}`}
                      inputMode="numeric"
                      value={c.choices[ch.code] ?? ""}
                      onChange={(e) => change(k.code, { choices: { ...c.choices, [ch.code]: e.target.value } })}
                      readOnly={action.pending}
                      width={WIDTH.short}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <p className={INTRO}>{copy.criteria.bandsIntro}</p>
                  <ol className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                    {c.bands.map((b, i) => {
                      const setBand = (next: Partial<UiBand>) =>
                        change(k.code, { bands: c.bands.map((x, j) => (j === i ? { ...x, ...next } : x)) });
                      return (
                        <li key={i} className="flex flex-col gap-3 rounded-md border border-border bg-bg p-4">
                          <p className="text-[15px] font-medium text-text">{copy.criteria.bandLabel(i + 1)}</p>
                          <div className="flex flex-wrap gap-3">
                            <TextField
                              id={`band-${i}-label`}
                              label={copy.criteria.bandName}
                              placeholder={copy.criteria.bandPlaceholder}
                              value={b.label}
                              maxLength={60}
                              onChange={(e) => setBand({ label: e.target.value })}
                              readOnly={action.pending}
                            />
                            <TextField
                              id={`band-${i}-points`}
                              label={copy.criteria.points}
                              inputMode="numeric"
                              value={b.points}
                              onChange={(e) => setBand({ points: e.target.value })}
                              readOnly={action.pending}
                              width={WIDTH.short}
                            />
                          </div>
                          <TextAreaField
                            id={`band-${i}-localities`}
                            label={copy.criteria.localities}
                            hint={copy.criteria.localitiesHint}
                            value={b.localities}
                            rows={5}
                            onChange={(e) => setBand({ localities: e.target.value })}
                            readOnly={action.pending}
                            width="w-full"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[15px] text-muted">{copy.criteria.localitiesCount(parseLocalities(b.localities).length)}</p>
                            {c.bands.length > 1 ? (
                              <TextButton
                                type="button"
                                onClick={() => change(k.code, { bands: c.bands.filter((_, j) => j !== i) })}
                                busy={action.pending}
                              >
                                {copy.criteria.removeBand}
                              </TextButton>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                  {c.bands.length < MAX_BANDS ? (
                    <div>
                      <SecondaryButton
                        type="button"
                        busy={action.pending}
                        onClick={() => change(k.code, { bands: [...c.bands, { label: "", points: "", localities: "" }] })}
                      >
                        {copy.criteria.addBand}
                      </SecondaryButton>
                    </div>
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-1">
        <p className="text-[18px] font-medium text-text tabular-nums">{copy.criteria.total(total)}</p>
        <p className="text-[15px] text-muted">{copy.criteria.totalHint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton
          type="button"
          busy={action.pending}
          onClick={() => action.run(() => saveEntryCriteria(school, session, chosen), { doneMessage: copy.criteria.saved, onDone: () => onChange(false) })}
        >
          {copy.criteria.save}
        </PrimaryButton>
        <FormMessage error={action.error} done={action.done} />
      </div>
    </section>
  );
}

/** Points not yet typed count as none in the running total. */
function sanitize(c: CriterionDraft): CriterionDraft {
  const n = (p: number) => (Number.isFinite(p) ? p : 0);
  if (c.answer === "yes") return { ...c, points: n(c.points) };
  if (c.answer === "choice") return { ...c, choices: Object.fromEntries(Object.entries(c.choices).map(([k, p]) => [k, n(p)])) };
  return { ...c, bands: c.bands.map((b) => ({ ...b, points: n(b.points) })) };
}

function PublishPanel({
  school,
  copy,
  scheme,
  classes,
  unsaved,
}: {
  school: string;
  copy: Copy;
  scheme: SchemeView;
  classes: EntryClass[];
  unsaved: boolean;
}) {
  const action = useSetupAction();
  const [confirming, setConfirming] = useState(false);
  const missing = missingBeforePublishing({
    classes: classes.filter((c) => c.seats !== null).map((c) => ({ seats: c.seats!, generalFill: c.generalFill, groups: c.groups })),
    criteria: scheme?.criteria ?? [],
    steps: scheme?.steps ?? [],
  });
  return (
    <section aria-labelledby="entry-publish" className={PANEL}>
      <div className="flex flex-col gap-1">
        <h2 id="entry-publish" className={H2}>
          {copy.publish.heading}
        </h2>
        <p className={INTRO}>{copy.publish.intro}</p>
      </div>
      {missing.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-[15px] text-text">{copy.publish.stillNeeded}</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px] text-text">
            {missing.map((m) => (
              <li key={m}>{copy.publish.missing[m]}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-[15px] text-text">{copy.publish.ready}</p>
      )}
      {unsaved ? <p className="text-[15px] text-text">{copy.publish.unsaved}</p> : null}
      {confirming && scheme ? (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-4">
          <p className="text-[15px] text-text">{copy.publish.confirm}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() => action.run(() => publishEntryScheme(school, scheme.id, scheme.updatedAt), { doneMessage: copy.publish.published })}
            >
              {copy.publish.yes}
            </PrimaryButton>
            <SecondaryButton type="button" busy={action.pending} onClick={() => setConfirming(false)}>
              {copy.publish.cancel}
            </SecondaryButton>
          </div>
        </div>
      ) : (
        <div>
          <PrimaryButton type="button" disabled={missing.length > 0 || unsaved || !scheme} onClick={() => setConfirming(true)}>
            {copy.publish.publish}
          </PrimaryButton>
        </div>
      )}
      <FormMessage error={action.error} done={action.done} />
    </section>
  );
}
