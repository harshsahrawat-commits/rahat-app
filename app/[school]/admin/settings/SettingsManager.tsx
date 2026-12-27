"use client";

/**
 * The Settings screen: the school's details across the top, then three small
 * forms side by side on a wide screen, each saving one choice for the whole
 * school through app/actions/setup-settings.ts.
 *
 *   - School details: the school's name, which parents see, and its board and
 *     UDISE code, which Rahat keeps but does not use yet (the card says so).
 *     The board is typed, with one-tap suggestions (details.ts).
 *   - The word for Class. Before saving, it shows how School set-up will read
 *     with the new word, and offers to rename the Classes named with the old
 *     one ("Class IV" to "Grade IV").
 *   - The word for Section, with the same preview. Labels such as IV-A do not
 *     change.
 *   - The pass mark, which nothing reads until step 6; its note says so.
 *   - Messages (capability 3, R14): whom parents may write to, as two
 *     choices, and how many hours a teacher's typed answer may be given again
 *     to the other parents of that Section or subject, where an empty box
 *     goes back to Rahat's 36.
 *   - The notice period (docs/leaving-plan.md, Part 1): how many days'
 *     notice a member of staff and a family give, where an empty box goes
 *     back to Rahat's 30.
 *   - Parent-teacher meetings (audit F-286): when the first slot starts, how
 *     many roll numbers each slot holds and how long it lasts; all three
 *     boxes empty gives families no time (lib/calendar/ptm-times.ts).
 *
 * Keyboard and screen readers (see ui/buttons.tsx): a busy form ignores
 * presses instead of disabling its controls, so the focus stays where it was.
 * The previews and the renaming note are live regions, so a change of choice
 * is read out. When a save takes away the control that has the focus (the
 * renaming box, the Remove button), the focus moves to a control that stays.
 */

