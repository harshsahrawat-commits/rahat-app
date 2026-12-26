"use client";

/**
 * School set-up › Clubs, houses and teams (docs/school-architecture.md,
 * "Houses, clubs and teams"): the houses, then the clubs, then the teams,
 * one card each, side by side on a wide screen. A card says how many
 * children are in it and who is in charge; the admin edits its name, colour
 * and note, puts someone in charge or ends their time, and closes it after
 * being asked. "Children" opens the group's own page, with its children and
 * its captains (../../clubs/[studentGroupId]/page.tsx). Closed ones wait under their
 * own line, to open again. Beside Houses, "Give houses" opens the page that
 * gives a whole Section its houses (houses/page.tsx), and "House points" the
 * one with every house's points (points/page.tsx). Beside Clubs, "Club
 * choices" opens what families read before they choose (choices/page.tsx).
 *
 * The database decides every rule (migration 20261223080000): two running
 * ones of a kind never share a name, closing takes today and ends every
 * place, and one opened again starts empty. Every change goes through
 * app/actions/setup-clubs.ts, and who is in charge through
 * app/actions/setup-responsibilities.ts, because it is a responsibility.
 */

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { addStudentGroup, changeStudentGroup, closeStudentGroup, reopenStudentGroup } from "@/app/actions/setup-clubs";
import { assignResponsibility, endResponsibility } from "@/app/actions/setup-responsibilities";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import {
  HOUSE_COLOURS,
  IN_CHARGE_CODE,
  isHouseColour,
  STUDENT_GROUP_KINDS,
  type HouseColour,
  type StudentGroupKind,
} from "@/lib/school/student-groups";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import type { StaffOption } from "../structure-reads";
import { todayInIndia } from "../subjects/logic";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import EndOnForm from "../ui/EndOnForm";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import Parts from "../ui/Parts";
import { useSetupAction } from "../ui/useSetupAction";
import ColourSpot from "./ColourSpot";
import { clubsCopy, type ClubsCopy } from "./copy";
import { whoCanLead } from "./in-charge";
import type { ClubsPage, InChargeView, StudentGroupView } from "./read";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const LINK =
  "inline-flex min-h-[44px] items-center text-[15px] text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";
const H3 = "text-[18px] font-medium leading-[1.4] text-text focus:outline-none";
const day = (iso: string) => dayInWords(iso) ?? iso;

/**
 * The save of a form that closes once saved. What opened the form holds it,
 * because the page may still be waiting to redraw when the form has gone
 * (#252), and the button that opens the form waits with it.
 */
type Saving = ReturnType<typeof useSetupAction>;

export default function ClubsManager({
  school,
  terms,
  groups,
  staff,
  stopped,
  today,
}: {
  school: string;
  terms: Terms;
  groups: readonly StudentGroupView[];
  staff: readonly StaffOption[];
  stopped: ClubsPage["stopped"];
  /** Today in India, read on the server, so the page and the browser say the same. */
  today: string;
}) {
  const copy = clubsCopy(terms);
  return (
    <>
      {STUDENT_GROUP_KINDS.map((kind) => (
        <KindSection
          key={kind}
          school={school}
          copy={copy}
          kind={kind}
          groups={groups.filter((g) => g.kind === kind)}
          staff={staff}
          stopped={stopped[kind]}
          today={today}
        />
      ))}
    </>
  );
}

// ─── the houses, the clubs or the teams ──────────────────────────────────────

