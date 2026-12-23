"use client";

/**
 * The write box for one remark: a plain text box in the teacher's own words
 * (the owner, 30 October 2026: no drafting by Rahat), which a spoken remark
 * drops into (below). Up to 2,000 characters,
 * with CBSE's hint under the label: "Strengths, what to work on, and how home
 * can help." Save writes a new remark, or changes the one the teacher opened
 * with Change (several may wait in one subject, audit F-267); Delete asks
 * once. Both lead back to the list she came from by a full page load, not a
 * router.push: in Next.js 15.5 a move made right after a save can stall on
 * the old page, "Saving…" (#252, #429).
 *
 * Words she has not saved stay with the box when she moves to another remark
 * of the child (./draft.ts) and are back in it when she returns. So when
 * words still wait in another box of the same child, Save and Delete take her
 * there instead, by a move inside the page that keeps them, nudged against
 * the same stall (useRedrawNudge); a full page load would let them go. Words
 * waiting for a box she can no longer write in (a remark shared since) leave
 * it as the box opens, so Save never leads there (review of #1614), and are
 * shown above the box with a line saying why and telling her to copy them,
 * until she presses Done or leaves the child's page (#1647).
 * Save and Delete ask Rahat which of her remarks are still open before
 * leading on (openRemarksAbout), so a share from another computer in the
 * meantime is caught; when that takes words out of their box she stays on the
 * child's page to see them, in a fresh box after a new remark. Back to the
 * list is a move inside the page too while her words still wait about any
 * child, so saving a remark about Diya never lets go of her words about
 * Aarav (#1637).
 *
 * A new remark's save key waits with its words (draft.ts, keptKey), so a Save
 * whose answer was lost, sent again from the words the box brought back,
 * finds the remark already written instead of writing it twice (#1638); the
 * box keeps its key while it is open, emptied or not, so words cut and pasted
 * back are those words still. Words that differ from the remark written by
 * then stay in this box with a key of their own, and a line says she can save
 * them as a new remark or copy them into that one with Change: nothing is
 * carried into its box, where they could replace it or the improvements she
 * made with Change since (keepAsNew, part 56's review of #1763). Once she
 * copies them into that remark with Change and saves it, they go from this
 * box (letGoCopied).
 *
 * A remark never says where a child stands in the class (#96): Save names the
 * words to reword before anything is sent, and the server checks again.
 *
 * While saving, the box and the button stay as they are and ignore presses
 * (busy) instead of being disabled, so the keyboard keeps its place (#121).
 *
 * Where the server can hear (voice V5), "Speak" above the box adds what the
 * teacher says at the end of her words (components/speech/SpeakIntoBox.tsx),
 * with the child's name sent so it is spelled as the register spells it. Save
 * waits for words still being written down.
 */

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteRemark, openRemarksAbout, saveRemark } from "@/app/actions/remarks";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { TextAreaField } from "@/app/[school]/admin/ui/fields";
import SpeakIntoBox, { useSpeakIntoBox } from "@/components/speech/SpeakIntoBox";
import { findRankPhrase } from "@/lib/remarks/place-in-class";
import { REMARK_MAX, REMARKS_COPY } from "./copy";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";
import {
  afterSave,
  boxHref,
  clearLetGo,
  forgetClosed,
  keepAsNew,
  keepDraft,
  keptKey,
  letGoCopied,
  letGoWords,
  readDraft,
  remarkDrafts,
  remarkLetGo,
  setAsideForDelete,
  stillOpenAfter,
  wordsWaiting,
  type DraftBox,
  type StillOpen,
} from "./draft";

const COPY = REMARKS_COPY.writer;

type Props = {
  slug: string;
  /** The teacher writing, so her unsaved words are never another's. */
  staffId: string;
  studentId: string;
  /** The subject the teacher teaches the child; null for a remark about the child as a whole. */
  subjectId: string | null;
  label: string;
  remark: { id: string; body: string } | null;
  /** The list the teacher came from. */
  back: string;
  /** The school, where the server can hear (voice); null hides Speak. */
  voice: { schoolId: string } | null;
  /** The child's name, for the speech service to spell. */
  names: readonly string[];
  /** The child and the classmates the teacher may see: a heard name that fits only one of them is written as the school writes it. */
  known?: readonly string[];
  /** What the teacher may still write in about the child, and when the page read it: unsaved words for anything else leave their box, to be shown to her. */
  open: StillOpen;
  /** Whether a heard name that fits no child is asked about (HEARD_NAMES). */
  asksNames?: boolean;
};

