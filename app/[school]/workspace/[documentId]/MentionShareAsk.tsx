"use client";

/**
 * The share step after "@" picks a colleague in a document (audit F-272,
 * decided by Harsh on 5 December 2026, option a): "Ritu cannot open the plan
 * until Mrs Sharma confirms 'Share with Ritu'." Picking shares nothing; this
 * card asks the owner, at the foot of the screen so it is in view wherever
 * the "@" was typed, with Can view or Can edit as the Share box offers, and
 * shares only on Share (shareWorkspaceDocument, which the database checks
 * again). Not now, or Escape, closes it and returns to the page.
 *
 * It never takes the keyboard: the cursor stays in the page, so whoever picks
 * with Enter and keeps typing writes on, and a Space can never press Share
 * for them. Tab from the page reaches it (DocumentPage.tsx renders it right
 * after the editor), and a screen reader hears it arrive.
 *
 * A colleague who may edit the document but does not own it is told instead
 * that only its owner can share it (lib/documents/mention-share.ts).
 */

import { useId, useState } from "react";
import { shareWorkspaceDocument } from "@/app/actions/documents";
import Button from "@/components/ui/Button";
import type { ShareAccess } from "@/lib/documents/rules";
import { WORKSPACE_WORDS as w } from "@/lib/documents/words";

const CARD =
  "fixed bottom-6 left-1/2 z-40 flex w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-3 rounded-md border border-border bg-bg p-4 text-text shadow-[0_12px_32px_rgba(42,21,24,0.14)]";
const QUIET_BUTTON =
  "inline-flex min-h-[44px] items-center rounded-md px-3 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer";

export type MentionAsk = { kind: "ask"; userId: string; name: string } | { kind: "owner_only"; userId: string; name: string };

export default function MentionShareAsk({
  school,
  documentId,
  ownerName,
  ask,
  onClose,
}: {
  school: string;
  documentId: string;
  ownerName: string;
  ask: MentionAsk;
  /** Back to the page, with the cursor where it was; `shared` names whom it was shared with. */
  onClose: (shared: string | null) => void;
}) {
  const ids = useId();
  const [access, setAccess] = useState<ShareAccess>("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function share() {
    setBusy(true);
    setError(null);
    const done = await shareWorkspaceDocument(school, { documentId, userId: ask.userId, access });
    setBusy(false);
    if (done.ok) onClose(ask.name);
    else setError(done.error);
  }

  return (
    <div
      role="region"
      aria-live="polite"
      aria-labelledby={`${ids}-q`}
      aria-describedby={`${ids}-note`}
      className={CARD}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose(null);
        }
      }}
    >
      {ask.kind === "ask" ? (
        <>
          <p id={`${ids}-q`} className="text-[18px] font-medium [overflow-wrap:anywhere]">
            {w.mentionAsk(ask.name)}
          </p>
          <p id={`${ids}-note`} className="text-[15px] leading-[1.5] text-muted [overflow-wrap:anywhere]">
            {w.mentionAskNote(ask.name)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label={w.accessLabel} className="flex overflow-hidden rounded-md border border-edge">
              {(["view", "edit"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={access === a}
                  onClick={() => setAccess(a)}
                  className={`min-h-[42px] px-3.5 text-[15px] font-medium focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 ${
                    access === a ? "bg-text text-bg" : "bg-bg text-text"
                  }`}
                >
                  {w.access[a]}
                </button>
              ))}
            </div>
            <Button type="button" busy={busy} onClick={() => void share()}>
              {w.share}
            </Button>
            <button type="button" className={QUIET_BUTTON} onClick={() => onClose(null)}>
              {w.mentionNotNow}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id={`${ids}-q`} className="min-w-0 flex-1 text-[15px] leading-[1.5] [overflow-wrap:anywhere]">
            <span id={`${ids}-note`}>{w.mentionOwnerOnly(ownerName, ask.name)}</span>
          </p>
          <button type="button" className={QUIET_BUTTON} onClick={() => onClose(null)}>
            {w.mentionClose}
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="rounded-md bg-error px-3 py-2 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
