"use client";

/**
 * "Share this meeting's remarks with families", for the Class teacher once
 * the parent-teacher meeting is done (the owner, 30 October 2026, answer 5).
 * It asks once, saying that shared remarks can't be changed or taken back,
 * before anything is shared; Cancel and Escape put it away. It says how many
 * remarks were shared, and the page then starts the next round empty.
 *
 * While sharing, the button ignores presses (busy) instead of being disabled,
 * so the keyboard keeps its place (#121).
 */

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { shareSectionRemarks } from "@/app/actions/remarks";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { REMARKS_COPY } from "./copy";

const COPY = REMARKS_COPY.share;

export default function ShareRemarks({ slug, sectionId, open, openChildren }: { slug: string; sectionId: string; open: number; openChildren: number }) {
  const router = useRouter();
  const questionId = useId();
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  function share() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await shareSectionRemarks(slug, sectionId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAsking(false);
      setDone(COPY.done(result.shared));
      router.refresh();
    });
  }

  return (
    <div className="mt-4 flex flex-col gap-3">
      <p className="text-text text-[18px] tabular-nums">{open === 0 ? COPY.none : COPY.ready(open, openChildren)}</p>
      {open > 0 && !asking ? (
        <div>
          <PrimaryButton
            type="button"
            onClick={() => {
              setDone(null);
              setAsking(true);
            }}
          >
            {COPY.button}
          </PrimaryButton>
        </div>
      ) : null}
      {asking ? (
        <div
          role="group"
          aria-labelledby={questionId}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !pending) setAsking(false);
          }}
          className="flex max-w-[60ch] flex-col gap-3 rounded-md border border-edge bg-bg p-4"
        >
          <p id={questionId} className="text-[18px] leading-[1.5] text-text">
            {COPY.question(open)}
          </p>
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="button" busy={pending} onClick={share}>
              {pending ? COPY.sharing : COPY.confirm}
            </PrimaryButton>
            <SecondaryButton ref={cancelRef} type="button" busy={pending} onClick={() => setAsking(false)}>
              {COPY.cancel}
            </SecondaryButton>
          </div>
        </div>
      ) : null}
      <FormMessage error={error} done={done} />
    </div>
  );
}