export default function RemarkWriter({ slug, staffId, studentId, subjectId, label, remark, back, voice, names, known, open, asksNames = false }: Props) {
  const id = useId();
  const router = useRouter();
  const remarkId = remark?.id ?? null;
  const saved = remark?.body ?? "";
  // The page keys this box by subject and remark, so these stay as they are for its life.
  const [box] = useState<DraftBox>(() => ({ staffId, studentId, subjectId, remarkId }));
  // The screen's own key for a new remark, so a repeated Save writes one: the key kept with words the box brings back (#1638), else a fresh one; a fresh one once it is saved and the box starts again, or once Rahat answers that it wrote a remark from other words (keepAsNew).
  const [key, setKey] = useState(() => keptKey(remarkDrafts(), box) ?? crypto.randomUUID());
  const [start] = useState(() => {
    const waiting = readDraft(remarkDrafts(), box, saved);
    return { body: waiting ?? saved, restored: waiting !== null };
  });
  const [body, setBody] = useState(start.body);
  // When the page that opened this box was drawn: her words here were seen open then.
  const [seen] = useState(open.at);
  // Her words that had to leave their box, shown above it until she presses Done or leaves the child's page (#1647).
  const [letGo, setLetGo] = useState(() => letGoWords(remarkLetGo(), staffId, studentId));
  // She saved a new remark and stayed to see such words: the box has started again.
  const [savedHere, setSavedHere] = useState(false);
  const [pending, startTransition] = useTransition();
  const [answered, setAnswered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useRedrawNudge(pending, answered);

  // Before anything leads on from here: words for a remark shared since, or a subject no longer hers, have nowhere to go, so she is shown them.
  useEffect(() => {
    forgetClosed(remarkDrafts(), staffId, studentId, open, remarkLetGo());
    setLetGo(letGoWords(remarkLetGo(), staffId, studentId));
  }, [staffId, studentId, open]);
  useEffect(() => keepDraft(remarkDrafts(), box, body, saved, seen, box.remarkId === null ? key : undefined), [box, body, saved, seen, key]);

  /** The words she is being shown as she presses Save or Delete: anything else Rahat's answer takes out of a box she has yet to see. */
  function shown(): string[] {
    return letGoWords(remarkLetGo(), staffId, studentId).map((w) => w.key);
  }

  /**
   * After a save or a delete, once Rahat has said which of her remarks are
   * still open: to the box where her unsaved words wait, or, when words left
   * their box that she has not seen, here to see them, or back to the list.
   */
  function leave(told: string[], open: { remarks: string[]; at: number } | null) {
    const letGoStore = remarkLetGo();
    const next = afterSave(remarkDrafts(), letGoStore, box, told, open);
    setLetGo(letGoWords(letGoStore, staffId, studentId));
    if (next.to === "list") {
      if (wordsWaiting(remarkDrafts(), staffId)) {
        // Her words about another child still wait in the page's memory, which a full page load would empty (#1637).
        // What she was shown about this child she has seen, and leaving its page puts it away, as a full load would.
        clearLetGo(letGoStore, staffId, studentId);
        setLetGo([]);
        startTransition(() => router.push(back));
        return;
      }
      window.location.assign(back);
      return;
    }
    if (next.to === "here" && box.remarkId === null) {
      // The new remark is saved: this box starts again, with a key of its own, under the words she is shown.
      setKey(crypto.randomUUID());
      setBody("");
      setSavedHere(true);
      return;
    }
    const target = next.to === "box" ? next.box : { ...box, remarkId: null };
    startTransition(() => router.push(boxHref(slug, target, back)));
  }
  const asks = useMemo(() => (asksNames ? { kind: "remark" as const, studentId } : null), [asksNames, studentId]);
  const spoken = useSpeakIntoBox({ voice, names, known, asks, max: REMARK_MAX, value: body, onChange: setBody, busy: pending });

  function save() {
    if (pending) return;
    // Words still being written down go in first; she saves again once they are there.
    if (spoken.stillHearing()) return;
    const trimmed = body.trim();
    if (trimmed === "") {
      setError(REMARKS_COPY.refusals.empty);
      return;
    }
    const rank = findRankPhrase(trimmed);
    if (rank) {
      setError(REMARKS_COPY.refusals.rank(rank));
      return;
    }
    setError(null);
    setAnswered(false);
    const told = shown();
    startTransition(async () => {
      const result = await saveRemark(slug, { key, studentId, subjectId, remarkId, body });
      if (!result.ok && "savedAs" in result) {
        // A Save whose answer was lost wrote the remark from other words (#1638). Rahat can't tell an edit of them from a
        // different remark, so nothing goes into it: these words stay here with a key of their own, and the line says she
        // can save them as a new remark or copy them into that one (part 56's review of #1763).
        setAnswered(true);
        setKey(keepAsNew(remarkDrafts(), box, body, result.savedAs, () => crypto.randomUUID()));
        setError(result.error);
        return;
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Woken if the page's redraw sticks after the save (#252), from the moment the save has answered.
      setAnswered(true);
      // Words Rahat kept in the new box because this remark was already written, now copied into it, are saved (part 56's second reading of #1763).
      if (remarkId !== null) letGoCopied(remarkDrafts(), box, body.trim());
      leave(told, await stillOpenAfter(() => openRemarksAbout(slug, studentId)));
    });
  }

  function remove() {
    if (pending || !remark) return;
    setError(null);
    setAnswered(false);
    const told = shown();
    // Her unsaved words for this remark go with it, before the delete redraws the page without it.
    const putBack = setAsideForDelete(remarkDrafts(), box);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof deleteRemark>>;
      try {
        result = await deleteRemark(slug, remark.id);
      } catch (thrown) {
        putBack();
        throw thrown;
      }
      if (!result.ok) {
        putBack();
        setError(result.error);
        return;
      }
      setAnswered(true);
      leave(told, await stillOpenAfter(() => openRemarksAbout(slug, studentId)));
    });
  }

  function done() {
    clearLetGo(remarkLetGo(), staffId, studentId);
    setLetGo([]);
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {letGo.length > 0 ? (
        <div role="status" className="flex flex-col gap-3 rounded-md border border-border bg-bg p-4">
          <p className="text-[15px] leading-[1.5] text-text">{COPY.letGo}</p>
          {letGo.map((w) => (
            <p key={w.key} className="max-w-[75ch] whitespace-pre-line border-l-2 border-border pl-3 text-[18px] leading-[1.55] text-text">
              {w.words}
            </p>
          ))}
          <div>
            <SecondaryButton type="button" onClick={done}>
              {COPY.letGoDone}
            </SecondaryButton>
          </div>
        </div>
      ) : null}
      <SpeakIntoBox box={spoken} />
      <TextAreaField
        id={`${id}-remark`}
        label={label}
        hint={COPY.hint}
        error={error}
        value={body}
        maxLength={REMARK_MAX}
        rows={12}
        width="w-full"
        readOnly={pending}
        onChange={(e) => setBody(e.target.value)}
        className="min-h-[18rem] resize-y text-[18px]"
      />
      <p className="-mt-2 text-[15px] text-muted tabular-nums">{COPY.characters(body.length)}</p>
      {start.restored && body !== saved ? <p className="text-[15px] leading-[1.5] text-text">{COPY.restored}</p> : null}
      {savedHere && body === "" ? (
        <p role="status" className="text-[15px] leading-[1.5] text-text">
          {COPY.savedHere}
        </p>
      ) : null}
      <p className="text-[15px] leading-[1.5] text-muted">{COPY.keep}</p>
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? COPY.saving : COPY.save}
        </PrimaryButton>
        {remark ? (
          <ConfirmDelete
            label={COPY.remove}
            ariaLabel={COPY.removeAria}
            what={COPY.removeWhat}
            note={COPY.removeNote}
            pending={pending}
            onConfirm={remove}
          />
        ) : null}
      </div>
    </form>
  );
}
