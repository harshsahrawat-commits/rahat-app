"use client";

/**
 * The Classes and Sections screen (docs/school-architecture.md, part 5).
 *
 * A school with no Classes starts from the usual list, Nursery to Class XII,
 * written its way, or adds its own Classes one by one. A school with Classes
 * sees them in its order, each with its Sections in the session shown, and
 * can put them in order, add a Class, and give several Classes their
 * Sections in one go. Each Class's own page (classes/[classId]) changes it
 * and its Sections one at a time. Every change goes through
 * app/actions/setup-classes.ts, which the database checks again.
 *
 * PUTTING THE CLASSES IN ORDER (issue #129) is a draft, saved with one press,
 * as the owner's rule asks of the school's structure. "Change the order"
 * lets the admin drag a Class by its handle (useDragToOrder.ts), move it with
 * the arrows, or put the whole list in the usual order at once; the list
 * itself shows the new order, with where each moved Class was, before
 * "Save this order" writes it. "Put them in the usual order" is offered
 * beside the list whenever the saved order is not the usual one.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): the focus never falls to
 * the top of the page. When a panel is replaced (the first Classes are added,
 * or the last Class without Sections gets them) the focus moves to the list's
 * heading, and the status line under it says what happened. Moving a Class
 * keeps the focus on the arrow that moved it, and says where it is now. The
 * drag handle is for a mouse or a finger only; the arrows do the same job and
 * are what a keyboard or a screen reader uses.
 */

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { addSectionsToClasses, addUsualClasses, saveClassOrder } from "@/app/actions/setup-classes";
import { PROSE } from "@/lib/page-frame";
import { sectionLabel } from "@/lib/school/labels";
import { sameName } from "@/lib/school/validate";
import { NUMBER_STYLES, usualClasses, type NumberStyle, type Numerals } from "@/lib/school/usual-classes";
import { CLASS_WORDS, type ClassWord, type SectionWord } from "@/lib/settings/registry";
import { termsFor, type Terms } from "@/lib/terms";
import { PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import ClassForm, { type ClassView } from "./ClassForm";
import { classesCopy, type ClassesCopy } from "./copy";
import { movedCount, orderAfterDrop, orderAfterMove, parseSectionNames, sameOrder, usualOrder } from "./helpers";
import { useDragToOrder } from "./useDragToOrder";

export type SectionChip = { id: string; name: string | null };

/** Nursery to Class XII: while a school has fewer, the shortcut is still offered. */
const USUAL_CLASS_COUNT = usualClasses("Class", "roman").length;

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const CARD = "rounded-md border border-border bg-surface p-5 sm:p-6";
const LINK =
  "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-text rounded focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
/** The Class column and the Sections column, from xl up. */
const COLUMNS = "@min-[44rem]:grid @min-[44rem]:grid-cols-[minmax(12rem,20rem)_minmax(0,1fr)] @min-[44rem]:gap-8";

export default function ClassesManager({
  school,
  terms,
  classWord,
  sectionWord,
  numerals,
  classes,
  session,
  sectionsByClass,
}: {
  school: string;
  terms: Terms;
  classWord: ClassWord;
  sectionWord: SectionWord;
  /** How the school writes Class numbers, for the year choices. */
  numerals: Numerals;
  /** The school's Classes, in its order. */
  classes: ClassView[];
  /** The session shown, or null when the school has none. */
  session: { id: string; name: string } | null;
  /** The shown session's Sections of each Class, in order. */
  sectionsByClass: Record<string, SectionChip[]>;
}) {
  const copy = classesCopy(terms);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const moveRefs = useRef(new Map<string, HTMLButtonElement>());
  const [focusList, setFocusList] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  // The order being arranged, as Class ids, or null when the list is not
  // being put in order. Nothing is saved until "Save this order".
  const [draft, setDraft] = useState<string[] | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // The usual list stays within reach until the school has as many Classes as
  // it would add: a school that started with one of its own can still use it.
  const [usualOpen, setUsualOpen] = useState(false);
  const usualButton = useRef<HTMLButtonElement>(null);
  // The arrow to focus once the list shows the Class in its new place.
  const [pendingFocus, setPendingFocus] = useState<{ id: string; index: number; key: string } | null>(null);
  // "Change the order" comes back when the ordering ends; focus it once it is on the page.
  const [focusToggle, setFocusToggle] = useState(false);
  const saver = useSetupAction();

  const savedIds = useMemo(() => classes.map((c) => c.id), [classes]);
  const byId = new Map(classes.map((c) => [c.id, c]));
  // The draft keeps up with the saved list: a Class removed in another tab
  // drops out, and one added there joins at the end.
  const shownIds = useMemo(
    () =>
      draft
        ? [...draft.filter((id) => savedIds.includes(id)), ...savedIds.filter((id) => !draft.includes(id))]
        : savedIds,
    [draft, savedIds],
  );
  const shown = shownIds.map((id) => byId.get(id)!);
  const ordering = draft !== null;
  const savedPlace = new Map(savedIds.map((id, i) => [id, i + 1]));
  const usualIds = usualOrder(shown).map((c) => c.id);
  const isUsual = sameOrder(shownIds, usualIds);

  const dragger = useDragToOrder({
    ids: shownIds,
    disabled: saver.pending,
    onDrop: (from, to) => {
      const next = orderAfterDrop(shownIds, from, to);
      // An error from an earlier save would hide (and silence) the status line.
      saver.setError(null);
      setDraft(next);
      setStatus(copy.list.order.dropped(byId.get(shownIds[from]!)!.name, to + 1, next.length));
    },
  });

  // A status line belongs to the session it was written in ("Added 3 Sections
  // to each of 15 Classes"), so it goes when the session shown changes.
  const sessionId = session?.id ?? null;
  const lastSession = useRef(sessionId);
  useEffect(() => {
    if (lastSession.current !== sessionId) {
      lastSession.current = sessionId;
      setStatus(null);
    }
  }, [sessionId]);

  useEffect(() => {
    if (focusList && classes.length > 0) {
      listHeading.current?.focus();
      setFocusList(false);
    }
  }, [focusList, classes.length]);

  useEffect(() => {
    if (focusToggle && toggleRef.current) {
      toggleRef.current.focus();
      setFocusToggle(false);
    }
  }, [focusToggle, draft]);

  useEffect(() => {
    if (pendingFocus && shownIds[pendingFocus.index] === pendingFocus.id) {
      moveRefs.current.get(pendingFocus.key)?.focus();
      setPendingFocus(null);
    }
  }, [pendingFocus, shownIds]);

  const sessionHref = `/${school}/admin/session`;

  if (classes.length === 0) {
    return (
      <FirstClasses
        school={school}
        terms={terms}
        classWord={classWord}
        sectionWord={sectionWord}
        numerals={numerals}
        onUsualAdded={(message) => {
          setStatus(message);
          setFocusList(true);
        }}
        onOneAdded={(message) => {
          // The form moves below the new list and stays open, so Classes can be added in a run.
          setStatus(message);
          setAddOpen(true);
        }}
      />
    );
  }

  const withoutSections = session ? classes.filter((c) => (sectionsByClass[c.id] ?? []).length === 0) : [];

  function startOrdering(usual: boolean) {
    saver.setError(null);
    setDraft(usual ? usualIds : savedIds);
    setStatus(usual ? copy.list.order.usualDone(usualOthers(shown).map((c) => c.name)) : null);
    // The button pressed goes away with the mode; the heading keeps the focus in place.
    setFocusList(true);
  }

  function putInUsualOrder() {
    if (saver.pending) return;
    if (!ordering) return startOrdering(true);
    saver.setError(null);
    setDraft(usualIds);
    setStatus(copy.list.order.usualDone(usualOthers(shown).map((c) => c.name)));
    // The button goes once the list is in the usual order: keep the focus on the heading.
    setFocusList(true);
  }

  function move(c: ClassView, index: number, direction: "up" | "down") {
    if (saver.pending) return;
    const result = orderAfterMove(shownIds, c.id, direction);
    if (result.kind !== "moved") return;
    const to = result.position - 1;
    saver.setError(null);
    setDraft(result.order);
    // At an end, the arrow that moved it can go no further: focus the other one.
    const key = to === 0 ? `${c.id}:down` : to === shownIds.length - 1 ? `${c.id}:up` : `${c.id}:${direction}`;
    setPendingFocus({ id: c.id, index: to, key });
    setStatus(copy.list.order.moved(c.name, direction, result.position, shownIds.length));
  }

  function cancelOrdering() {
    if (saver.pending) return;
    setDraft(null);
    setStatus(null);
    saver.setError(null);
    setPendingFocus(null);
    setFocusToggle(true);
  }

  function saveOrdering() {
    if (saver.pending || !draft) return;
    // Nothing moved: there is nothing to save, and "Saved" would not be true.
    if (movedCount(savedIds, shownIds) === 0) return cancelOrdering();
    const order = shownIds;
    saver.run(() => saveClassOrder(school, order), {
      onDone: () => {
        setDraft(null);
        setPendingFocus(null);
        setStatus(copy.list.order.saved);
        setFocusToggle(true);
      },
    });
  }

  const moved = ordering ? movedCount(savedIds, shownIds) : 0;
  const dragging = dragger.drag !== null;

  return (
    <div className="mt-10">
      {session ? (
        withoutSections.length > 0 ? (
          <BulkSections
            // Sections belong to one session: start the panel fresh when the
            // session shown changes, rather than keeping names typed for the
            // session before it.
            key={session.id}
            school={school}
            copy={copy}
            session={session}
            classes={withoutSections}
            onCoveredAll={(message) => {
              // The panel goes: say what happened under the list's heading, and go there.
              setStatus(message);
              setFocusList(true);
            }}
          />
        ) : null
      ) : (
        <p className={`text-[15px] leading-[1.55] text-muted ${PROSE}`}>
          {copy.noSession.before}
          <Link href={sessionHref} className={LINK}>
            {copy.noSession.link}
          </Link>
        </p>
      )}

      <section aria-labelledby="classes-list" className={session && withoutSections.length === 0 ? "" : "mt-12"}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <h2 id="classes-list" ref={listHeading} tabIndex={-1} className={H2}>
            {copy.list.heading}
          </h2>
          {classes.length > 1 && !ordering ? (
            <SecondaryButton ref={toggleRef} type="button" onClick={() => startOrdering(false)}>
              {copy.list.order.toggle}
            </SecondaryButton>
          ) : null}
          {classes.length > 1 && !isUsual ? (
            <SecondaryButton type="button" busy={saver.pending} onClick={putInUsualOrder}>
              {copy.list.order.usual}
            </SecondaryButton>
          ) : null}
        </div>
        {ordering ? (
          <p className={`mt-2 text-[15px] text-muted ${PROSE}`}>{copy.list.order.hint}</p>
        ) : null}
        <div className="mt-2 min-h-[1.25rem]">
          <FormMessage error={saver.error} done={status} />
        </div>

        <div className="mt-3 rounded-md border border-border bg-surface">
          {session ? (
            <div aria-hidden="true" className="hidden @min-[44rem]:flex items-center gap-4 border-b border-border px-6 py-2.5">
              {ordering ? <span className="w-11 shrink-0" /> : null}
              <div className={`min-w-0 flex-1 ${COLUMNS} text-[15px] font-medium text-muted`}>
                <span>{copy.list.columnClass}</span>
                <span>{copy.list.columnSections(session.name)}</span>
              </div>
              {ordering ? <span className="w-[96px] shrink-0" /> : null}
            </div>
          ) : null}
          <ul className={`divide-y divide-border ${dragging ? "select-none" : ""}`}>
            {shown.map((c, i) => {
              const chips = sectionsByClass[c.id] ?? [];
              const href = `/${school}/admin/classes/${c.id}${session ? `?session=${encodeURIComponent(session.id)}` : ""}`;
              const was = savedPlace.get(c.id);
              const lifted = dragger.drag?.from === i;
              return (
                <li
                  key={c.id}
                  ref={dragger.rowRef(c.id)}
                  style={dragger.rowStyle(i)}
                  className={`px-5 py-4 sm:px-6 ${
                    lifted
                      ? "relative z-10 rounded-md bg-surface shadow-lg ring-1 ring-border"
                      : dragging
                        ? "motion-safe:transition-transform motion-safe:duration-150"
                        : ""
                  }`}
                >
                  <div className="flex items-start gap-4">
                    {ordering ? (
                      <DragHandle title={copy.list.order.handle(c.name)} busy={saver.pending} {...dragger.handleProps(i)} />
                    ) : null}
                    <div className={`min-w-0 flex-1 ${COLUMNS}`}>
                      <div className="min-w-0">
                        <h3 className="text-[18px] font-semibold leading-[1.3]">
                          {/* Padding without height: a 44px target in a row that stays compact. */}
                          <Link href={href} className={`${LINK} -my-[11px] inline-block py-[11px]`}>
                            {c.name}
                          </Link>
                        </h3>
                        <p className="mt-0.5 text-[15px] text-muted">
                          {copy.list.shortName(c.shortName)}
                          {ordering && was !== undefined && was !== i + 1 ? (
                            <span className="ml-2 rounded bg-bg px-1.5 py-0.5 text-[15px] text-text">
                              {copy.list.order.was(was)}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      {session ? (
                        // While ordering on a phone the Sections are left out: the
                        // handle and arrows leave them too little room, and the
                        // order does not need them.
                        <div className={`mt-3 min-w-0 @min-[44rem]:mt-0 @min-[44rem]:pt-0.5 ${ordering ? "hidden sm:block" : ""}`}>
                          {chips.length === 0 ? (
                            <p className="text-[15px] text-muted">{copy.list.noSections(session.name)}</p>
                          ) : (
                            <ul aria-label={copy.list.chipsLabel(c.name, session.name)} className="flex flex-wrap gap-2">
                              {chips.map((s) => (
                                <li
                                  key={s.id}
                                  className="rounded border border-border bg-bg px-2.5 py-1 text-[15px] leading-[1.35] text-text"
                                >
                                  {s.name === null ? copy.list.unnamedChip : sectionLabel(c, s.name)}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : null}
                    </div>
                    {ordering ? (
                      <div className="flex shrink-0 gap-2">
                        <MoveButton
                          glyph="↑"
                          label={copy.list.order.up(c.name)}
                          atEnd={i === 0}
                          refKey={`${c.id}:up`}
                          refs={moveRefs.current}
                          onPress={() => move(c, i, "up")}
                        />
                        <MoveButton
                          glyph="↓"
                          label={copy.list.order.down(c.name)}
                          atEnd={i === shown.length - 1}
                          refKey={`${c.id}:down`}
                          refs={moveRefs.current}
                          onPress={() => move(c, i, "down")}
                        />
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        {ordering ? (
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-[15px] text-muted">{copy.list.order.pending(moved)}</p>
            <div className="flex flex-wrap items-center gap-3">
              <PrimaryButton type="button" busy={saver.pending} onClick={saveOrdering}>
                {saver.pending ? copy.list.order.saving : copy.list.order.save}
              </PrimaryButton>
              <SecondaryButton type="button" busy={saver.pending} onClick={cancelOrdering}>
                {copy.list.order.cancel}
              </SecondaryButton>
            </div>
          </div>
        ) : null}
      </section>

      {/* Adding a Class waits until the order is saved or cancelled: the draft
          would put a new Class at the end, wherever the admin placed it. */}
      <div className={ordering ? "hidden" : "mt-12"}>
        <SecondaryButton
          ref={addButton}
          type="button"
          aria-expanded={addOpen}
          aria-controls={addOpen ? "add-class" : undefined}
          onClick={() => setAddOpen((open) => !open)}
        >
          {copy.add.open}
        </SecondaryButton>
        {addOpen ? (
          <div id="add-class" className={`mt-4 max-w-[48rem] ${CARD}`}>
            <ClassForm
              idPrefix="add-class"
              school={school}
              terms={terms}
              classWord={classWord}
              numerals={numerals}
              mode={{ kind: "add", classes }}
              autoFocus
              onCancel={() => {
                setAddOpen(false);
                addButton.current?.focus();
              }}
            />
          </div>
        ) : null}
      </div>

      {classes.length < USUAL_CLASS_COUNT && !ordering ? (
        <div className="mt-6">
          <SecondaryButton
            ref={usualButton}
            type="button"
            aria-expanded={usualOpen}
            aria-controls={usualOpen ? "usual-again" : undefined}
            onClick={() => setUsualOpen((open) => !open)}
          >
            {copy.usual.again(terms)}
          </SecondaryButton>
          {usualOpen ? (
            <div id="usual-again" className="mt-4 max-w-[48rem]">
              <UsualClassesCard
                school={school}
                terms={terms}
                classWord={classWord}
                sectionWord={sectionWord}
                existing={classes}
                onAdded={(message) => {
                  setUsualOpen(false);
                  setStatus(message);
                  setFocusList(true);
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The Classes that are none of the usual years: the usual order puts them last. */
function usualOthers<T extends { level: number | null }>(classes: readonly T[]): T[] {
  return classes.filter((c) => c.level === null);
}

// ─── the handle that drags a Class ───────────────────────────────────────────
// For a mouse, a pen or a finger. Hidden from the keyboard and from screen
// readers, which move a Class with the arrows beside it instead.

function DragHandle({
  title,
  busy,
  ...handlers
}: {
  title: string;
  busy: boolean;
} & ReturnType<ReturnType<typeof useDragToOrder>["handleProps"]>) {
  return (
    <div
      aria-hidden="true"
      title={title}
      className={`-ml-2 flex h-11 w-11 shrink-0 touch-none items-center justify-center rounded-md text-muted hover:bg-bg hover:text-text ${
        busy ? "cursor-not-allowed opacity-40" : "cursor-grab active:cursor-grabbing"
      }`}
      {...handlers}
    >
      <svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor">
        <circle cx="4" cy="4" r="1.6" />
        <circle cx="10" cy="4" r="1.6" />
        <circle cx="4" cy="10" r="1.6" />
        <circle cx="10" cy="10" r="1.6" />
        <circle cx="4" cy="16" r="1.6" />
        <circle cx="10" cy="16" r="1.6" />
      </svg>
    </div>
  );
}

// ─── the arrows that move a Class ────────────────────────────────────────────

function MoveButton({
  glyph,
  label,
  atEnd,
  refKey,
  refs,
  onPress,
}: {
  glyph: string;
  label: string;
  /** The first Class's up arrow, the last one's down arrow: shown, but going nowhere. */
  atEnd: boolean;
  refKey: string;
  refs: Map<string, HTMLButtonElement>;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      ref={(el) => {
        if (el) refs.set(refKey, el);
        else refs.delete(refKey);
      }}
      aria-label={label}
      aria-disabled={atEnd || undefined}
      onClick={() => {
        if (!atEnd) onPress();
      }}
      className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-edge bg-bg text-[18px] text-text transition-colors hover:border-muted cursor-pointer aria-disabled:cursor-not-allowed aria-disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
    >
      <span aria-hidden="true">{glyph}</span>
    </button>
  );
}

// ─── a school with no Classes yet ────────────────────────────────────────────

// ─── the usual list, Nursery to Class XII ────────────────────────────────────
// Offered to a school with no Classes, and again (folded away) to one that
// has some of its own: the shortcut adds only what the school does not have.

function UsualClassesCard({
  school,
  terms,
  classWord,
  sectionWord,
  existing = [],
  onAdded,
}: {
  school: string;
  terms: Terms;
  classWord: ClassWord;
  sectionWord: SectionWord;
  /** What the school already has: those are left alone, so they are not counted. */
  existing?: readonly { name: string; shortName: string }[];
  onAdded: (message: string) => void;
}) {
  const copy = classesCopy(terms);
  const [word, setWord] = useState<ClassWord>(classWord);
  const [style, setStyle] = useState<NumberStyle>("roman_names_number_labels");
  const all = usualClasses(word, style);
  const [fromIndex, setFromIndex] = useState(0);
  const [toIndex, setToIndex] = useState(all.length - 1);
  const action = useSetupAction();
  const previewId = useId();

  // The words as they will be once the chosen word is the school's.
  const w = termsFor({ termForClass: word, termForSection: sectionWord });
  const chosen = all.slice(fromIndex, toIndex + 1);
  // "Nursery, LKG and UKG, then Class I to Class XII", as the chosen way writes them.
  const intro = copy.usual.intro(all.find((c) => c.standardLevel === 1)!.name, all[all.length - 1]!.name);
  const sample = chosen.find((c) => c.standardLevel === 8) ?? chosen[chosen.length - 1]!;
  // The school's own {Classes} are left alone, so the button counts only the rest.
  const held = (value: string) => existing.some((e) => sameName(e.name, value) || sameName(e.shortName, value));
  const toAdd = chosen.filter((c) => !held(c.name) && !held(c.shortName)).length;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    action.run(() => addUsualClasses(school, { word, style, fromIndex, toIndex }), {
      onDone: ({ added, skipped }) =>
        onAdded(skipped.length > 0 ? copy.usual.addedSome(added, skipped.length, w) : copy.usual.added(added, w)),
    });
  }

  return (
<section aria-labelledby="usual-classes" className={`${CARD} sm:p-7`}>
      <h2 id="usual-classes" className={H2}>
        {copy.usual.heading}
      </h2>
      <p className={`mt-2 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{intro}</p>
      <form noValidate onSubmit={submit} className="mt-6 flex flex-col gap-6">
        <ChoiceGroup
          name="usual-word"
          legend={copy.usual.wordLegend}
          hint={copy.usual.wordHint}
          options={CLASS_WORDS.map((v) => ({ value: v, label: v }))}
          value={word}
          onChange={(v) => setWord(v as ClassWord)}
          readOnly={action.pending}
          layout="compact"
        />
        <ChoiceGroup
          name="usual-style"
          legend={copy.usual.styleLegend}
          options={NUMBER_STYLES.map((s) => ({ value: s, label: copy.usual.style(s, w) }))}
          value={style}
          onChange={(v) => setStyle(v as NumberStyle)}
          readOnly={action.pending}
          layout="column"
        />
        <div className="flex flex-wrap items-end gap-3">
          <SelectField
            id="usual-from"
            label={copy.usual.from}
            value={String(fromIndex)}
            onChange={(e) => {
              if (action.pending) return;
              const next = Number(e.target.value);
              setFromIndex(next);
              if (toIndex < next) setToIndex(next);
            }}
            aria-readonly={action.pending || undefined}
            width={`${WIDTH.short} sm:w-[10rem]`}
            frameClassName="w-full sm:w-auto"
          >
            {all.map((c, i) => (
              <option key={c.name} value={i}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="usual-to"
            label={copy.usual.to}
            value={String(toIndex)}
            onChange={(e) => {
              if (!action.pending) setToIndex(Number(e.target.value));
            }}
            aria-readonly={action.pending || undefined}
            width={`${WIDTH.short} sm:w-[10rem]`}
            frameClassName="w-full sm:w-auto"
          >
            {all.map((c, i) =>
              i < fromIndex ? null : (
                <option key={c.name} value={i}>
                  {c.name}
                </option>
              ),
            )}
          </SelectField>
        </div>
        <div>
          <p id={previewId} className="text-[15px] font-medium text-text">
            {copy.usual.previewLabel(w)}
          </p>
          <ul aria-labelledby={previewId} className="mt-2 flex flex-wrap gap-2">
            {chosen.map((c) => (
              <li key={c.name} className="rounded border border-border bg-bg px-2.5 py-1 text-[15px] text-text">
                {c.name}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[15px] text-muted">{copy.usual.example(w, sectionLabel(sample, "B"))}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {toAdd === 0 ? (
            <p className="text-[15px] text-muted">{copy.errors.alreadyHasClasses}</p>
          ) : (
            <PrimaryButton type="submit" busy={action.pending}>
              {action.pending ? copy.usual.adding : copy.usual.submit(toAdd, w)}
            </PrimaryButton>
          )}
        </div>
        <FormMessage error={action.error} done={action.done} />
      </form>
    </section>
  );
}


function FirstClasses({
  school,
  terms,
  classWord,
  sectionWord,
  numerals,
  onUsualAdded,
  onOneAdded,
}: {
  school: string;
  terms: Terms;
  classWord: ClassWord;
  sectionWord: SectionWord;
  numerals: Numerals;
  onUsualAdded: (message: string) => void;
  onOneAdded: (message: string) => void;
}) {
  const copy = classesCopy(terms);

  return (
    <div className="mt-10 @min-[44rem]:grid @min-[44rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @min-[44rem]:gap-12 @min-[64rem]:gap-16">
      <UsualClassesCard
        school={school}
        terms={terms}
        classWord={classWord}
        sectionWord={sectionWord}
        onAdded={onUsualAdded}
      />

      <section aria-labelledby="own-class" className={`mt-8 @min-[44rem]:mt-0 @min-[44rem]:self-start ${CARD} sm:p-7`}>
        <h2 id="own-class" className={H2}>
          {copy.add.besideUsual}
        </h2>
        <p className="mt-2 text-[15px] leading-[1.55] text-muted">{copy.add.besideUsualNote}</p>
        <ClassForm
          idPrefix="own-class"
          school={school}
          terms={terms}
          classWord={classWord}
          numerals={numerals}
          mode={{ kind: "add", classes: [] }}
          onDone={({ name }) => onOneAdded(copy.add.added(name))}
        />
      </section>
    </div>
  );
}

// ─── Sections for several Classes at once ────────────────────────────────────

function BulkSections({
  school,
  copy,
  session,
  classes,
  onCoveredAll,
}: {
  school: string;
  copy: ClassesCopy;
  session: { id: string; name: string };
  /** The Classes with no Sections in the session. */
  classes: ClassView[];
  /** Every Class listed got Sections, so this panel is about to go. */
  onCoveredAll: (message: string) => void;
}) {
  const [open, setOpen] = useState(true);
  // Unticked rather than ticked, so a Class added later starts ticked.
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [names, setNames] = useState("");
  const [namesInvalid, setNamesInvalid] = useState(false);
  const namesRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const panelId = useId();
  const legendId = useId();

  const ticked = classes.filter((c) => !unticked.has(c.id));
  const parsed = parseSectionNames(names);
  const label =
    parsed.ok && ticked.length > 0 ? copy.bulk.submit(parsed.names.length, ticked.length) : copy.bulk.submitPlain;

  function toggle(id: string) {
    if (action.pending) return;
    setUnticked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setNamesInvalid(false);
    if (ticked.length === 0) {
      action.setError(copy.errors.noneTicked);
      return;
    }
    if (!parsed.ok) {
      setNamesInvalid(true);
      action.setError(copy.refusal.names(parsed));
      namesRef.current?.focus();
      return;
    }
    const each = Math.max(parsed.names.length, 1);
    const count = each * ticked.length;
    const coveredAll = ticked.length === classes.length;
    action.run(
      async () => {
        const result = await addSectionsToClasses(
          school,
          session.id,
          ticked.map((c) => c.id),
          parsed.names,
        );
        if (!result.ok && result.field === "name") {
          setNamesInvalid(true);
          setTimeout(() => namesRef.current?.focus(), 0);
        }
        return result;
      },
      {
        // While the panel stays (some Classes were left unticked), it says so itself.
        doneMessage: coveredAll ? undefined : copy.bulk.added(count),
        onDone: () => {
          setNames("");
          // The Classes left are the ones to do again with other names: start them ticked.
          setUnticked(new Set());
          if (coveredAll) onCoveredAll(copy.bulk.added(count));
          else namesRef.current?.focus();
        },
      },
    );
  }

  return (
    <section aria-labelledby={`${panelId}-heading`} className={CARD}>
      <h2 id={`${panelId}-heading`} className={H2}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between gap-4 rounded text-left min-h-[44px] cursor-pointer focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          <span>{copy.bulk.heading}</span>
          <span aria-hidden="true" className="text-[22px] font-normal text-muted">
            {open ? "−" : "+"}
          </span>
        </button>
      </h2>
      <div id={panelId} hidden={!open}>
        <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-6">
          {/* Named by aria-labelledby rather than a <legend>, which must be the
              fieldset's first child and so could not sit in a row with its two buttons. */}
          <fieldset aria-labelledby={legendId} className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p id={legendId} className="text-[15px] font-medium text-text">
                {copy.bulk.classesLegend(session.name)}
              </p>
              <TextButton type="button" onClick={() => !action.pending && setUnticked(new Set())}>
                {copy.bulk.selectAll}
              </TextButton>
              <TextButton
                type="button"
                onClick={() => !action.pending && setUnticked(new Set(classes.map((c) => c.id)))}
              >
                {copy.bulk.selectNone}
              </TextButton>
            </div>
            <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-6">
              {classes.map((c) => (
                <label key={c.id} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px] text-text">
                  <input
                    type="checkbox"
                    checked={!unticked.has(c.id)}
                    onChange={() => toggle(c.id)}
                    className="h-5 w-5 shrink-0 accent-primary"
                  />
                  <span className="min-w-0">{c.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <TextField
            ref={namesRef}
            id={`${panelId}-names`}
            label={copy.bulk.names}
            hint={copy.bulk.namesHint}
            value={names}
            onChange={(e) => {
              setNames(e.target.value);
              setNamesInvalid(false);
            }}
            readOnly={action.pending}
            autoComplete="off"
            placeholder={copy.bulk.namesPlaceholder}
            error={namesInvalid ? action.error : null}
          />
          <div className="flex flex-col gap-2">
            <div>
              {/* The label counts what will be added and can be long: let it wrap on a phone. */}
              <PrimaryButton type="submit" busy={action.pending} className="whitespace-normal! py-2.5 text-left">
                {action.pending ? copy.bulk.adding : label}
              </PrimaryButton>
            </div>
            <p className="text-[15px] text-muted">{copy.bulk.note}</p>
          </div>
          <FormMessage error={namesInvalid ? null : action.error} done={action.done} />
        </form>
      </div>
    </section>
  );
}
