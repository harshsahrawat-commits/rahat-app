"use client";

/**
 * The Timetable screen of School set-up (docs/timetable.md): the bell times
 * of the session shown, in the order they ring, and the school's rooms. Add a
 * period or a room, change one in place, or remove one no lesson uses. Every
 * change goes through app/actions/setup-timetable.ts, which the database
 * checks again.
 *
 * Keyboard and screen readers (see ui/buttons.tsx), as on Session and terms:
 * opening an edit form focuses its first field; saving or cancelling returns
 * to the Edit button; adding keeps the focus in the emptied form, so periods
 * can be added in a run; removing moves the focus to the list's heading.
 *
 * Each block shows only its latest action's words (#847): a change saved in
 * an edit form, which closes, says "Saved." where the Add messages show, and
 * a new action clears whatever an earlier one said, a refused draft's message
 * in the Add form included.
 */

import { useEffect, useId, useRef, useState } from "react";
import {
  addPeriod,
  addRoom,
  removePeriod,
  removeRoom,
  renameRoom,
  updatePeriod,
  type PeriodInput,
} from "@/app/actions/setup-timetable";
import type { SetupResult } from "@/lib/school/setup-result";
import { clockInWords, lengthInMinutes } from "@/lib/timetable/times";
import { ADMIN_COPY } from "../copy";
import Parts from "../ui/Parts";
import { ConfirmRemove, PrimaryButton, TextButton } from "../ui/buttons";
import { FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { timetableCopy } from "./copy";

export type PeriodView = { id: string; name: string; startsAt: string; endsAt: string };
export type RoomView = { id: string; name: string };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const COMMON = ADMIN_COPY.common;
const copy = timetableCopy();
const TIME_WIDTH = "w-full sm:w-[9.5rem]";

/** A block's turns: every action takes the next number as it starts, and only the latest one's words show. */
type Turns = {
  latest: number;
  begin: () => number;
  /** Words for the block's own line, from an action whose form or row is gone (an edit closed, a row removed). */
  say: (turn: number, words: string) => void;
  /** Whether no later action has started since this turn: only then may it move the focus. */
  isLatest: (turn: number) => boolean;
};

function useTurns(): Turns & { said: string | null } {
  const count = useRef(0);
  const [latest, setLatest] = useState(0);
  const [said, setSaid] = useState<{ turn: number; words: string } | null>(null);
  return {
    latest,
    begin: () => {
      count.current += 1;
      setLatest(count.current);
      return count.current;
    },
    say: (turn, words) => setSaid({ turn, words }),
    isLatest: (turn) => turn === count.current,
    said: said && said.turn === latest ? said.words : null,
  };
}

export default function TimetableManager({
  school,
  session,
  periods,
  rooms,
}: {
  school: string;
  session: { id: string; name: string };
  periods: PeriodView[];
  rooms: RoomView[];
}) {
  return (
    <div className="mt-10 grid gap-x-16 gap-y-14 @min-[60rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <PeriodsBlock school={school} session={session} periods={periods} />
      <RoomsBlock school={school} rooms={rooms} />
    </div>
  );
}

// ─── bell times ──────────────────────────────────────────────────────────────

function PeriodsBlock({
  school,
  session,
  periods,
}: {
  school: string;
  session: { id: string; name: string };
  periods: PeriodView[];
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const turns = useTurns();
  const p = copy.periods;

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <h2 id={headingId} ref={heading} tabIndex={-1} className={H2}>
        {p.heading}
      </h2>
      <p className="mt-3 text-[15px] leading-[1.55] text-muted">{p.intro(session.name)}</p>
      {periods.length === 0 ? (
        <p className="mt-5 text-[15px] text-muted">{p.empty(session.name)}</p>
      ) : (
        <ul aria-label={p.listLabel(session.name)} className="mt-5 divide-y divide-border rounded-md border border-border bg-bg">
          {periods.map((period) => (
            <li key={period.id} className="px-4 py-2">
              <PeriodRow school={school} session={session} period={period} turns={turns} onRemoved={() => heading.current?.focus()} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <h3 className="text-[15px] font-medium text-text">
          <span aria-hidden="true">{p.add}</span>
          <span className="sr-only">{p.addFor(session.name)}</span>
        </h3>
        <PeriodForm
          idPrefix={`period-new-${session.id}`}
          submitLabel={p.submit}
          pendingLabel={p.adding}
          clearOnDone
          turns={turns}
          onSubmit={(input) => addPeriod(school, session.id, input)}
          doneMessage={(input) => p.added(input.name.trim())}
        />
        <FormMessage done={turns.said} />
      </div>
    </section>
  );
}

function PeriodRow({
  school,
  session,
  period,
  turns,
  onRemoved,
}: {
  school: string;
  session: { id: string; name: string };
  period: PeriodView;
  turns: Turns;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const [removeTurn, setRemoveTurn] = useState(0);
  const editButton = useRef<HTMLButtonElement>(null);
  const remove = useSetupAction();
  const p = copy.periods;

  useEffect(() => {
    if (!editing && returnFocus) {
      editButton.current?.focus();
      setReturnFocus(false);
    }
  }, [editing, returnFocus]);

  if (editing) {
    // The focus returns to Edit unless a later action in the block has it.
    const close = (focus: boolean) => {
      setEditing(false);
      setReturnFocus(focus);
    };
    return (
      <div className="py-2">
        <PeriodForm
          idPrefix={`period-${period.id}`}
          initial={period}
          submitLabel={COMMON.save}
          pendingLabel={COMMON.saving}
          autoFocus
          turns={turns}
          onSubmit={(input) => updatePeriod(school, period.id, input)}
          onDone={(turn) => {
            turns.say(turn, COMMON.saved);
            close(turns.isLatest(turn));
          }}
          onCancel={() => close(true)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6">
      <p className="text-[15px] text-text">
        <span className="font-medium">{period.name}</span>
        <span className="text-muted">
          {" · "}
          <Parts
            parts={[
              p.times(clockInWords(period.startsAt), clockInWords(period.endsAt)),
              p.minutes(lengthInMinutes(period.startsAt, period.endsAt)),
            ]}
          />
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-x-4">
        <TextButton ref={editButton} type="button" aria-label={p.editAria(period.name)} onClick={() => setEditing(true)}>
          {COMMON.edit}
        </TextButton>
        <ConfirmRemove
          label={COMMON.remove}
          ariaLabel={p.removeAria(period.name)}
          question={p.removeQuestion(period.name, session.name)}
          confirmLabel={COMMON.remove}
          pendingLabel={COMMON.removing}
          cancelLabel={COMMON.cancel}
          pending={remove.pending}
          error={removeTurn === turns.latest ? remove.error : null}
          onConfirm={() => {
            const turn = turns.begin();
            setRemoveTurn(turn);
            remove.run(() => removePeriod(school, period.id), {
              onDone: () => {
                turns.say(turn, p.removed(period.name));
                if (turns.isLatest(turn)) onRemoved();
              },
            });
          }}
        />
      </div>
    </div>
  );
}

function PeriodForm({
  idPrefix,
  initial,
  submitLabel,
  pendingLabel,
  autoFocus,
  clearOnDone,
  turns,
  onSubmit,
  onDone,
  onCancel,
  doneMessage,
}: {
  idPrefix: string;
  initial?: PeriodInput;
  submitLabel: string;
  pendingLabel: string;
  autoFocus?: boolean;
  /** Empty the form after a save and keep the focus in it (adding in a run). */
  clearOnDone?: boolean;
  turns: Turns;
  onSubmit: (input: PeriodInput) => Promise<SetupResult>;
  /** After a save, with the save's turn, for words said in the block once this form closes. */
  onDone?: (turn: number) => void;
  onCancel?: () => void;
  doneMessage?: (input: PeriodInput) => string;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [startsAt, setStartsAt] = useState(initial?.startsAt ?? "");
  const [endsAt, setEndsAt] = useState(initial?.endsAt ?? "");
  const [field, setField] = useState<"name" | "times" | null>(null);
  const [turn, setTurn] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  // Only the block's latest action speaks: an earlier one's words, and its field marks, step back.
  const latest = turn === turns.latest;
  const error = latest ? action.error : null;
  const f = copy.periods.fields;

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus();
  }, [autoFocus]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const input = { name, startsAt, endsAt };
    const mine = turns.begin();
    setTurn(mine);
    setField(null);
    action.run(
      async () => {
        const result = await onSubmit(input);
        if (!result.ok) {
          const at = result.field === "name" ? "name" : result.field === "times" ? "times" : null;
          setField(at);
          if (at) (at === "name" ? nameRef.current : startRef.current)?.focus();
        }
        return result;
      },
      {
        doneMessage: doneMessage?.(input),
        onDone: () => {
          if (clearOnDone) {
            setName("");
            setStartsAt("");
            setEndsAt("");
            nameRef.current?.focus();
          }
          onDone?.(mine);
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <TextField
          ref={nameRef}
          id={`${idPrefix}-name`}
          label={f.name}
          placeholder={f.namePlaceholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={field === "name" ? error : null}
          width="w-full sm:w-[12rem]"
          frameClassName="w-full sm:w-auto"
        />
        <TextField
          ref={startRef}
          id={`${idPrefix}-starts`}
          type="time"
          label={f.startsAt}
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
          readOnly={action.pending}
          error={field === "times" ? error : null}
          width={TIME_WIDTH}
          frameClassName="w-full sm:w-auto"
        />
        <TextField
          id={`${idPrefix}-ends`}
          type="time"
          label={f.endsAt}
          value={endsAt}
          onChange={(e) => setEndsAt(e.target.value)}
          readOnly={action.pending}
          aria-invalid={field === "times" && latest ? true : undefined}
          width={TIME_WIDTH}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? pendingLabel : submitLabel}
        </PrimaryButton>
        {onCancel ? (
          <TextButton type="button" onClick={onCancel}>
            {COMMON.cancel}
          </TextButton>
        ) : null}
      </div>
      <FormMessage error={field ? null : error} done={latest ? action.done : null} />
    </form>
  );
}

// ─── rooms ───────────────────────────────────────────────────────────────────

function RoomsBlock({ school, rooms }: { school: string; rooms: RoomView[] }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const turns = useTurns();
  const r = copy.rooms;

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <h2 id={headingId} ref={heading} tabIndex={-1} className={H2}>
        {r.heading}
      </h2>
      <p className="mt-3 text-[15px] leading-[1.55] text-muted">{r.intro}</p>
      {rooms.length === 0 ? (
        <p className="mt-5 text-[15px] text-muted">{r.empty}</p>
      ) : (
        <ul aria-label={r.listLabel} className="mt-5 divide-y divide-border rounded-md border border-border bg-bg">
          {rooms.map((room) => (
            <li key={room.id} className="px-4 py-2">
              <RoomRow school={school} room={room} turns={turns} onRemoved={() => heading.current?.focus()} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <h3 className="text-[15px] font-medium text-text">{r.add}</h3>
        <RoomForm
          idPrefix="room-new"
          submitLabel={r.submit}
          pendingLabel={r.adding}
          clearOnDone
          turns={turns}
          onSubmit={(name) => addRoom(school, { name })}
          doneMessage={(name) => r.added(name.trim())}
        />
        <FormMessage done={turns.said} />
      </div>
    </section>
  );
}

function RoomRow({ school, room, turns, onRemoved }: { school: string; room: RoomView; turns: Turns; onRemoved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const [removeTurn, setRemoveTurn] = useState(0);
  const editButton = useRef<HTMLButtonElement>(null);
  const remove = useSetupAction();
  const r = copy.rooms;

  useEffect(() => {
    if (!editing && returnFocus) {
      editButton.current?.focus();
      setReturnFocus(false);
    }
  }, [editing, returnFocus]);

  if (editing) {
    // The focus returns to Edit unless a later action in the block has it.
    const close = (focus: boolean) => {
      setEditing(false);
      setReturnFocus(focus);
    };
    return (
      <div className="py-2">
        <RoomForm
          idPrefix={`room-${room.id}`}
          initial={room.name}
          submitLabel={COMMON.save}
          pendingLabel={COMMON.saving}
          autoFocus
          turns={turns}
          onSubmit={(name) => renameRoom(school, room.id, { name })}
          onDone={(turn) => {
            turns.say(turn, COMMON.saved);
            close(turns.isLatest(turn));
          }}
          onCancel={() => close(true)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6">
      <p className="text-[15px] font-medium text-text">{room.name}</p>
      <div className="flex flex-wrap items-center gap-x-4">
        <TextButton ref={editButton} type="button" aria-label={r.editAria(room.name)} onClick={() => setEditing(true)}>
          {COMMON.edit}
        </TextButton>
        <ConfirmRemove
          label={COMMON.remove}
          ariaLabel={r.removeAria(room.name)}
          question={r.removeQuestion(room.name)}
          confirmLabel={COMMON.remove}
          pendingLabel={COMMON.removing}
          cancelLabel={COMMON.cancel}
          pending={remove.pending}
          error={removeTurn === turns.latest ? remove.error : null}
          onConfirm={() => {
            const turn = turns.begin();
            setRemoveTurn(turn);
            remove.run(() => removeRoom(school, room.id), {
              onDone: () => {
                turns.say(turn, r.removed(room.name));
                if (turns.isLatest(turn)) onRemoved();
              },
            });
          }}
        />
      </div>
    </div>
  );
}

function RoomForm({
  idPrefix,
  initial,
  submitLabel,
  pendingLabel,
  autoFocus,
  clearOnDone,
  turns,
  onSubmit,
  onDone,
  onCancel,
  doneMessage,
}: {
  idPrefix: string;
  initial?: string;
  submitLabel: string;
  pendingLabel: string;
  autoFocus?: boolean;
  clearOnDone?: boolean;
  turns: Turns;
  onSubmit: (name: string) => Promise<SetupResult>;
  /** After a save, with the save's turn, for words said in the block once this form closes. */
  onDone?: (turn: number) => void;
  onCancel?: () => void;
  doneMessage?: (name: string) => string;
}) {
  const [name, setName] = useState(initial ?? "");
  const [nameError, setNameError] = useState(false);
  const [turn, setTurn] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const latest = turn === turns.latest;
  const error = latest ? action.error : null;

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus();
  }, [autoFocus]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = name;
    const mine = turns.begin();
    setTurn(mine);
    setNameError(false);
    action.run(
      async () => {
        const result = await onSubmit(typed);
        if (!result.ok && result.field === "name") {
          setNameError(true);
          nameRef.current?.focus();
        }
        return result;
      },
      {
        doneMessage: doneMessage?.(typed),
        onDone: () => {
          if (clearOnDone) {
            setName("");
            nameRef.current?.focus();
          }
          onDone?.(mine);
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-col gap-4">
      <TextField
        ref={nameRef}
        id={`${idPrefix}-name`}
        label={copy.rooms.fields.name}
        placeholder={copy.rooms.fields.namePlaceholder}
        value={name}
        onChange={(e) => setName(e.target.value)}
        readOnly={action.pending}
        autoComplete="off"
        error={nameError ? error : null}
        width={WIDTH.name}
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? pendingLabel : submitLabel}
        </PrimaryButton>
        {onCancel ? (
          <TextButton type="button" onClick={onCancel}>
            {COMMON.cancel}
          </TextButton>
        ) : null}
      </div>
      <FormMessage error={nameError ? null : error} done={latest ? action.done : null} />
    </form>
  );
}
