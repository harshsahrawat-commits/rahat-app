"use client";

/**
 * The button on the "Rahat to families" tile (audit F-044, Harsh's answer (a)
 * of 5 December 2026): Turn off, or Turn on, each asking first in plain words
 * what changes for families and teachers. The press goes to setDirectSending
 * (app/actions/direct-sending.ts), and the database decides whether this
 * person may press it; the page then redraws with the switch as it stands.
 */

import { setDirectSending } from "@/app/actions/direct-sending";
import { DIRECT_SENDING_WORDS as W } from "@/lib/memory/direct-sending";
import { ConfirmRemove } from "./admin/ui/buttons";
import { useSetupAction } from "./admin/ui/useSetupAction";

export default function DirectSendingSwitch({ school, turnOn }: { school: string; turnOn: boolean }) {
  const action = useSetupAction();
  return (
    <ConfirmRemove
      label={turnOn ? W.turnOn : W.turnOff}
      ariaLabel={turnOn ? W.turnOnAria : W.turnOffAria}
      question={turnOn ? W.turnOnQuestion : W.turnOffQuestion}
      confirmLabel={turnOn ? W.turnOn : W.turnOff}
      pendingLabel={W.saving}
      cancelLabel={turnOn ? W.keepOff : W.keepOn}
      pending={action.pending}
      error={action.error}
      onConfirm={() => action.run(() => setDirectSending(school, turnOn))}
      onCancel={() => action.setError(null)}
    />
  );
}
