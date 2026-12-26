"use client";

/**
 * "Delete" or "Remove" on a page drawn on the server (the fee pages): it asks
 * first in the shared box (ConfirmDelete.tsx), then runs the page's save and
 * opens the address it answers with as a full page load, as SaveForm does
 * (#252; save-form.ts says why). A file of its own, so only the pages that
 * use it can lead to that page load (docs/product-map).
 */

import { useState } from "react";
import { DeleteDialog, type DeleteAsk } from "./ConfirmDelete";
import { saveThenOpen } from "./save-form";

export function ConfirmDeleteSave({
  label,
  className,
  describedBy,
  action,
  fields,
  ...ask
}: DeleteAsk & {
  /** The first button's words: "Delete forever", "Remove". */
  label: string;
  className: string;
  /** What describes the first button, such as a line beside it. */
  describedBy?: string;
  /** The page's save, which answers with the address to open. */
  action: (form: FormData) => Promise<string>;
  fields: Readonly<Record<string, string>>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (busy) return;
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    setBusy(true);
    setError(null);
    const failed = await saveThenOpen(action, data, (address) => window.location.assign(address));
    // On success the page is opening: stay busy until it does.
    if (failed) {
      setError(failed);
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" aria-describedby={describedBy} aria-haspopup="dialog" onClick={() => setAsking(true)} className={className}>
        {label}
      </button>
      {asking ? (
        <DeleteDialog
          {...ask}
          busy={busy}
          error={error}
          onConfirm={() => void send()}
          onCancel={() => {
            setAsking(false);
            setError(null);
          }}
        />
      ) : null}
    </>
  );
}
