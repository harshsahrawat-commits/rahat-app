"use client";

/**
 * "Ask families" on the Students page, for whoever admits children (the
 * families plan, P5, reading 4): all families, a Class's or a Section's are
 * asked to confirm their child's details again, with an optional reason they
 * see ("Trip to Jaipur on 10 Jan"). The database asks for all of them or none
 * (ask_families_to_confirm(), app/actions/family-confirm.ts).
 */

import { useState } from "react";
import { askFamiliesToConfirm } from "@/app/actions/family-confirm";
import { REASON_LONGEST } from "@/lib/parent/confirmation";
import { PrimaryButton, TextButton } from "../admin/ui/buttons";
import { SelectField, TextAreaField, WIDTH } from "../admin/ui/fields";
import type { AskChoice } from "./confirmation";

const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

export type AskFamiliesWords = {
  ask: string;
  askHint: string;
  who: string;
  pick: string;
  reason: string;
  reasonHint: string;
  send: string;
  cancel: string;
  tryAgain: string;
};

export default function AskFamilies({ school, choices, words: w }: { school: string; choices: AskChoice[]; words: AskFamiliesWords }) {
  const [open, setOpen] = useState(false);
  // The only choice there is, or none picked yet.
  const [who, setWho] = useState(choices.length === 1 ? "0" : "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const choice = who === "" ? undefined : choices[Number(who)];
    if (!choice) return setError(w.pick);
    setBusy(true);
    setError(null);
    const done = await askFamiliesToConfirm(school, { sections: choice.keys, reason }).catch(() => null);
    if (done?.ok) {
      // A plain reload, not a refresh: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done && !done.ok ? done.error : w.tryAgain);
  }

  if (!open) {
    return (
      <TextButton type="button" onClick={() => setOpen(true)} className="mt-3 !px-0">
        {w.ask}
      </TextButton>
    );
  }
  return (
    <form noValidate onSubmit={(e) => void send(e)} className="mt-4 flex flex-col gap-3 max-w-[70ch] rounded-md border border-edge bg-bg p-4">
      <p className="text-[15px] text-muted">{w.askHint}</p>
      <SelectField id="ask-who" label={w.who} width={WIDTH.name} value={who} disabled={busy} onChange={(e) => {
        setWho(e.target.value);
        setError(null);
      }}>
        <option value="">—</option>
        {choices.map((c, i) => (
          <option key={`${c.label}-${c.keys[0]}`} value={String(i)}>
            {c.label}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        id="ask-reason"
        label={w.reason}
        hint={w.reasonHint}
        rows={2}
        maxLength={REASON_LONGEST}
        width={WIDTH.wide}
        value={reason}
        readOnly={busy}
        onChange={(e) => setReason(e.target.value)}
      />
      {error ? (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      ) : null}
      <div className="flex gap-3">
        <PrimaryButton type="submit" disabled={busy}>
          {w.send}
        </PrimaryButton>
        <TextButton type="button" onClick={() => setOpen(false)} disabled={busy}>
          {w.cancel}
        </TextButton>
      </div>
    </form>
  );
}
