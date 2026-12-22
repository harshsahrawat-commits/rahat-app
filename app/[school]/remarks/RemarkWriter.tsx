"use client";

/**
 * The write box for one remark: a plain text box in the teacher's own words
 * (the owner, 30 October 2026: no drafting by Rahat), which a spoken remark
 * drops into (below). Up to 2,000 characters,
 * with CBSE's hint under the label: "Strengths, what to work on, and how home
 * can help." Save writes it, or changes the teacher's open remark; Delete asks
 * once. Both lead back to the list she came from by a full page load, not a
 * router.push: in Next.js 15.5 a move made right after a save can stall on
 * the old page, "Saving…" (#252, #429).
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

import { useId, useMemo, useState, useTransition } from "react";
import { deleteRemark, saveRemark } from "@/app/actions/remarks";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { TextAreaField } from "@/app/[school]/admin/ui/fields";
import SpeakIntoBox, { useSpeakIntoBox } from "@/components/speech/SpeakIntoBox";
import { findRankPhrase } from "@/lib/remarks/place-in-class";
import { REMARK_MAX, REMARKS_COPY } from "./copy";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";

const COPY = REMARKS_COPY.writer;

type Props = {
  slug: string;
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
  /** Whether a heard name that fits no child is asked about (HEARD_NAMES). */
  asksNames?: boolean;
};

export default function RemarkWriter({ slug, studentId, subjectId, label, remark, back, voice, names, known, asksNames = false }: Props) {
  const id = useId();
  // The screen's own key for a new remark, so a repeated Save writes one.
  const [key] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState(remark?.body ?? "");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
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
      const result = await saveRemark(slug, { key, studentId, subjectId, remarkId: remark?.id ?? null, body });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      window.location.assign(back);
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
      window.location.assign(back);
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
