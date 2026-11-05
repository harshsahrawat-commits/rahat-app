"use client";

/**
 * "Let Rahat work while I'm gone" on My details (the Rahat bar, step 18a;
 * lib/agent/away-switch.ts holds the words and the rule for showing it).
 * One press turns it on or off through app/actions/away.ts, and the page is
 * read again; a refusal comes back in words, with nothing changed.
 */

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setAwayMode } from "@/app/actions/away";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { AWAY_SWITCH_COPY as COPY } from "@/lib/agent/away-switch";

export default function AwaySwitch({ school, on, status, canTurnOn }: { school: string; on: boolean; status: string; canTurnOn: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function turn(next: boolean) {
    setError(null);
    start(async () => {
      const done = await setAwayMode({ school, on: next });
      if (done.ok) router.refresh();
      else setError(done.error);
    });
  }

  return (
    <div className="mt-4 max-w-[60ch]">
      <p className="text-text text-[18px] leading-[1.55]" aria-live="polite">
        {status}
      </p>
      {on ? (
        <SecondaryButton className="mt-3" busy={pending} onClick={() => turn(false)}>
          {COPY.turnOff}
        </SecondaryButton>
      ) : canTurnOn ? (
        <SecondaryButton className="mt-3" busy={pending} onClick={() => turn(true)}>
          {COPY.turnOn}
        </SecondaryButton>
      ) : (
        <p className="mt-2 text-muted text-[15px] leading-[1.5]">{COPY.needsDevice}</p>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-error text-[15px]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
