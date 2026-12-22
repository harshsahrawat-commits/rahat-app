"use client";

/**
 * The presses on "How Rahat arranges your screens" (lib/habits/arrangement.ts):
 * "Undo" on one change (app/api/habits/put-back), "Forget this" on one
 * habit, and the two exits with the way back (app/api/habits/arrangement).
 * Each goes at once from the list, and the page is read again; if the write
 * fails, it comes back with a message, since nothing changed.
 *
 * "Forget this" and "Forget everything" ask first, naming what goes, because
 * neither can be undone (components/app/ConfirmDelete.tsx).
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { HABITS_PAGE_COPY as COPY, type Exit } from "@/lib/habits/arrangement";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";

async function send(url: string, body: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** One press that takes its row away: the row hides at once and returns, with a message, if the write fails. */
function usePress() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [failed, setFailed] = useState(false);
  async function press(url: string, body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    setGone(true);
    const ok = await send(url, body);
    setBusy(false);
    if (ok) router.refresh();
    else {
      setGone(false);
      setFailed(true);
    }
  }
  return { busy, gone, failed, press };
}

function Failed({ show }: { show: boolean }) {
  return show ? (
    <p role="alert" className="mt-1 text-error text-[15px]">
      {COPY.failed}
    </p>
  ) : null;
}

/**
 * One change Rahat made, with "Undo". Each row stays on one line, the
 * words wrapping in their own column, so the button sits at the right end of
 * every row whatever the length of the reason (#482).
 */
export function ChangeItem({ id, what, why }: { id: string; what: string; why: string }) {
  const { busy, gone, failed, press } = usePress();
  if (gone) return null;
  return (
    <li className="flex items-start justify-between gap-x-6 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-text text-[18px] leading-[1.45]">{what}</p>
        <p className="text-muted text-[15px] leading-[1.5]">{why}</p>
        <Failed show={failed} />
      </div>
      <TextButton busy={busy} className="shrink-0" aria-label={COPY.changes.putBackLabel(what)} onClick={() => void press("/api/habits/put-back", { id })}>
        {COPY.changes.putBack}
      </TextButton>
    </li>
  );
}

/** One habit Rahat noticed, with "Forget this". */
export function HabitItem({ schoolId, habitKey, words }: { schoolId: string; habitKey: string; words: string }) {
  const { gone, failed, press } = usePress();
  if (gone) return null;
  return (
    <li className="flex items-start justify-between gap-x-6 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-text text-[18px] leading-[1.45]">{words}</p>
        <Failed show={failed} />
      </div>
      <ConfirmDelete
        label={COPY.habits.forget}
        ariaLabel={COPY.habits.forgetLabel(words)}
        what={COPY.habits.forgetWhat}
        note={`${words}. ${COPY.exits.forgetConfirm}`}
        confirmLabel={COPY.habits.forget}
        onConfirm={() => void press("/api/habits/arrangement", { action: "forget", schoolId, key: habitKey })}
      />
    </li>
  );
}

/** The two exits kept apart, or, once one is in force, the way back. */
export function Exits({ schoolId, exit }: { schoolId: string; exit: Exit | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function act(action: "stop" | "forget_everything" | "start_again") {
    if (busy) return;
    setBusy(action);
    setFailed(false);
    const ok = await send("/api/habits/arrangement", { action, schoolId });
    setBusy(null);
    if (ok) router.refresh();
    else setFailed(true);
  }

  if (exit) {
    return (
      <div className="mt-4 max-w-[60ch]">
        <p className="text-text text-[18px] leading-[1.55]">{exit === "forget_everything" ? COPY.exits.forgotAll : COPY.exits.stopped}</p>
        <SecondaryButton className="mt-4" busy={busy !== null} onClick={() => void act("start_again")}>
          {COPY.exits.again}
        </SecondaryButton>
        <p className="mt-2 text-muted text-[15px] leading-[1.5]">{COPY.exits.againHint}</p>
        <Failed show={failed} />
      </div>
    );
  }

  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-2">
      <div className="rounded-md border border-border bg-surface p-4">
        <SecondaryButton busy={busy !== null} onClick={() => void act("stop")}>
          {COPY.exits.stop}
        </SecondaryButton>
        <p className="mt-2 text-muted text-[15px] leading-[1.5]">{COPY.exits.stopHint}</p>
      </div>
      <div className="rounded-md border border-border bg-surface p-4">
        <ConfirmDelete
          label={COPY.exits.forget}
          ariaLabel={COPY.exits.forget}
          what={COPY.exits.forgetWhat}
          note={COPY.exits.forgetConfirm}
          confirmLabel={COPY.exits.forget}
          pendingLabel={COPY.exits.forget}
          pending={busy === "forget_everything"}
          onConfirm={() => void act("forget_everything")}
        />
        <p className="mt-2 text-muted text-[15px] leading-[1.5]">{COPY.exits.forgetHint}</p>
      </div>
      <div className="lg:col-span-2">
        <Failed show={failed} />
      </div>
    </div>
  );
}

/**
 * The exits for the school's admin, whose screens Rahat never changes (audit F-254, lib/habits/adapts.ts): only
 * "Forget everything", which still removes what Rahat records of their visits, and once it is on, what that means.
 * There is no "Stop arranging" and no way back to arranging, since nothing is ever arranged for them.
 */
export function AdminExits({ schoolId, forgotten }: { schoolId: string; forgotten: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function forget() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const ok = await send("/api/habits/arrangement", { action: "forget_everything", schoolId });
    setBusy(false);
    if (ok) router.refresh();
    else setFailed(true);
  }

  if (forgotten) return <p className="mt-4 max-w-[60ch] text-text text-[18px] leading-[1.55]">{COPY.exits.forgotAll}</p>;

  return (
    <div className="mt-4 max-w-[60ch] rounded-md border border-border bg-surface p-4">
      <ConfirmDelete
        label={COPY.exits.forget}
        ariaLabel={COPY.exits.forget}
        what={COPY.exits.forgetWhat}
        note={COPY.exits.forgetConfirm}
        confirmLabel={COPY.exits.forget}
        pendingLabel={COPY.exits.forget}
        pending={busy}
        onConfirm={() => void forget()}
      />
      <p className="mt-2 text-muted text-[15px] leading-[1.5]">{COPY.exits.forgetHint}</p>
      <Failed show={failed} />
    </div>
  );
}