function KindSection({
  school,
  copy,
  kind,
  groups,
  staff,
  stopped,
  today,
}: {
  school: string;
  copy: ClubsCopy;
  kind: StudentGroupKind;
  groups: readonly StudentGroupView[];
  staff: readonly StaffOption[];
  stopped: string | null;
  today: string;
}) {
  const words = copy.kinds[kind];
  const [adding, setAdding] = useState(false);
  const [announce, setAnnounce] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const running = groups.filter((g) => g.closedOn === null);
  const closed = groups.filter((g) => g.closedOn !== null);
  const add = useSetupAction();
  const used = new Set(running.map((g) => g.colour));
  const free = (Object.keys(HOUSE_COLOURS) as HouseColour[]).find((c) => !used.has(c)) ?? null;
  const said = (message: string) => {
    setAnnounce(message);
    heading.current?.focus();
  };

  return (
    <section aria-labelledby={`${kind}s`} className="mt-10">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h2 ref={heading} id={`${kind}s`} tabIndex={-1} className={H2}>
          {words.heading}
        </h2>
        {adding ? null : (
          <SecondaryButton
            type="button"
            busy={add.pending}
            onClick={() => {
              add.setError(null);
              setAnnounce(null);
              setAdding(true);
            }}
          >
            {words.add}
          </SecondaryButton>
        )}
        {kind === "house" && running.length > 0 ? (
          <>
            <Link href={`/${school}/admin/clubs/houses`} className={LINK}>
              {copy.houses.link}
            </Link>
            <Link href={`/${school}/admin/clubs/points`} className={LINK}>
              {copy.points.title}
            </Link>
          </>
        ) : null}
        {kind === "club" && running.length > 0 ? (
          <Link href={`/${school}/admin/clubs/choices`} className={LINK}>
            {copy.choices.title}
          </Link>
        ) : null}
        <FormMessage done={announce} />
      </div>
      {adding ? (
        <div className="mt-4 rounded-md border border-border bg-surface px-5 py-4">
          <DetailsForm
            action={add}
            copy={copy}
            kind={kind}
            start={{ name: "", colour: kind === "house" ? free : null, note: "" }}
            save={(details) => addStudentGroup(school, { kind, ...details })}
            words={{ save: words.add, saving: copy.add.adding }}
            onClose={(name) => {
              setAdding(false);
              if (name) said(copy.add.added(name));
            }}
          />
        </div>
      ) : null}
      {running.length === 0 ? (
        adding ? null : <p className="mt-4 text-[15px] text-muted">{words.none}</p>
      ) : (
        <ul aria-label={words.heading} className="mt-4 grid gap-5 has-[form]:items-start @min-[44rem]:grid-cols-2 @min-[72rem]:grid-cols-3 @min-[100rem]:grid-cols-4">
          {running.map((g) => (
            <li key={g.id} className="min-w-0">
              <GroupCard school={school} copy={copy} group={g} staff={staff} stopped={stopped} today={today} onLeft={said} />
            </li>
          ))}
        </ul>
      )}
      {closed.length > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer py-1 text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
            {copy.closed.summary(closed.length)}
          </summary>
          <ul className="mt-1 text-[15px] text-muted">
            {closed.map((g) => (
              <li key={g.id}>
                <ClosedRow school={school} copy={copy} group={g} onDone={said} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function ClosedRow({ school, copy, group: g, onDone }: { school: string; copy: ClubsCopy; group: StudentGroupView; onDone: (message: string) => void }) {
  const words = copy.closed;
  const action = useSetupAction();
  return (
    <div className="flex flex-wrap items-center gap-x-4">
      <Parts parts={[g.name, words.on(day(g.closedOn!))]} />
      <TextButton
        type="button"
        busy={action.pending}
        aria-label={words.openAria(g.name)}
        onClick={() => action.run(() => reopenStudentGroup(school, g.id), { onDone: () => onDone(words.opened(g.name)) })}
      >
        {action.pending ? words.opening : words.open}
      </TextButton>
      <FormMessage error={action.error} />
    </div>
  );
}

// ─── one house, club or team ─────────────────────────────────────────────────

function GroupCard({
  school,
  copy,
  group: g,
  staff,
  stopped,
  today,
  onLeft,
}: {
  school: string;
  copy: ClubsCopy;
  group: StudentGroupView;
  staff: readonly StaffOption[];
  stopped: string | null;
  today: string;
  /** Closed: the card is gone, and its section says so. */
  onLeft: (message: string) => void;
}) {
  const [open, setOpen] = useState<"edit" | "lead" | null>(null);
  const [announce, setAnnounce] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const close = useSetupAction();
  const save = useSetupAction();
  const show = (form: "edit" | "lead") => {
    save.setError(null);
    setOpen(form);
  };
  const said = (message: string | null) => {
    setOpen(null);
    setAnnounce(message);
    heading.current?.focus();
  };
  // Someone's time ended beside an open form: the form stays, with what is typed in it.
  const ended = (message: string) => {
    setAnnounce(message);
    heading.current?.focus();
  };

  return (
    <article aria-labelledby={`${g.id}-name`} className="flex h-full flex-col gap-3 rounded-md border border-border bg-surface px-5 py-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 ref={heading} id={`${g.id}-name`} tabIndex={-1} className={`${H3} min-w-0`}>
          {g.colour ? <ColourSpot colour={g.colour} /> : null}
          {g.name}
        </h3>
        <p className="shrink-0 text-[15px] text-muted">{copy.card.children(g.children)}</p>
      </header>
      {g.note ? <p className="text-[15px] leading-[1.5] text-muted [overflow-wrap:anywhere]">{g.note}</p> : null}
      <div>
        <h4 className="text-[15px] text-muted">{copy.card.inCharge}</h4>
        {g.inCharge.length === 0 ? (
          <p className="text-[15px] text-text">{copy.card.nobody}</p>
        ) : (
          <ul>
            {g.inCharge.map((p) => (
              <li key={p.id}>
                <InChargeRow school={school} copy={copy} group={g} person={p} today={today} onDone={ended} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {open === "edit" ? (
        <DetailsForm
          action={save}
          copy={copy}
          kind={g.kind}
          start={{ name: g.name, colour: g.colour, note: g.note ?? "" }}
          save={(details) => changeStudentGroup(school, g.id, details)}
          words={{ save: ADMIN_COPY.common.save, saving: ADMIN_COPY.common.saving }}
          onClose={(name) => said(name ? copy.edit.saved(name) : null)}
        />
      ) : null}
      {open === "lead" ? <InChargeForm action={save} school={school} copy={copy} group={g} staff={staff} stopped={stopped} onClose={said} /> : null}
      <div className="mt-auto flex flex-wrap items-center gap-x-4">
        {open === null ? (
          <>
            <a href={`/${school}/clubs/${g.id}`} aria-label={copy.card.pageAria(g.name)} className={LINK}>
              {copy.card.page}
            </a>
            <TextButton type="button" busy={save.pending} aria-label={copy.lead.aria(g.name)} onClick={() => show("lead")}>
              {copy.lead.button}
            </TextButton>
            <TextButton type="button" busy={save.pending} aria-label={copy.edit.aria(g.name)} onClick={() => show("edit")}>
              {copy.edit.button}
            </TextButton>
            <ConfirmRemove
              label={copy.close.button}
              ariaLabel={copy.close.aria(g.name)}
              question={copy.close.question(g.name, g.children, g.inCharge)}
              confirmLabel={copy.close.button}
              pendingLabel={copy.close.closing}
              cancelLabel={ADMIN_COPY.common.cancel}
              pending={close.pending}
              error={close.error}
              onConfirm={() => close.run(() => closeStudentGroup(school, g.id), { onDone: () => onLeft(copy.close.closed(g.name)) })}
              onCancel={() => close.setError(null)}
            />
          </>
        ) : null}
      </div>
      <FormMessage done={announce} />
    </article>
  );
}

// ─── who is in charge ────────────────────────────────────────────────────────

function InChargeRow({
  school,
  copy,
  group: g,
  person: p,
  today,
  onDone,
}: {
  school: string;
  copy: ClubsCopy;
  group: StudentGroupView;
  person: InChargeView;
  today: string;
  onDone: (message: string) => void;
}) {
  const words = copy.card;
  const when = p.to !== null ? words.until(day(p.from), day(p.to)) : p.from > today ? words.from(day(p.from)) : words.since(day(p.from));
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <p className="text-[15px] text-text">
        <Parts parts={[p.name, when]} />
      </p>
      <EndOnForm
        label={copy.lead.end}
        ariaLabel={copy.lead.endAria(p.name, g.name)}
        dateLabel={copy.lead.lastDay}
        confirmLabel={copy.lead.end}
        pendingLabel={copy.lead.ending}
        cancelLabel={ADMIN_COPY.common.cancel}
        min={p.from}
        onEnd={(on) => endResponsibility(school, p.id, on)}
        onDone={(on) => onDone(copy.lead.ended(p.name, g.name, day(on)))}
      />
    </div>
  );
}

function InChargeForm({
  action,
  school,
  copy,
  group: g,
  staff,
  stopped,
  onClose,
}: {
  action: Saving;
  school: string;
  copy: ClubsCopy;
  group: StudentGroupView;
  staff: readonly StaffOption[];
  stopped: string | null;
  onClose: (message: string | null) => void;
}) {
  const words = copy.lead;
  // The person the form shows, kept as the card's rows change beside it.
  const [shown, setShown] = useState("");
  const { offered, staffId } = whoCanLead(staff, g.inCharge, shown);
  if (staffId !== shown) setShown(staffId);
  const [from, setFrom] = useState(() => todayInIndia());
  const [field, setField] = useState<SetupField | null>(null);
  const idBase = useId();
  if (stopped !== null || offered.length === 0) {
    return (
      <div className="flex flex-col items-start gap-1 border-t border-border pt-3">
        <p className="text-[15px] leading-[1.5] text-text">{stopped !== null ? words.stopped(stopped) : staff.length === 0 ? words.noStaff : words.allInCharge(g.name)}</p>
        <TextButton type="button" onClick={() => onClose(null)}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
    );
  }
  const cancel = () => {
    if (!action.pending) onClose(null);
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        const person = staff.find((s) => s.id === staffId)?.name ?? "";
        setField(null);
        action.run(
          async () => {
            const result = await assignResponsibility(school, { staffId, code: IN_CHARGE_CODE[g.kind], studentGroupId: g.id, from });
            if (!result.ok) setField(result.field ?? null);
            return result;
          },
          { onDone: () => onClose(from > todayInIndia() ? words.savedFrom(person, g.name, day(from)) : words.saved(person, g.name)) },
        );
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
      className="flex flex-col gap-3 border-t border-border pt-3"
    >
      <SelectField
        id={`${idBase}-staff`}
        label={words.person}
        value={staffId}
        onChange={(e) => {
          if (!action.pending) setShown(e.target.value);
        }}
        autoFocus
        error={field === "staff" ? action.error : null}
      >
        {offered.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </SelectField>
      <TextField
        id={`${idBase}-from`}
        type="date"
        label={words.from}
        value={from}
        onChange={(e) => setFrom(e.target.value)}
        readOnly={action.pending}
        error={field === "from" ? action.error : null}
        after={dayWithWeekday(from)}
        width={WIDTH.date}
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? words.saving : ADMIN_COPY.common.save}
        </PrimaryButton>
        <TextButton type="button" onClick={cancel}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
      <FormMessage error={field === "staff" || field === "from" ? null : action.error} />
    </form>
  );
}

// ─── its name, colour and note ───────────────────────────────────────────────

type Details = { name: string; colour: HouseColour | null; note: string };

function DetailsForm({
  action,
  copy,
  kind,
  start,
  save,
  words,
  onClose,
}: {
  action: Saving;
  copy: ClubsCopy;
  kind: StudentGroupKind;
  start: Details;
  save: (details: Details) => Promise<SetupResult>;
  words: { save: string; saving: string };
  /** With the saved name, or null when nothing was saved. */
  onClose: (name: string | null) => void;
}) {
  const [name, setName] = useState(start.name);
  const [colour, setColour] = useState<HouseColour | null>(start.colour);
  const [note, setNote] = useState(start.note);
  const [field, setField] = useState<SetupField | null>(null);
  const idBase = useId();
  const cancel = () => {
    if (!action.pending) onClose(null);
  };
  const errorFor = (at: SetupField) => (field === at ? action.error : null);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        const typed = name.trim().replace(/\s+/g, " ");
        setField(null);
        action.run(
          async () => {
            const result = await save({ name, colour, note });
            if (!result.ok) setField(result.field ?? null);
            return result;
          },
          { onDone: () => onClose(typed) },
        );
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <TextField
          id={`${idBase}-name`}
          label={copy.fields.name}
          placeholder={copy.kinds[kind].example}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          autoFocus
          error={errorFor("name")}
          frameClassName="w-full sm:w-auto sm:min-w-[14rem]"
        />
        {kind === "house" ? (
          <SelectField
            id={`${idBase}-colour`}
            label={copy.fields.colour}
            value={colour ?? ""}
            onChange={(e) => {
              if (!action.pending) setColour(isHouseColour(e.target.value) ? e.target.value : null);
            }}
            error={errorFor("value")}
            width={WIDTH.short}
          >
            <option value="">{copy.fields.noColour}</option>
            {(Object.keys(HOUSE_COLOURS) as HouseColour[]).map((c) => (
              <option key={c} value={c}>
                {HOUSE_COLOURS[c].label}
              </option>
            ))}
          </SelectField>
        ) : null}
        <TextField
          id={`${idBase}-note`}
          label={copy.fields.note}
          optional={copy.fields.optional}
          hint={copy.fields.noteHint}
          placeholder={kind === "house" ? undefined : copy.fields.noteExample}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("description")}
          frameClassName="w-full sm:w-auto sm:min-w-[18rem]"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? words.saving : words.save}
        </PrimaryButton>
        <TextButton type="button" onClick={cancel}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
      <FormMessage error={field === "name" || field === "value" || field === "description" ? null : action.error} />
    </form>
  );
}
