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
 * waiting for a box she can no longer write in (a remark shared since) are let
 * go as the box opens, so Save never leads there (review of #1614).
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
import { deleteRemark, saveRemark } from "@/app/actions/remarks";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { TextAreaField } from "@/app/[school]/admin/ui/fields";
import SpeakIntoBox, { useSpeakIntoBox } from "@/components/speech/SpeakIntoBox";
import { findRankPhrase } from "@/lib/remarks/place-in-class";
import { REMARK_MAX, REMARKS_COPY } from "./copy";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";
import { boxHref, dropDraft, forgetClosed, keepDraft, readDraft, remarkDrafts, waitingBox, type DraftBox, type StillOpen } from "./draft";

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
  /** What the teacher may still write in about the child, as the page was drawn: unsaved words for anything else are let go. */
  open: StillOpen;
  /** Whether a heard name that fits no child is asked about (HEARD_NAMES). */
  asksNames?: boolean;
};

export default function RemarkWriter({ slug, staffId, studentId, subjectId, label, remark, back, voice, names, known, open, asksNames = false }: Props) {
  const id = useId();
  const router = useRouter();
  // The screen's own key for a new remark, so a repeated Save writes one.
  const [key] = useState(() => crypto.randomUUID());
  const remarkId = remark?.id ?? null;
  const saved = remark?.body ?? "";
  // The page keys this box by subject and remark, so these stay as they are for its life.
  const [box] = useState<DraftBox>(() => ({ staffId, studentId, subjectId, remarkId }));
  const [start] = useState(() => {
    const waiting = readDraft(remarkDrafts(), box, saved);
    return { body: waiting ?? saved, restored: waiting !== null };
  });
  const [body, setBody] = useState(start.body);
  const [pending, startTransition] = useTransition();
  const [answered, setAnswered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useRedrawNudge(pending, answered);

  // Before anything leads on from here: words for a remark shared since, or a subject no longer hers, have nowhere to go.
  useEffect(() => forgetClosed(remarkDrafts(), staffId, studentId, open), [staffId, studentId, open]);
  useEffect(() => keepDraft(remarkDrafts(), box, body, saved), [box, body, saved]);

  /** After a save or a delete: to the box where her unsaved words wait, or back to the list. */
  function leave() {
    const drafts = remarkDrafts();
    dropDraft(drafts, box);
    const next = waitingBox(drafts, box);
    if (!next) {
      window.location.assign(back);
      return;
    }
    setAnswered(true);
    startTransition(() => router.push(boxHref(slug, next, back)));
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
    startTransition(async () => {
      const result = await saveRemark(slug, { key, studentId, subjectId, remarkId, body });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      leave();
    });
  }

  function remove() {
    if (pending || !remark) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteRemark(slug, remark.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      leave();
    });
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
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
