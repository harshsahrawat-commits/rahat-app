"use client";

/**
 * One change in "What Rahat did for you" on the Your chats page (the agent
 * plan, decisions 2 and 17; the Rahat bar, pull request 8c): its line
 * ("Added to your diary: Call Aarav's mother, due Friday, 6 November
 * 2026."), when it was made ("Today at 4:35 pm"), the chat it was asked in,
 * and what an Undo did, or Undo itself while its 30 minutes are open. Undo
 * asks POST <endpoint>/undo, as Undo on the card does (./rahat-card.tsx),
 * which leaves the record as it is when it was changed since.
 *
 * Where Undo goes comes from CardsContext; without it a change is drawn with
 * no button.
 */

import { useContext, useEffect, useState } from "react";
import { CARD_WORDS, changeUndoOpen, doneWhen, undoUntil, type DoneChange } from "@/lib/agent/cards";
import { CHATS_WORDS } from "@/lib/agent/bar-words";
import { changeSpec } from "@/lib/agent/changes";
import { CardsContext, errorOf, PLAIN, tap } from "./rahat-card";
import { useRefreshPage } from "./use-refresh-page";

export function ChangeRow({ change: given, chatHref }: { change: DoneChange; chatHref: (chatId: string) => string }) {
  const at = useContext(CardsContext);
  const refresh = useRefreshPage();
  const [change, setChange] = useState(given);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  // Undone somewhere else since it was drawn: no more button.
  const [closed, setClosed] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const canUndo = changeUndoOpen(change, now) && !closed;
  // Undo closes by itself after its 30 minutes.
  useEffect(() => {
    if (!canUndo) return;
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, [canUndo]);

  async function undo() {
    if (!at || busy) return;
    setBusy(true);
    setSaid(null);
    const { status, said: answer } = await tap(at, "undo", { stepId: change.stepId });
    setBusy(false);
    setNow(new Date());
    if (status === 200 && answer?.ok === true && (answer.undo === "undone" || answer.undo === "changed_since")) {
      setChange({ ...change, undo: answer.undo });
      // An undo with a line of its own for this tap (a correction email that went, or could not go) says it here.
      if (typeof answer.words === "string") setSaid(answer.words);
      refresh();
      return;
    }
    setSaid(errorOf(answer));
    if (status === 404 || status === 409) setClosed(true);
  }

  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-[18px] leading-[1.4]">{change.summary.replace(/\.$/, "")}.</p>
        <p className="text-[15px] text-muted">
          {doneWhen(change.doneAt, now)}
          {change.chat ? (
            <>
              {" · "}
              {CHATS_WORDS.fromChat}{" "}
              <a href={chatHref(change.chat.id)} className="font-medium text-primary underline underline-offset-4">
                {change.chat.title}
              </a>
            </>
          ) : null}
        </p>
        {change.undo === "undone" ? <p className="text-[15px]">{changeSpec(change.tool)?.undone ?? CARD_WORDS.undone}</p> : null}
        {change.undo === "changed_since" ? <p className="text-[15px]">{CARD_WORDS.changedSince}</p> : null}
        {canUndo ? <p className="text-[15px] text-muted">{CARD_WORDS.undoUntil(undoUntil(change.doneAt))}</p> : null}
        {busy ? <p className="text-[15px] text-muted">{CARD_WORDS.undoing}</p> : null}
        {said ? (
          <p role="alert" className="text-[15px]">
            {said}
          </p>
        ) : null}
      </div>
      {at && canUndo ? (
        <button type="button" disabled={busy} onClick={() => void undo()} className={`${PLAIN} shrink-0`} aria-label={`${CARD_WORDS.undo}: ${change.summary}`}>
          {CARD_WORDS.undo}
        </button>
      ) : null}
    </li>
  );
}