import { useId, useRef, useState } from "react";
import {
  removePassMark,
  saveClassWord,
  saveEarlyCollection,
  saveLateWorkStepDays,
  saveNoticePeriod,
  saveParentsMayMessage,
  savePassMark,
  savePrivateVisitsFromAge,
  savePtmTimes,
  saveSchoolDetails,
  saveSectionWord,
  saveStandingAnswerHours,
} from "@/app/actions/setup-settings";
import { useDeleteConfirm } from "@/components/app/ConfirmDelete";
import { emptiesTheLists } from "@/lib/early-collection/collect";
import {
  CLASS_WORDS,
  DEFAULT_SETTINGS,
  EARLY_COLLECTION,
  PARENTS_MAY_MESSAGE,
  SECTION_WORDS,
  parsePtmTimesInput,
  parseSettingInput,
  type ClassWord,
  type EarlyCollection,
  type ParentsMayMessage,
  type PtmTimes,
  type SchoolSettings,
  type SectionWord,
} from "@/lib/settings/registry";
import { termsFor, type Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { PrimaryButton, SecondaryButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { choiceHeading, settingsCopy, type SettingsCopy } from "./copy";
import { AFFILIATION_MAX, BOARD_SUGGESTIONS, checkSchoolDetails, type DetailsInput } from "./details";
import { classRenames } from "./rename";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
// A card is a column, so each Save sits at the foot of its card and the
// buttons of cards side by side line up.
const CARD = "flex min-w-0 flex-col rounded-md border border-border bg-surface p-5 sm:p-6";
const NOTE = "text-[15px] leading-[1.5] text-muted";
const COMMON = ADMIN_COPY.common;

function isClassWord(value: string): value is ClassWord {
  return (CLASS_WORDS as readonly string[]).includes(value);
}

function isSectionWord(value: string): value is SectionWord {
  return (SECTION_WORDS as readonly string[]).includes(value);
}

function isParentsMayMessage(value: string): value is ParentsMayMessage {
  return (PARENTS_MAY_MESSAGE as readonly string[]).includes(value);
}

export default function SettingsManager({
  school,
  details,
  settings,
  terms,
  classes,
  exampleLabel,
  answersGivenAgain,
}: {
  school: string;
  /** The school's name, board, UDISE code and affiliation number as saved; "" for none. */
  details: DetailsInput;
  settings: SchoolSettings;
  terms: Terms;
  /** The school's Classes, in its order. */
  classes: { id: string; name: string }[];
  /** One of the school's own Section labels, if it has a named Section. */
  exampleLabel: string | null;
  /** Whether Rahat gives a teacher's kept answer again yet (a checker is switched on). */
  answersGivenAgain: boolean;
}) {
  const copy = settingsCopy(terms);
  return (
    <div className="mt-10 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
      <SchoolDetailsCard school={school} saved={details} copy={copy} />
      <ClassWordCard school={school} settings={settings} copy={copy} classes={classes} />
      <SectionWordCard
        school={school}
        settings={settings}
        copy={copy}
        exampleLabel={exampleLabel ?? copy.sectionWord.exampleLabel}
      />
      <PassMarkCard school={school} passMark={settings.passMarkPercent} copy={copy} />
      <ParentsMayMessageCard school={school} saved={settings.parentsMayMessage} copy={copy} />
      <EarlyCollectionCard school={school} saved={settings.earlyCollection} copy={copy} />
      <StandingAnswersCard school={school} hours={settings.standingAnswerHours} copy={copy} givenAgain={answersGivenAgain} />
      <LateWorkCard school={school} days={settings.lateWorkStepDays} copy={copy} />
      <PrivateVisitsCard school={school} age={settings.privateVisitsFromAge} copy={copy} />
      <NoticePeriodCard
        school={school}
        staff={settings.staffNoticeDays}
        family={settings.familyNoticeDays}
        leaver={settings.leaverAccessDays}
        familyLeaver={settings.familyLeaverAccessDays}
        copy={copy}
      />
      <PtmTimesCard school={school} saved={settings.ptmTimes} copy={copy} />
    </div>
  );
}

// ─── the school's details ────────────────────────────────────────────────────
// A whole row of the grid, with its fields side by side on a wide screen. The
// board, UDISE code and affiliation number are printed on a leaving child's
// transfer package cover page.

type Field = "name" | "board" | "udise" | "affiliation";

function SchoolDetailsCard({ school, saved, copy }: { school: string; saved: DetailsInput; copy: SettingsCopy }) {
  const words = copy.details;
  const [name, setName] = useState(saved.name);
  const [board, setBoard] = useState(saved.board);
  const [udise, setUdise] = useState(saved.udise);
  const [affiliation, setAffiliation] = useState(saved.affiliation ?? "");
  const [invalid, setInvalid] = useState<Field | null>(null);
  const refs = {
    name: useRef<HTMLInputElement>(null),
    board: useRef<HTMLInputElement>(null),
    udise: useRef<HTMLInputElement>(null),
    affiliation: useRef<HTMLInputElement>(null),
  };
  const action = useSetupAction();
  const headingId = useId();
  const suggestionsId = useId();

  function refuse(field: Field, error: string) {
    setInvalid(field);
    action.setError(error);
    setTimeout(() => refs[field].current?.focus(), 0);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setInvalid(null);
    // The same check the action makes, so a mistake is shown at once, in place.
    const checked = checkSchoolDetails({ name, board, udise, affiliation });
    if (!checked.ok) {
      const errors = words.errors;
      const error =
        checked.field === "name"
          ? checked.reason === "missing"
            ? errors.nameMissing
            : errors.nameTooLong
          : checked.field === "board"
            ? errors.boardTooLong
            : checked.field === "udise"
              ? errors.notUdise
              : errors.affiliationTooLong;
      refuse(checked.field, error);
      return;
    }
    action.run(
      async () => {
        const result = await saveSchoolDetails(school, { name, board, udise, affiliation });
        if (!result.ok && (result.field === "name" || result.field === "board" || result.field === "udise" || result.field === "affiliation")) {
          refuse(result.field, result.error);
        }
        return result;
      },
      {
        doneMessage: words.saved,
        // Show the details as they were saved: spaces folded, the UDISE code's digits only.
        onDone: () => {
          setName(checked.name);
          setBoard(checked.board ?? "");
          setUdise(checked.udise ?? "");
          setAffiliation(checked.affiliation ?? "");
        },
      },
    );
  }

  const fieldError = (field: Field) => (invalid === field ? action.error : null);

  return (
    <section aria-labelledby={headingId} className={`${CARD} md:col-span-2 2xl:col-span-3`}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <form noValidate onSubmit={submit} className="mt-4 flex flex-1 flex-col">
        <div className="grid gap-5 md:grid-cols-2 md:gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)_minmax(0,3fr)]">
          <TextField
            ref={refs.name}
            id="school-name"
            label={words.name}
            hint={words.nameHint}
            value={name}
            onChange={(e) => setName(e.target.value)}
            readOnly={action.pending}
            error={fieldError("name")}
            autoComplete="organization"
            width="w-full"
          />
          <div className="flex min-w-0 flex-col gap-2">
            <TextField
              ref={refs.board}
              id="school-board"
              label={words.board}
              optional={words.optional}
              hint={words.boardHint}
              value={board}
              onChange={(e) => setBoard(e.target.value)}
              readOnly={action.pending}
              error={fieldError("board")}
              autoComplete="off"
              width="w-full"
            />
            <div role="group" aria-labelledby={suggestionsId} className="flex flex-wrap gap-2">
              <span id={suggestionsId} className="sr-only">
                {words.suggestions}
              </span>
              {BOARD_SUGGESTIONS.map((suggestion) => {
                const chosen = board.trim().toLowerCase() === suggestion.toLowerCase();
                return (
                  <button
                    key={suggestion}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => {
                      if (action.pending) return;
                      setBoard(suggestion);
                      if (invalid === "board") setInvalid(null);
                    }}
                    className={`inline-flex min-h-[44px] items-center rounded-md border px-3 text-[15px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                      chosen ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
                    }`}
                  >
                    {suggestion}
                  </button>
                );
              })}
            </div>
          </div>
          <TextField
            ref={refs.udise}
            id="school-udise"
            label={words.udise}
            optional={words.optional}
            hint={words.udiseHint}
            value={udise}
            onChange={(e) => setUdise(e.target.value)}
            readOnly={action.pending}
            error={fieldError("udise")}
            inputMode="numeric"
            autoComplete="off"
            width="w-full sm:max-w-[14rem]"
          />
          <TextField
            ref={refs.affiliation}
            id="school-affiliation"
            label={words.affiliation}
            optional={words.optional}
            hint={words.affiliationHint}
            value={affiliation}
            maxLength={AFFILIATION_MAX}
            onChange={(e) => setAffiliation(e.target.value)}
            readOnly={action.pending}
            error={fieldError("affiliation")}
            autoComplete="off"
            width="w-full sm:max-w-[14rem]"
          />
        </div>

        <p className={`mt-5 ${NOTE}`}>{words.notUsed}</p>

        <div className="mt-auto pt-6">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={invalid ? null : action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}

// ─── the word for Class ──────────────────────────────────────────────────────

function ClassWordCard({
  school,
  settings,
  copy,
  classes,
}: {
  school: string;
  settings: SchoolSettings;
  copy: SettingsCopy;
  classes: { id: string; name: string }[];
}) {
  const saved = settings.termForClass;
  const [word, setWord] = useState<ClassWord>(saved);
  const [renameToo, setRenameToo] = useState(true);
  // This card's own "Saved." line, because it says how many Classes were renamed.
  const [done, setDone] = useState<string | null>(null);
  const checkboxRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const action = useSetupAction();
  const headingId = useId();

  const changed = word !== saved;
  const next = termsFor({ termForClass: word, termForSection: settings.termForSection });
  const renames = classRenames(classes, saved, word);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setDone(null);
    const renameClasses = renameToo && renames.length > 0;
    let renamed = 0;
    action.run(
      async () => {
        const result = await saveClassWord(school, word, { renameClasses });
        if (result.ok) renamed = result.renamed;
        return result;
      },
      {
        onDone: () => {
          // The renaming box goes once the word is saved.
          if (document.activeElement === checkboxRef.current) saveRef.current?.focus();
          setDone(renamed > 0 ? copy.classWord.savedRenamed(renamed, next) : copy.classWord.saved);
        },
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {choiceHeading(CLASS_WORDS)}
      </h2>
      <form noValidate onSubmit={submit} className="mt-4 flex flex-1 flex-col">
        <div className={WIDTH.name}>
          <ChoiceGroup
            name="class-word"
            legend={copy.classWord.legend}
            options={CLASS_WORDS.map((w) => ({ value: w, label: w }))}
            value={word}
            onChange={(v) => {
              if (!isClassWord(v)) return;
              setWord(v);
              setDone(null);
            }}
            readOnly={action.pending}
            layout="column"
          />
        </div>

        <div aria-live="polite">
          {changed ? <p className="mt-4 text-[15px] leading-[1.5] text-text">{copy.classWord.preview(next)}</p> : null}
        </div>

        {changed && renames.length > 0 ? (
          <div className="mt-3">
            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-2.5 text-[15px] leading-[1.45] text-text">
              <input
                ref={checkboxRef}
                type="checkbox"
                checked={renameToo}
                onChange={(e) => {
                  if (!action.pending) setRenameToo(e.target.checked);
                }}
                aria-readonly={action.pending || undefined}
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              />
              <span className="min-w-0">{copy.classWord.renameLabel(renames)}</span>
            </label>
            <div aria-live="polite">
              {renameToo ? null : <p className={NOTE}>{copy.classWord.keepNames(next, renames[0].from)}</p>}
            </div>
          </div>
        ) : null}

        <p className={`mt-4 ${NOTE}`}>{copy.classWord.whereShown}</p>

        <div className="mt-auto pt-6">
          <PrimaryButton ref={saveRef} type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={action.error} done={done} />
          </div>
        </div>
      </form>
    </section>
  );
}

// ─── the word for Section ────────────────────────────────────────────────────

function SectionWordCard({
  school,
  settings,
  copy,
  exampleLabel,
}: {
  school: string;
  settings: SchoolSettings;
  copy: SettingsCopy;
  exampleLabel: string;
}) {
  const [word, setWord] = useState<SectionWord>(settings.termForSection);
  const action = useSetupAction();
  const headingId = useId();

  const changed = word !== settings.termForSection;
  const next = termsFor({ termForClass: settings.termForClass, termForSection: word });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    action.run(() => saveSectionWord(school, word), { doneMessage: COMMON.saved });
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {choiceHeading(SECTION_WORDS)}
      </h2>
      <form noValidate onSubmit={submit} className="mt-4 flex flex-1 flex-col">
        <div className={WIDTH.name}>
          <ChoiceGroup
            name="section-word"
            legend={copy.sectionWord.legend}
            options={SECTION_WORDS.map((w) => ({ value: w, label: w }))}
            value={word}
            onChange={(v) => {
              if (isSectionWord(v)) setWord(v);
            }}
            readOnly={action.pending}
            layout="column"
          />
        </div>

        <div aria-live="polite">
          {changed ? (
            <p className="mt-4 text-[15px] leading-[1.5] text-text">{copy.sectionWord.preview(next, exampleLabel)}</p>
          ) : null}
        </div>

        <p className={`mt-4 ${NOTE}`}>{copy.sectionWord.whereShown}</p>

        <div className="mt-auto pt-6">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}

// ─── the pass mark ───────────────────────────────────────────────────────────

function PassMarkCard({ school, passMark, copy }: { school: string; passMark: number | null; copy: SettingsCopy }) {
  const [value, setValue] = useState(passMark === null ? "" : String(passMark));
  // Which button's work is in flight, for its "Saving…" or "Removing…".
  const [removing, setRemoving] = useState(false);
  const [fieldError, setFieldError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const headingId = useId();
  const words = copy.passMark;
  const { askDelete, deleteDialog } = useDeleteConfirm();

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setRemoving(false);
    setFieldError(false);
    // The same check the action makes, only to know what the save will do.
    const parsed = parseSettingInput("pass_mark_percent", value);
    const clears = parsed.ok && parsed.value === null;
    action.run(
      async () => {
        const result = await savePassMark(school, value);
        if (!result.ok && result.field === "value") {
          setFieldError(true);
          setTimeout(() => inputRef.current?.focus(), 0);
        }
        return result;
      },
      {
        doneMessage: clears && passMark !== null ? words.removed : COMMON.saved,
        // Show the value as it was saved: "33%" becomes 33.
        onDone: () => {
          if (parsed.ok) setValue(parsed.value === null ? "" : String(parsed.value));
        },
      },
    );
  }

  function remove() {
    if (action.pending) return;
    setRemoving(true);
    setFieldError(false);
    action.run(() => removePassMark(school), {
      doneMessage: words.removed,
      // The Remove button goes with the pass mark, so the focus moves to the box.
      onDone: () => {
        setValue("");
        inputRef.current?.focus();
      },
    });
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 text-[15px] font-medium text-text">{words.current(passMark)}</p>
      <form noValidate onSubmit={save} className="mt-4 flex flex-1 flex-col">
        <TextField
          ref={inputRef}
          id="pass-mark"
          label={words.label}
          hint={words.hint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={action.pending}
          error={fieldError ? action.error : null}
          suffix={words.suffix}
          width={WIDTH.number}
        />

        <p className={`mt-4 ${NOTE}`}>{words.note}</p>

        <div className="mt-auto pt-6">
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={action.pending}>
              {action.pending && !removing ? COMMON.saving : COMMON.save}
            </PrimaryButton>
            {passMark === null ? null : (
              <SecondaryButton type="button" busy={action.pending} aria-haspopup="dialog" onClick={() => askDelete({ what: words.removeWhat(passMark), onConfirm: remove })}>
                {action.pending && removing ? words.removing : words.remove}
              </SecondaryButton>
            )}
          </div>
          <div className="mt-2">
            <FormMessage error={fieldError ? null : action.error} done={action.done} />
          </div>
        </div>
      </form>
      {deleteDialog}
    </section>
  );
}

// ─── Messages: whom parents may write to ─────────────────────────────────────

function ParentsMayMessageCard({ school, saved, copy }: { school: string; saved: ParentsMayMessage; copy: SettingsCopy }) {
  const [choice, setChoice] = useState<ParentsMayMessage>(saved);
  const action = useSetupAction();
  const headingId = useId();
  const words = copy.parentsMayMessage;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    action.run(() => saveParentsMayMessage(school, choice), { doneMessage: COMMON.saved });
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <form noValidate onSubmit={submit} className="mt-4 flex flex-1 flex-col">
        <ChoiceGroup
          name="parents-may-message"
          legend={words.legend}
          options={PARENTS_MAY_MESSAGE.map((v) => ({ value: v, label: words.options[v].label, description: words.options[v].description }))}
          value={choice}
          onChange={(v) => {
            if (isParentsMayMessage(v)) setChoice(v);
          }}
          readOnly={action.pending}
          layout="column"
        />

        <p className={`mt-4 ${NOTE}`}>{words.note}</p>

        <div className="mt-auto pt-6">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}

// ─── Early collection: who may collect a child at reception ──────────────────
// "Off" is no row: early collection stays off until the school names who may
// collect (F-100 c), and choosing it again turns it off.

const EARLY_COLLECTION_CHOICES = ["off", ...EARLY_COLLECTION] as const;
type EarlyCollectionChoice = (typeof EARLY_COLLECTION_CHOICES)[number];

function isEarlyCollectionChoice(value: string): value is EarlyCollectionChoice {
  return (EARLY_COLLECTION_CHOICES as readonly string[]).includes(value);
}

function EarlyCollectionCard({ school, saved, copy }: { school: string; saved: SchoolSettings["earlyCollection"]; copy: SettingsCopy }) {
  const [choice, setChoice] = useState<EarlyCollectionChoice>(saved ?? "off");
  // What the school has now, kept in step after each save, so a second change asks again as it should.
  const [current, setCurrent] = useState(saved ?? null);
  const action = useSetupAction();
  const headingId = useId();
  const words = copy.earlyCollection;
  const { askDelete, deleteDialog } = useDeleteConfirm();

  function save(next: EarlyCollectionChoice, believed: EarlyCollection | null) {
    const value = next === "off" ? null : next;
    action.run(
      async () => {
        // Sent with the choice the box was asked about: when the school's is another by now, nothing is saved and the
        // card learns the present one, so the next Save asks as it should.
        const result = await saveEarlyCollection(school, value ?? "", believed ?? "");
        if (!result.ok && "present" in result) setCurrent(result.present);
        return result;
      },
      { doneMessage: COMMON.saved, onDone: () => setCurrent(value) },
    );
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const next = choice === "off" ? null : choice;
    // A change of who keeps the list takes everyone off every child's list (the database decides it; emptiesTheLists
    // says when): nothing is deleted on one press (the owner, 22 December 2026), so the box asks first.
    if (current && emptiesTheLists(current, next)) {
      askDelete({ what: words.emptyWhat(current), note: words.emptyNote, verb: "remove", confirmLabel: words.emptyConfirm, onConfirm: () => save(choice, current) });
      return;
    }
    save(choice, current);
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <form noValidate onSubmit={submit} className="mt-4 flex flex-1 flex-col">
        <ChoiceGroup
          name="early-collection"
          legend={words.legend}
          options={EARLY_COLLECTION_CHOICES.map((v) => ({ value: v, label: words.options[v].label, description: words.options[v].description }))}
          value={choice}
          onChange={(v) => {
            if (isEarlyCollectionChoice(v)) setChoice(v);
          }}
          readOnly={action.pending}
          layout="column"
        />

        <p className={`mt-4 ${NOTE}`}>{words.note}</p>

        <div className="mt-auto pt-6">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={action.error} done={action.done} />
          </div>
        </div>
      </form>
      {deleteDialog}
    </section>
  );
}

// ─── Messages: teachers' answers given again ─────────────────────────────────

function StandingAnswersCard({
  school,
  hours,
  copy,
  givenAgain,
}: {
  school: string;
  hours: number;
  copy: SettingsCopy;
  givenAgain: boolean;
}) {
  // The box shows the school's own number; Rahat's 36 shows as an empty box with the hint.
  const [value, setValue] = useState(hours === DEFAULT_SETTINGS.standingAnswerHours ? "" : String(hours));
  const [shown, setShown] = useState(hours);
  const [fieldError, setFieldError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const headingId = useId();
  const words = copy.standingAnswers;

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setFieldError(false);
    // The same check the action makes, only to know what the save will do.
    const parsed = parseSettingInput("standing_answer_hours", value);
    const resets = parsed.ok && parsed.value === null;
    action.run(
      async () => {
        const result = await saveStandingAnswerHours(school, value);
        if (!result.ok && result.field === "value") {
          setFieldError(true);
          setTimeout(() => inputRef.current?.focus(), 0);
        }
        return result;
      },
      {
        doneMessage: resets ? words.reset : COMMON.saved,
        onDone: () => {
          if (!parsed.ok) return;
          const next = parsed.value === null ? DEFAULT_SETTINGS.standingAnswerHours : (parsed.value as number);
          setShown(next);
          setValue(parsed.value === null ? "" : String(parsed.value));
        },
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 text-[15px] font-medium text-text">{words.current(shown)}</p>
      <form noValidate onSubmit={save} className="mt-4 flex flex-1 flex-col">
        <TextField
          ref={inputRef}
          id="standing-answer-hours"
          label={words.label}
          hint={words.hint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={action.pending}
          error={fieldError ? action.error : null}
          suffix={words.suffix}
          width={WIDTH.number}
        />

        <p className={`mt-4 ${NOTE}`}>{words.note(givenAgain)}</p>

        <div className="mt-auto pt-6">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={fieldError ? null : action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}

// ─── late work moving up the line ────────────────────────────────────────────

function LateWorkCard({ school, days, copy }: { school: string; days: number; copy: SettingsCopy }) {
  // The box shows the school's own number; Rahat's 1 shows as an empty box with the hint.
  const [value, setValue] = useState(days === DEFAULT_SETTINGS.lateWorkStepDays ? "" : String(days));
  const [shown, setShown] = useState(days);
  const [fieldError, setFieldError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const headingId = useId();
  const words = copy.lateWork;

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setFieldError(false);
    // The same check the action makes, only to know what the save will do.
    const parsed = parseSettingInput("late_work_step_days", value);
    const resets = parsed.ok && parsed.value === null;
    action.run(
      async () => {
        const result = await saveLateWorkStepDays(school, value);
        if (!result.ok && result.field === "value") {
          setFieldError(true);
          setTimeout(() => inputRef.current?.focus(), 0);
        }
        return result;
      },
      {
        doneMessage: resets ? words.reset : COMMON.saved,
        onDone: () => {
          if (!parsed.ok) return;
          const next = parsed.value === null ? DEFAULT_SETTINGS.lateWorkStepDays : (parsed.value as number);
          setShown(next);
          setValue(parsed.value === null ? "" : String(parsed.value));
        },
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 text-[15px] font-medium text-text">{words.current(shown)}</p>
      <form noValidate onSubmit={save} className="mt-4 flex flex-1 flex-col">
        <TextField
          ref={inputRef}
          id="late-work-step-days"
          label={words.label}
          hint={words.hint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={action.pending}
          error={fieldError ? action.error : null}
          suffix={words.suffix}
          width={WIDTH.number}
        />

        <p className={`mt-4 ${NOTE}`}>{words.note}</p>

        <div className="mt-auto pt-6">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={fieldError ? null : action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}

// ─── private visits to the medical room ───────────────────────────────────────

function PrivateVisitsCard({ school, age, copy }: { school: string; age: number | null; copy: SettingsCopy }) {
  const [value, setValue] = useState(age === null ? "" : String(age));
  const [shown, setShown] = useState(age);
  const [fieldError, setFieldError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const headingId = useId();
  const words = copy.privateVisits;

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setFieldError(false);
    // The same check the action makes, only to know what the save will do.
    const parsed = parseSettingInput("private_visits_from_age", value);
    const stops = parsed.ok && parsed.value === null;
    action.run(
      async () => {
        const result = await savePrivateVisitsFromAge(school, value);
        if (!result.ok && result.field === "value") {
          setFieldError(true);
          setTimeout(() => inputRef.current?.focus(), 0);
        }
        return result;
      },
      {
        doneMessage: stops ? words.stopped : COMMON.saved,
        onDone: () => {
          if (!parsed.ok) return;
          setShown(parsed.value as number | null);
          setValue(parsed.value === null ? "" : String(parsed.value));
        },
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 text-[15px] font-medium text-text">{words.current(shown)}</p>
      <form noValidate onSubmit={save} className="mt-4 flex flex-1 flex-col">
        <TextField
          ref={inputRef}
          id="private-visits-from-age"
          label={words.label}
          hint={words.hint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={action.pending}
          error={fieldError ? action.error : null}
          suffix={words.suffix}
          width={WIDTH.number}
        />

        <p className={`mt-4 ${NOTE}`}>{words.note}</p>

        <div className="mt-auto pt-6">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={fieldError ? null : action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}

// ─── the notice period ───────────────────────────────────────────────────────

function NoticePeriodCard({
  school,
  staff,
  family,
  leaver,
  familyLeaver,
  copy,
}: {
  school: string;
  staff: number;
  family: number;
  leaver: number;
  familyLeaver: number;
  copy: SettingsCopy;
}) {
  // Each box shows the school's own number; Rahat's own (30, 30, 2 and 90) shows as an empty box with the hint.
  const own = (n: number, rahat: number) => (n === rahat ? "" : String(n));
  const [staffValue, setStaffValue] = useState(own(staff, DEFAULT_SETTINGS.staffNoticeDays));
  const [familyValue, setFamilyValue] = useState(own(family, DEFAULT_SETTINGS.familyNoticeDays));
  const [leaverValue, setLeaverValue] = useState(own(leaver, DEFAULT_SETTINGS.leaverAccessDays));
  const [familyLeaverValue, setFamilyLeaverValue] = useState(own(familyLeaver, DEFAULT_SETTINGS.familyLeaverAccessDays));
  const [shown, setShown] = useState({ staff, family, leaver, familyLeaver });
  const [fieldError, setFieldError] = useState<"staff" | "family" | "leaver" | "familyLeaver" | null>(null);
  const staffRef = useRef<HTMLInputElement>(null);
  const familyRef = useRef<HTMLInputElement>(null);
  const leaverRef = useRef<HTMLInputElement>(null);
  const familyLeaverRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const headingId = useId();
  const words = copy.noticePeriod;

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setFieldError(null);
    // The same checks the action makes, only to know what the save will show.
    const s = parseSettingInput("staff_notice_days", staffValue);
    const f = parseSettingInput("family_notice_days", familyValue);
    const l = parseSettingInput("leaver_access_days", leaverValue);
    const fl = parseSettingInput("family_leaver_access_days", familyLeaverValue);
    action.run(
      async () => {
        const result = await saveNoticePeriod(school, {
          staff: staffValue,
          family: familyValue,
          leaver: leaverValue,
          familyLeaver: familyLeaverValue,
        });
        if (
          !result.ok &&
          (result.field === "staff" || result.field === "family" || result.field === "leaver" || result.field === "familyLeaver")
        ) {
          const at = result.field;
          setFieldError(at);
          setTimeout(() => ({ staff: staffRef, family: familyRef, leaver: leaverRef, familyLeaver: familyLeaverRef })[at].current?.focus(), 0);
        }
        return result;
      },
      {
        doneMessage: COMMON.saved,
        onDone: () => {
          if (!s.ok || !f.ok || !l.ok || !fl.ok) return;
          const nextStaff = s.value === null ? DEFAULT_SETTINGS.staffNoticeDays : (s.value as number);
          const nextFamily = f.value === null ? DEFAULT_SETTINGS.familyNoticeDays : (f.value as number);
          const nextLeaver = l.value === null ? DEFAULT_SETTINGS.leaverAccessDays : (l.value as number);
          const nextFamilyLeaver = fl.value === null ? DEFAULT_SETTINGS.familyLeaverAccessDays : (fl.value as number);
          setShown({ staff: nextStaff, family: nextFamily, leaver: nextLeaver, familyLeaver: nextFamilyLeaver });
          setStaffValue(s.value === null ? "" : String(s.value));
          setFamilyValue(f.value === null ? "" : String(f.value));
          setLeaverValue(l.value === null ? "" : String(l.value));
          setFamilyLeaverValue(fl.value === null ? "" : String(fl.value));
        },
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 text-[15px] font-medium text-text">{words.current(shown.staff, shown.family, shown.leaver, shown.familyLeaver)}</p>
      <form noValidate onSubmit={save} className="mt-4 flex flex-1 flex-col gap-4">
        <TextField
          ref={staffRef}
          id="staff-notice-days"
          label={words.staffLabel}
          hint={words.staffHint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={staffValue}
          onChange={(e) => setStaffValue(e.target.value)}
          readOnly={action.pending}
          error={fieldError === "staff" ? action.error : null}
          suffix={words.suffix}
          width={WIDTH.number}
        />
        <TextField
          ref={familyRef}
          id="family-notice-days"
          label={words.familyLabel}
          hint={words.familyHint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={familyValue}
          onChange={(e) => setFamilyValue(e.target.value)}
          readOnly={action.pending}
          error={fieldError === "family" ? action.error : null}
          suffix={words.suffix}
          width={WIDTH.number}
        />
        <TextField
          ref={leaverRef}
          id="leaver-access-days"
          label={words.leaverLabel}
          hint={words.leaverHint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={leaverValue}
          onChange={(e) => setLeaverValue(e.target.value)}
          readOnly={action.pending}
          error={fieldError === "leaver" ? action.error : null}
          suffix={words.suffix}
          width={WIDTH.number}
        />
        <TextField
          ref={familyLeaverRef}
          id="family-leaver-access-days"
          label={words.familyLeaverLabel}
          hint={words.familyLeaverHint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={familyLeaverValue}
          onChange={(e) => setFamilyLeaverValue(e.target.value)}
          readOnly={action.pending}
          error={fieldError === "familyLeaver" ? action.error : null}
          suffix={words.suffix}
          width={WIDTH.number}
        />

        <p className={NOTE}>{words.note}</p>

        <div className="mt-auto pt-2">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={fieldError ? null : action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}

// ─── parent-teacher meeting times by roll number ─────────────────────────────

function PtmTimesCard({ school, saved, copy }: { school: string; saved: PtmTimes | null; copy: SettingsCopy }) {
  const [from, setFrom] = useState(saved?.from ?? "");
  const [perSlot, setPerSlot] = useState(saved ? String(saved.per_slot) : "");
  const [minutes, setMinutes] = useState(saved ? String(saved.minutes) : "");
  const [shown, setShown] = useState<PtmTimes | null>(saved);
  const [fieldError, setFieldError] = useState<"from" | "perSlot" | "minutes" | null>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const perSlotRef = useRef<HTMLInputElement>(null);
  const minutesRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const headingId = useId();
  const words = copy.ptmTimes;

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setFieldError(null);
    // The same check the action makes, only to know what the save will show.
    const parsed = parsePtmTimesInput({ from, perSlot, minutes });
    action.run(
      async () => {
        const result = await savePtmTimes(school, { from, perSlot, minutes });
        if (!result.ok && (result.field === "from" || result.field === "perSlot" || result.field === "minutes")) {
          const at = result.field;
          setFieldError(at);
          setTimeout(() => ({ from: fromRef, perSlot: perSlotRef, minutes: minutesRef })[at].current?.focus(), 0);
        }
        return result;
      },
      {
        doneMessage: parsed.ok && parsed.value === null ? words.removed : COMMON.saved,
        onDone: () => {
          if (!parsed.ok) return;
          setShown(parsed.value);
          setFrom(parsed.value?.from ?? "");
          setPerSlot(parsed.value ? String(parsed.value.per_slot) : "");
          setMinutes(parsed.value ? String(parsed.value.minutes) : "");
        },
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 text-[15px] font-medium text-text">{words.current(shown)}</p>
      <form noValidate onSubmit={save} className="mt-4 flex flex-1 flex-col gap-4">
        <TextField
          ref={fromRef}
          id="ptm-from"
          label={words.fromLabel}
          hint={words.fromHint}
          type="time"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          readOnly={action.pending}
          error={fieldError === "from" ? action.error : null}
          width={WIDTH.short}
        />
        <TextField
          ref={perSlotRef}
          id="ptm-per-slot"
          label={words.perSlotLabel}
          hint={words.perSlotHint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={perSlot}
          onChange={(e) => setPerSlot(e.target.value)}
          readOnly={action.pending}
          error={fieldError === "perSlot" ? action.error : null}
          suffix={words.perSlotSuffix}
          width={WIDTH.number}
        />
        <TextField
          ref={minutesRef}
          id="ptm-minutes"
          label={words.minutesLabel}
          hint={words.minutesHint}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          readOnly={action.pending}
          error={fieldError === "minutes" ? action.error : null}
          suffix={words.minutesSuffix}
          width={WIDTH.number}
        />

        <p className={NOTE}>{words.note}</p>

        <div className="mt-auto pt-2">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={fieldError ? null : action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}
