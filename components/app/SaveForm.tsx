"use client";

/**
 * A form whose save is a server action that answers with the address to open
 * (the fee pages, app/actions/fees-plan.ts and fees-child.ts). On sending, it
 * runs the save and opens that address as a full page load, so the saved page
 * always shows (#252; save-form.ts says why). While the save runs, a second
 * send is ignored; a save that never came back says so under the form.
 *
 * It takes the same className and children as the <form> it replaces.
 */

import { useState, type FormEvent, type ReactNode } from "react";
import { saveThenOpen } from "./save-form";

export function SaveForm({
  action,
  className,
  children,
}: {
  action: (form: FormData) => Promise<string>;
  className?: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const form = new FormData(event.currentTarget, submitter);
    setBusy(true);
    setError(null);
    const failed = await saveThenOpen(action, form, (address) => window.location.assign(address));
    // On success the page is opening: stay busy until it does.
    if (failed) {
      setError(failed);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className={className} aria-busy={busy}>
      {children}
      {error && (
        <p role="alert" className="text-[13px] text-error">
          {error}
        </p>
      )}
    </form>
  );
}
