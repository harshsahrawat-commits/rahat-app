/**
 * The line beside a document's title while it is edited: "Saved at 10:42
 * am", "Saving…", "Not saved yet", or why a save didn't go through
 * (lib/documents/saving.ts). A refusal that needs the person is a solid red
 * line read out at once; the rest, letting go of an idle lock included, is
 * quiet grey, read out politely.
 */

import type { SavingState } from "@/lib/documents/saving";
import { DOCUMENTS_WORDS, savedAtWords } from "@/lib/documents/words";

const words = DOCUMENTS_WORDS.saving;

export function savingWords(state: SavingState): string {
  switch (state.kind) {
    case "saved":
      return savedAtWords(state.at);
    case "unsaved":
      return words.unsaved;
    case "saving":
      return words.saving;
    default:
      return state.error;
  }
}

/** A refusal that needs the person: shown as a red line of its own. Letting go after ten minutes without typing is not a problem, only news. */
export function savingNeedsYou(state: SavingState): boolean {
  return (state.kind === "stopped" && state.reason !== "idle") || state.kind === "refused";
}

export default function SavingStatus({ state }: { state: SavingState }) {
  if (savingNeedsYou(state)) {
    return (
      <p role="alert" className="rounded-md bg-error px-3 py-2 text-[15px] text-on-error">
        {savingWords(state)}
      </p>
    );
  }
  // At least as wide as its longest everyday words ("Saved at 10:48 am" is 14.8 ch in Lexend), so changing between
  // "Saved at …", "Saving…" and "Not saved yet" as a teacher types never moves the words beside it to another line
  // and the page below up or down (issue #814; the document page also keeps its buttons beside the title).
  return (
    <p role="status" aria-live="polite" className="min-w-[16ch] text-[15px] text-muted">
      {savingWords(state)}
    </p>
  );
}
