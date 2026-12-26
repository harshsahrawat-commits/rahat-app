"use client";

/**
 * One of Rahat's cards, as the bar, the panel and the Your chats page draw
 * it under Rahat's answer (docs/rahat-bar.md, decisions 2, 12 and 13; the Rahat
 * bar, pull request 8; the look of the mock-up "1 (a) Marks typed into the
 * bar"): what Rahat proposes to change, in the change's own lines
 * (lib/agent/changes/), "Nothing changes until you press Approve.", and
 * Approve, Edit and Decline. A change whose tap plain Approve would hide
 * names it in its own words instead ("Send to 5 families now" on a notice,
 * #622). "Cannot be undone" is said before the tap when it applies. Edit opens the change's fields in place, checked by the same
 * rule the server checks with, and Approve then carries out the edited
 * version.
 *
 * After the tap the card says what came of it. A change carried out keeps
 * its line ("Added to your diary: …") and Undo for 30 minutes; Undo asks
 * POST <endpoint>/undo, which leaves the record as it is when it was changed
 * since. A card decided elsewhere, declined, expired or cancelled says so.
 * A done "Schedule it" card links to the person's scheduled tasks (step 16).
 *
 * Where a card is decided comes from CardsContext (the bar's endpoint and
 * the school); without it a card is drawn with no buttons.
 *
 * A waiting card is also an item of "Waiting for you" and the bell (pull
 * request 8b), which the server draws. After a tap here, the page's server
 * part is read again (./use-refresh-page.ts), so the item leaves both at
 * once, and a promise the change wrote, or an Undo took away, shows there as
 * it is now.
 *
 * What a tap made of a card is kept for the tab, so the same card drawn
 * again, as "Continue" draws the bar's chat in the panel, starts from it
 * rather than from the card as Rahat proposed it (#569).
 */

import { createContext, useContext, useEffect, useId, useState } from "react";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { CARD_WORDS, furtherAlong, preparedAway, undoOpen, undoUntil, type ShownCard } from "@/lib/agent/cards";
import { changeSpec, draftFrom, editedVersion, fieldsOf, TICKED } from "@/lib/agent/changes";
import { SCHEDULE_TOOL } from "@/lib/agent/changes/scheduled";
import { scheduledHref, SCHEDULED_WORDS } from "@/lib/agent/scheduled-view";
import { SET_REMINDER_TOOL } from "@/lib/agent/changes/reminders";
import { remindersHref, REMINDER_WORDS } from "@/lib/reminders/view";
import { holdPageForRahat, PAGE_CHANGING_TOOLS, releasePageAfterRahat } from "@/lib/documents/rahat-writes";
import { useDeleteConfirm } from "./ConfirmDelete";
import { useRefreshPage } from "./use-refresh-page";

/** Where a card's taps go: the bar's endpoint (POST <endpoint>/card and /undo) and what each carries (the school). */
export type CardsAt = { endpoint: string; body: Record<string, string> };

export const CardsContext = createContext<CardsAt | null>(null);

export const BUTTON = "h-11 rounded-lg px-4 text-[15px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60";
const PRIMARY = `${BUTTON} bg-primary text-on-primary hover:bg-primary-hover`;
export const PLAIN = `${BUTTON} border border-edge bg-bg text-text hover:bg-text/[0.06]`;

