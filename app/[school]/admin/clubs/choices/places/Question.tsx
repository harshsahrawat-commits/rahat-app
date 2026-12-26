"use client";

/**
 * Asks once more before what can't be done twice on Club places: making the
 * draw, and giving the places. Cancel has the focus, and Escape cancels too.
 */

import { ADMIN_COPY } from "../../../copy";
import { PrimaryButton, SecondaryButton } from "../../../ui/buttons";

export default function Question({ words, yes, busy, onCancel, onYes }: { words: string; yes: string; busy: boolean; onCancel: () => void; onYes: () => void }) {
  return (
    <div
      role="group"
      aria-labelledby="places-question"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) onCancel();
      }}
      className="flex flex-wrap items-center justify-end gap-x-5 gap-y-3"
    >
      <p id="places-question" className="max-w-[70ch] text-[15px] leading-[1.5] text-text">
        {words}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SecondaryButton type="button" busy={busy} autoFocus onClick={onCancel}>
          {ADMIN_COPY.common.cancel}
        </SecondaryButton>
        <PrimaryButton type="button" busy={busy} onClick={onYes}>
          {yes}
        </PrimaryButton>
      </div>
    </div>
  );
}
