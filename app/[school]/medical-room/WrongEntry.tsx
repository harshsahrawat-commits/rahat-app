"use client";

/**
 * "Wrong entry" on a visit written by mistake, on the wrong child for one:
 * asked first, then marked, never deleted (medical_visit_in_error(),
 * 20261223200000).
 */

import { useState } from "react";
import { markVisitWrong } from "@/app/actions/medical-visits";
import { ConfirmRemove } from "../admin/ui/buttons";
import { MEDICAL_ROOM_COPY } from "./copy";
import SavedVisit from "./SavedVisit";

const w = MEDICAL_ROOM_COPY.wrong;

export default function WrongEntry({ school, visitId, child, time }: { school: string; visitId: string; child: string; time: string }) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function mark() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await markVisitWrong(school, { visitId }).catch(() => null);
    if (done?.ok) {
      setSaved(true);
      // A plain reload, so the marked row shows (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done && !done.ok ? done.error : MEDICAL_ROOM_COPY.errors.tryAgain);
  }

  if (saved) return <SavedVisit />;
  return (
    <ConfirmRemove
      label={w.label}
      ariaLabel={w.aria(child, time)}
      question={w.question(child, time)}
      confirmLabel={w.confirm}
      pendingLabel={MEDICAL_ROOM_COPY.form.saving}
      cancelLabel={w.cancel}
      pending={busy}
      error={error}
      onConfirm={() => void mark()}
      onCancel={() => setError(null)}
    />
  );
}