/** A tap on a card or an Undo, as POST <endpoint>/card or /undo, with what the place carries. */
export async function tap(at: CardsAt, path: "card" | "undo", payload: Record<string, unknown>) {
  try {
    const res = await fetch(`${at.endpoint}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...at.body, ...payload }),
    });
    const said = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, said };
  } catch {
    return { status: 0, said: null };
  }
}

export const errorOf = (said: Record<string, unknown> | null) => (typeof said?.error === "string" ? said.error : BAR_WORDS.unreachable);

/**
 * Each card as a tap in this tab last left it, with the words that came
 * with it. Written only in the browser, after a tap, so the server's copy of
 * the module stays empty.
 */
const seen = new Map<string, { card: ShownCard; said: string | null }>();

/** The card to draw first, and its words: what a tap here last made of it, when that is further along than the card handed in. */
function startFrom(given: ShownCard): { card: ShownCard; said: string | null } {
  const kept = seen.get(given.id);
  return kept && furtherAlong(kept.card, given) === kept.card ? kept : { card: given, said: null };
}

/** What the card says about itself once it is no longer waiting. */
function stateWords(card: ShownCard): string | null {
  switch (card.state) {
    case "approved":
      return card.edited ? CARD_WORDS.edited : CARD_WORDS.approved;
    case "declined":
      return CARD_WORDS.declined;
    case "expired":
      return CARD_WORDS.expired;
    case "cancelled":
      return CARD_WORDS.cancelled;
    case "failed":
      return CARD_WORDS.failed;
    default:
      return null;
  }
}

/** `declineLabel`: the decline button's word where a page names it its own way (Fit my school's "Not now", the owner, 8 December 2026). */
export function CardView({ card: given, declineLabel }: { card: ShownCard; declineLabel?: string }) {
  const at = useContext(CardsContext);
  const refresh = useRefreshPage();
  const ids = useId();
  const spec = changeSpec(given.tool);
  const [start] = useState(() => startFrom(given));
  const [card, setCard] = useState(start.card);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"approve" | "decline" | "undo" | null>(null);
  const [said, setSaid] = useState<string | null>(start.said);
  // Decided somewhere else since it was drawn: no more buttons.
  const [closed, setClosed] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const canUndo = undoOpen(card, now);
  // Undo closes by itself after its 30 minutes.
  useEffect(() => {
    if (!canUndo) return;
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, [canUndo]);

  const shown = card.final ?? card.proposal;
  const drawn = spec && spec.schema.safeParse(shown).success ? shown : card.proposal;
  const lines = spec ? spec.lines(drawn) : [];
  // A change whose tap Approve would hide says it in its own words (#622).
  const approveLabel = spec?.approve ? spec.approve.label(drawn) : CARD_WORDS.approve;
  const fields = spec ? fieldsOf(spec, card.proposal) : [];
  const version = editing && spec ? editedVersion(spec, card.proposal, draft) : null;
  const waiting = card.state === "waiting" && !closed;
  // Why Approve waits, as the change says (a blank still to fill in, #727): on the words being edited, or else as drawn.
  const readyOn = editing ? version : drawn;
  const notReady = waiting && spec?.ready && readyOn ? spec.ready(readyOn) : null;
  // A change that deletes is asked about once more, as every delete is, before Approve carries it out.
  const deleting = waiting && readyOn ? (spec?.deletes?.(readyOn) ?? null) : null;
  const { askDelete, deleteDialog } = useDeleteConfirm();

  /** The card as a tap left it, kept for the tab, then the page read again. */
  function settle(next: ShownCard, words: string | null) {
    seen.set(next.id, { card: next, said: words });
    setCard(next);
    setSaid(words);
    refresh();
  }

  // The page could not save what was typed first: the card does not go ahead, so it is not lost under the change.
  function notSavedFirst() {
    releasePageAfterRahat(false);
    setBusy(null);
    setSaid(CARD_WORDS.refused.pageNotSaved);
  }

  async function decide(decision: "approve" | "decline") {
    if (!at || busy) return;
    if (decision === "approve" && editing && !version) {
      setSaid(CARD_WORDS.refused.notValid);
      return;
    }
    setBusy(decision);
    setSaid(null);
    // A change to the document on this page: it saves first and holds still until the tap's answer (rahat-writes.ts).
    const onPage = decision === "approve" && PAGE_CHANGING_TOOLS.has(card.tool);
    if (onPage && !(await holdPageForRahat())) return notSavedFirst();
    const { status, said: answer } = await tap(at, "card", { cardId: card.id, decision, ...(decision === "approve" && editing ? { final: version } : {}) });
    if (onPage) releasePageAfterRahat(status === 200 && answer?.ok === true && (answer.card as ShownCard | undefined)?.state === "done");
    setBusy(null);
    if (status === 200 && answer?.ok === true && answer.card) {
      setEditing(false);
      // The answer is the card as the decision left it; when it was prepared stays as read.
      settle({ ...(answer.card as ShownCard), awayAt: card.awayAt }, typeof answer.words === "string" ? answer.words : null);
      return;
    }
    setSaid(errorOf(answer));
    if (status === 404 || status === 409 || status === 410) {
      setClosed(true);
      refresh();
    }
  }

  async function undo() {
    if (!at || busy || !card.change) return;
    setBusy("undo");
    setSaid(null);
    const onPage = PAGE_CHANGING_TOOLS.has(card.tool);
    if (onPage && !(await holdPageForRahat())) return notSavedFirst();
    const { status, said: answer } = await tap(at, "undo", { stepId: card.change.stepId });
    if (onPage) releasePageAfterRahat(status === 200 && answer?.ok === true && answer.undo === "undone");
    setBusy(null);
    setNow(new Date());
    if (status === 200 && answer?.ok === true && (answer.undo === "undone" || answer.undo === "changed_since")) {
      // An undo with a line of its own for this tap (a correction email that went, or could not go) says it here.
      settle({ ...card, change: { ...card.change, undo: answer.undo } }, typeof answer.words === "string" ? answer.words : null);
      return;
    }
    setSaid(errorOf(answer));
    if (status === 404 || status === 409) setClosed(true);
  }

  return (
    <section aria-labelledby={`${ids}-title`} className="flex flex-col rounded-xl border border-border bg-surface">
      <div className="border-b border-border px-4 py-3">
        <h3 id={`${ids}-title`} className="text-[18px] font-medium leading-snug">
          {card.title}
        </h3>
        {card.awayAt ? <p className="mt-0.5 text-[15px] text-muted">{preparedAway(card.awayAt, now)}</p> : null}
      </div>

      {editing && spec ? (
        <div className="flex flex-col gap-4 px-4 py-3">
          {/* Each box has an id of its own, never the heading's, even for a field called "title" (#570). */}
          {fields.map((f) =>
            f.kind === "check" ? (
              // A tick box, as "Write a notice" draws Urgent: the box, then its label and hint.
              <label key={f.key} className="flex cursor-pointer items-start gap-3">
                <input
                  id={`${ids}-field-${f.key}`}
                  type="checkbox"
                  checked={draft[f.key] === TICKED}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.checked ? TICKED : "" }))}
                  aria-describedby={f.hint ? `${ids}-field-${f.key}-hint` : undefined}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                />
                <span>
                  <span className="block text-[15px] font-medium">{f.label}</span>
                  {f.hint ? (
                    <span id={`${ids}-field-${f.key}-hint`} className="mt-0.5 block text-[15px] text-muted">
                      {f.hint}
                    </span>
                  ) : null}
                </span>
              </label>
            ) : (
            <div key={f.key} className="flex flex-col gap-1">
              <label htmlFor={`${ids}-field-${f.key}`} className="text-[15px] font-medium">
                {f.label}
              </label>
              {f.kind === "choice" ? (
                <select
                  id={`${ids}-field-${f.key}`}
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                  aria-describedby={f.hint ? `${ids}-field-${f.key}-hint` : undefined}
                  className="h-11 rounded-lg border border-edge bg-bg px-3 text-[18px] text-text focus:outline-2 focus:outline-offset-0 focus:outline-primary"
                >
                  {(f.options ?? []).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.kind === "long" ? (
                <textarea
                  id={`${ids}-field-${f.key}`}
                  rows={6}
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                  aria-describedby={f.hint ? `${ids}-field-${f.key}-hint` : undefined}
                  className="rounded-lg border border-edge bg-bg px-3 py-2 text-[18px] leading-[1.5] text-text focus:outline-2 focus:outline-offset-0 focus:outline-primary"
                />
              ) : (
                <input
                  id={`${ids}-field-${f.key}`}
                  type={f.kind === "date" ? "date" : "text"}
                  inputMode={f.kind === "number" ? "decimal" : undefined}
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                  aria-describedby={f.hint ? `${ids}-field-${f.key}-hint` : undefined}
                  className="h-11 rounded-lg border border-edge bg-bg px-3 text-[18px] text-text focus:outline-2 focus:outline-offset-0 focus:outline-primary"
                />
              )}
              {f.hint ? (
                <p id={`${ids}-field-${f.key}-hint`} className="text-[15px] text-muted">
                  {f.hint}
                </p>
              ) : null}
            </div>
            ),
          )}
        </div>
      ) : (
        <ul className="flex flex-col">
          {lines.map((line, i) => (
            <li key={i} className={`whitespace-pre-line border-b border-border px-4 py-2.5 ${i === 0 ? "text-[18px]" : "text-[15px] text-muted"}`}>
              {line}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-3 px-4 py-3">
        {waiting ? (
          <p className="text-[15px] text-muted">
            {spec?.approve ? CARD_WORDS.waitingOn(approveLabel) : CARD_WORDS.waiting}
            {card.cannotUndo ? ` ${spec?.approve?.cannotUndo ?? CARD_WORDS.cannotUndo}` : ""}
          </p>
        ) : null}

        {card.state === "done" && card.change ? (
          <div role="status" className="flex flex-col gap-1">
            <p className="text-[15px] font-medium">
              {CARD_WORDS.done} {card.change.summary.replace(/\.$/, "")}.
            </p>
            {card.change.undo === "undone" ? <p className="text-[15px]">{spec?.undone ?? CARD_WORDS.undone}</p> : null}
            {card.change.undo === "changed_since" ? <p className="text-[15px]">{CARD_WORDS.changedSince}</p> : null}
            {canUndo && !closed ? <p className="text-[15px] text-muted">{CARD_WORDS.undoUntil(undoUntil(card.change.doneAt))}</p> : null}
            {card.tool === SCHEDULE_TOOL && card.change.undo === null && typeof at?.body.school === "string" ? (
              <a href={scheduledHref(at.body.school)} className="self-start text-[15px] font-medium text-primary underline underline-offset-4">
                {SCHEDULED_WORDS.see}
              </a>
            ) : null}
            {card.tool === SET_REMINDER_TOOL && card.change.undo === null && typeof at?.body.school === "string" ? (
              <a href={remindersHref(at.body.school)} className="self-start text-[15px] font-medium text-primary underline underline-offset-4">
                {REMINDER_WORDS.see}
              </a>
            ) : null}
          </div>
        ) : card.state === "done" ? (
          <p role="status" className="text-[15px] font-medium">
            {CARD_WORDS.done}
          </p>
        ) : stateWords(card) ? (
          <p role="status" className="text-[15px]">
            {stateWords(card)}
          </p>
        ) : null}

        {said ? (
          <p role="alert" className="text-[15px]">
            {said}
          </p>
        ) : null}
        {busy === "approve" ? <p className="text-[15px] text-muted">{CARD_WORDS.working}</p> : null}
        {busy === "undo" ? <p className="text-[15px] text-muted">{CARD_WORDS.undoing}</p> : null}

        {notReady ? (
          <p role="note" className="text-[15px] font-medium text-text">
            {notReady}
          </p>
        ) : null}
        {at && waiting ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null || !spec || notReady !== null}
              aria-haspopup={deleting ? "dialog" : undefined}
              onClick={() => (deleting ? askDelete({ ...deleting, onConfirm: () => void decide("approve") }) : void decide("approve"))}
              className={PRIMARY}
            >
              {approveLabel}
            </button>
            {editing ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setEditing(false);
                  setSaid(null);
                }}
                className={PLAIN}
              >
                {CARD_WORDS.back}
              </button>
            ) : spec && fields.length > 0 ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setDraft(draftFrom(spec, card.proposal));
                  setEditing(true);
                  setSaid(null);
                }}
                className={PLAIN}
              >
                {CARD_WORDS.edit}
              </button>
            ) : null}
            {editing ? null : (
              <button type="button" disabled={busy !== null} onClick={() => void decide("decline")} className={PLAIN}>
                {declineLabel ?? CARD_WORDS.decline}
              </button>
            )}
          </div>
        ) : null}

        {at && canUndo && !closed ? (
          <div>
            <button type="button" disabled={busy !== null} onClick={() => void undo()} className={PLAIN}>
              {CARD_WORDS.undo}
            </button>
          </div>
        ) : null}
      </div>
      {/* Not drawn once the card is no longer waiting for an answer. */}
      {waiting ? deleteDialog : null}
    </section>
  );
}
