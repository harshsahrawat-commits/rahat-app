/**
 * A quiet day under a heading: a muted tick and two words ("All clear" under
 * "Waiting for you", "Nothing new" under "For your information") in place of
 * a whole sentence, with the sentence kept for a screen reader (the owner, 29
 * October 2026). The heading always shows, so an empty list reads as done,
 * not as missing. The same on the staff home, at the top of School set-up and
 * in the bell's panel, so Rahat looks the same everywhere.
 *
 * No hooks, so a page draws it on the server and the bell's panel in the
 * browser.
 */

import { Check } from "lucide-react";

export default function QuietLine({
  short,
  sentence,
  className = "",
}: {
  /** What is seen: "All clear". */
  short: string;
  /** What a screen reader hears: "Nothing is waiting for you today." */
  sentence: string;
  /** The place's spacing and size. */
  className?: string;
}) {
  return (
    <p className={`flex items-center gap-2 text-muted ${className}`}>
      <Check aria-hidden="true" size={20} strokeWidth={2} className="shrink-0" />
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{sentence}</span>
    </p>
  );
}
