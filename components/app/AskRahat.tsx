"use client";

/**
 * The Ask Rahat box across the top of every page, the bar it opens, and the
 * panel beside the page (the owner's answers 7 b and 8, 3 and 4 November
 * 2026; the agent plan, "Where the person meets it"; pull requests 5 and 6
 * of the Rahat bar). A wide box with a wine border reads "Ask Rahat about
 * your classes, your children or the school"; a click, or ⌘K on a Mac and
 * Ctrl+K elsewhere, opens the bar in place over a lightly dimmed page. There
 * is no "Ask Rahat" row in the side menu.
 *
 * The bar is a modal dialog, so the keyboard stays inside it and Esc closes
 * it; a press on the dimmed page closes it too, and nothing stays on the
 * page. Rahat's answer streams in under the question (lib/agent/wire.ts),
 * drawn as paragraphs and lists only (lib/agent/answer-blocks.ts). A
 * question Rahat answers by opening a page opens it, with no model run
 * (lib/agent/pages.ts). While the bar stays open, the next question goes
 * into the same chat; closing it stops an answer still coming (the run is
 * recorded as cancelled) and the next opening starts a new chat.
 *
 * "Continue", under an answer, moves the chat into the panel on the right,
 * beside the page, which narrows to make room (app/globals.css): the whole
 * chat, and a field for the next question, so a teacher keeps 3-A's
 * register in view while she talks to Rahat. The panel holds the current
 * chat only; it stays open from page to page in that tab, each page reading
 * the chat back (GET <endpoint>/chat, lib/agent/chat-read.ts), and every
 * question tells Rahat the page it was asked on. While it is open, the box
 * and the key go to its field; closing it ends the chat there, as closing
 * the bar does.
 *
 * Pages are opened with a plain navigation, never the router's, because
 * Next.js 15.5 stalls an in-app move on a long page (#252).
 *
 * The same box on the parent side asks the parent endpoint; `ask` names
 * where to send a question and what else the request carries (the school).
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { usePathname } from "next/navigation";
import { LoaderCircle, MessageCircleQuestionMark, PanelRight, X } from "lucide-react";
import { answerBlocks, type Run } from "@/lib/agent/answer-blocks";
import { BAR_WORDS, keyName, MAX_WORDS, opensBar } from "@/lib/agent/bar-words";
import { newTurn, turnsFrom, type ShownChat, type Turn } from "@/lib/agent/chat-turns";
import { readEvents } from "@/lib/agent/wire";

type Ask = { endpoint: string; body: Record<string, string> };

/** After this long with no words, the bar says Rahat is looking. */
const SLOW_MS = 1000;

/**
 * Where the open panel is kept in this tab, so the next page opens it again
 * with the same chat; the mark on the root element gives the page room
 * beside it (app/globals.css, the same 460px as the panel).
 */
const PANEL_KEY = "rahat-panel";
const PANEL_ATTR = "data-rahat-panel";

type KeptPanel = { where: string; chatId: string };

function keptPanel(): KeptPanel | null {
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(PANEL_KEY) ?? "null");
    if (typeof kept !== "object" || kept === null) return null;
    const { where, chatId } = kept as Record<string, unknown>;
    return typeof where === "string" && typeof chatId === "string" ? { where, chatId } : null;
  } catch {
    return null;
  }
}

function keepPanel(kept: KeptPanel | null) {
  try {
    if (kept) window.sessionStorage.setItem(PANEL_KEY, JSON.stringify(kept));
    else window.sessionStorage.removeItem(PANEL_KEY);
  } catch {
    // A tab that keeps nothing still has the panel until the page changes.
  }
}

function isMac(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac/i.test(nav.userAgentData?.platform || nav.platform || nav.userAgent);
}

function Words({ runs }: { runs: Run[] }) {
  return runs.map((r, i) => (r.bold ? <strong key={i} className="font-semibold">{r.text}</strong> : <span key={i}>{r.text}</span>));
}

/** Rahat's answer to one question, in the bar or the panel. */
function AnswerView({ turn, working, onNewChat }: { turn: Turn; working: boolean; onNewChat: (() => void) | null }) {
  return (
    <>
      {answerBlocks(turn.text).map((b, i) =>
        b.type === "p" ? (
          <p key={i}>
            <Words runs={b.runs} />
          </p>
        ) : b.type === "ul" ? (
          <ul key={i} className="flex list-disc flex-col gap-1 pl-6">
            {b.items.map((item, j) => (
              <li key={j}>
                <Words runs={item} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i} className="flex list-decimal flex-col gap-1 pl-6">
            {b.items.map((item, j) => (
              <li key={j}>
                <Words runs={item} />
              </li>
            ))}
          </ol>
        ),
      )}
      {working ? (
        <p className="flex items-center gap-2 text-[15px] text-muted">
          <LoaderCircle size={20} strokeWidth={2} className="animate-spin motion-reduce:animate-none" aria-hidden />
          {BAR_WORDS.working}
        </p>
      ) : null}
      {turn.opening ? <p className="text-[15px] text-muted">{BAR_WORDS.opening(turn.opening)}</p> : null}
      {turn.notice ? <p>{turn.notice}</p> : null}
      {turn.error ? <p>{turn.error}</p> : null}
      {turn.stopped ? <p className="text-[15px] text-muted">{BAR_WORDS.stoppedEarly}</p> : null}
      {turn.needsNewChat && onNewChat ? (
        <div>
          <button
            type="button"
            onClick={onNewChat}
            className="h-11 rounded-lg bg-primary px-4 text-[15px] font-medium text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {BAR_WORDS.askInNewChat}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** The panel on the right, beside the page: the current chat and a field for the next question. */
function Panel({
  turns,
  busy,
  slow,
  note,
  reply,
  setReply,
  input,
  onSend,
  onNewChat,
  onClose,
}: {
  turns: Turn[];
  busy: boolean;
  slow: boolean;
  note: string | null;
  reply: string;
  setReply: (words: string) => void;
  input: RefObject<HTMLInputElement | null>;
  onSend: () => void;
  onNewChat: (words: string) => void;
  onClose: () => void;
}) {
  const ids = useId();
  const log = useRef<HTMLDivElement>(null);
  // The chat follows the newest words unless the person has scrolled up to
  // read an earlier answer.
  const stick = useRef(true);
  useLayoutEffect(() => {
    const el = log.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [turns, slow, note]);

  return (
    <aside aria-label={BAR_WORDS.panel} className="fixed inset-y-0 right-0 z-30 flex w-[460px] flex-col border-l border-border bg-sheet text-text print:hidden">
      <div className="flex shrink-0 items-center border-b border-border py-3 pl-5 pr-3">
        <h2 className="flex-1 font-wordmark text-[22px] font-semibold leading-none">{BAR_WORDS.panel}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={BAR_WORDS.close}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-text transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-primary"
        >
          <X size={20} strokeWidth={2} aria-hidden />
        </button>
      </div>

      <div
        ref={log}
        role="log"
        aria-busy={busy}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 text-[18px] leading-[1.55]"
      >
        {note ? <p>{note}</p> : null}
        {turns.map((turn, i) => {
          const last = i === turns.length - 1;
          return (
            <div key={i} className="flex flex-col gap-4">
              <p className="max-w-[85%] self-end whitespace-pre-wrap rounded-xl bg-primary-tint px-3.5 py-2.5">{turn.words}</p>
              <AnswerView
                turn={turn}
                working={last && busy && slow && turn.text.length === 0 && !turn.opening}
                onNewChat={last && !busy ? () => onNewChat(turn.words) : null}
              />
            </div>
          );
        })}
      </div>

      <form
        className="shrink-0 border-t border-border px-5 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSend();
        }}
      >
        <label htmlFor={`${ids}-reply`} className="sr-only">
          {BAR_WORDS.reply}
        </label>
        <input
          ref={input}
          id={`${ids}-reply`}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          maxLength={MAX_WORDS}
          autoComplete="off"
          enterKeyHint="send"
          placeholder={BAR_WORDS.reply}
          className="h-12 w-full rounded-lg border border-edge bg-bg px-3.5 text-[18px] text-text placeholder:text-muted focus:outline-2 focus:outline-offset-0 focus:outline-primary"
        />
      </form>
    </aside>
  );
}

export default function AskRahat({ ask }: { ask: Ask }) {
  const ids = useId();
  const place = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const barInput = useRef<HTMLInputElement>(null);
  const panelInput = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController | null>(null);
  const chatId = useRef<string | null>(null);
  // The bar closing because its chat moved into the panel, not to end it;
  // and the panel's field taking the keyboard then (but not when the panel
  // opens again on a new page, whose own place keeps it).
  const continuing = useRef(false);
  const focusPanel = useRef(false);
  const [mac, setMac] = useState<boolean | null>(null);
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [inChat, setInChat] = useState(false);
  const [panel, setPanel] = useState(false);
  const panelOpen = useRef(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  // A chat belongs to one school: asking somewhere else (a parent moving to
  // a child at another school) starts a new one.
  const where = JSON.stringify(ask.body);
  const whereNow = useRef(where);
  whereNow.current = where;

  useEffect(() => setMac(isMac()), []);

  const setChat = useCallback((id: string | null) => {
    chatId.current = id;
    setInChat(id !== null);
    if (panelOpen.current) keepPanel(id ? { where: whereNow.current, chatId: id } : null);
  }, []);

  // Stops an answer still coming and forgets the chat: the next question
  // starts a new one.
  const forget = useCallback(() => {
    running.current?.abort();
    running.current = null;
    setChat(null);
    setTurns([]);
    setNote(null);
    setDraft("");
    setReply("");
    setBusy(false);
    setSlow(false);
  }, [setChat]);

  const showPanel = useCallback((on: boolean) => {
    panelOpen.current = on;
    setPanel(on);
    keepPanel(on && chatId.current ? { where: whereNow.current, chatId: chatId.current } : null);
  }, []);

  const closePanel = useCallback(() => {
    forget();
    showPanel(false);
  }, [forget, showPanel]);

  const closeBar = useCallback(() => {
    forget();
    if (dialog.current?.open) dialog.current.close();
  }, [forget]);

  const open = useCallback(() => {
    if (panelOpen.current) {
      panelInput.current?.focus();
      return;
    }
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    barInput.current?.focus();
    barInput.current?.select();
  }, []);

  // "Continue": the chat leaves the bar for the panel, as it is.
  const continueInPanel = useCallback(() => {
    continuing.current = true;
    focusPanel.current = true;
    setDraft("");
    showPanel(true);
    if (dialog.current?.open) dialog.current.close();
  }, [showPanel]);

  useEffect(() => {
    if (!panel || !focusPanel.current) return;
    focusPanel.current = false;
    panelInput.current?.focus();
  }, [panel]);

  // The page narrows beside the open panel, rather than sit under it.
  useLayoutEffect(() => {
    if (!panel) return;
    document.documentElement.setAttribute(PANEL_ATTR, "");
    return () => document.documentElement.removeAttribute(PANEL_ATTR);
  }, [panel]);

  useEffect(() => {
    if (mac === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (!opensBar(e, mac)) return;
      e.preventDefault();
      open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac, open]);

  // Leaving the page by any other way stops the answer too.
  useEffect(() => () => running.current?.abort(), []);

  // The panel this tab kept open on the page before opens again with its
  // chat, read back; a chat of another school, or one that has gone, closes
  // it. Moving to another school without leaving the page ends the chat.
  const seenWhere = useRef<string | null>(null);
  useEffect(() => {
    if (seenWhere.current !== null && seenWhere.current !== where) {
      forget();
      showPanel(false);
    }
    seenWhere.current = where;
    const kept = keptPanel();
    if (!kept) return;
    if (kept.where !== where) {
      keepPanel(null);
      return;
    }
    const controller = new AbortController();
    chatId.current = kept.chatId;
    setInChat(true);
    panelOpen.current = true;
    setPanel(true);
    const query = new URLSearchParams({ ...(JSON.parse(where) as Record<string, string>), chatId: kept.chatId });
    void (async () => {
      try {
        const res = await fetch(`${ask.endpoint}/chat?${query.toString()}`, { signal: controller.signal, cache: "no-store" });
        const said = (await res.json().catch(() => null)) as { ok?: boolean; chat?: ShownChat; error?: unknown } | null;
        if (controller.signal.aborted) return;
        if (res.status === 404) {
          forget();
          showPanel(false);
          return;
        }
        if (!res.ok || !said?.ok || !said.chat) {
          setNote(typeof said?.error === "string" ? said.error : BAR_WORDS.unreachable);
          return;
        }
        // A question asked while the chat was being read keeps its place.
        const read = turnsFrom(said.chat.messages);
        setTurns((now) => [...read, ...now]);
      } catch {
        if (!controller.signal.aborted) setNote(BAR_WORDS.unreachable);
      }
    })();
    return () => controller.abort();
  }, [where, ask.endpoint, forget, showPanel]);

  async function send(words: string, { newChat = false } = {}) {
    const question = words.trim();
    if (question.length === 0 || busy) return;
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    if (newChat) setChat(null);
    // The bar shows only the turn being asked; the panel keeps the chat, and
    // a new chat in it starts clean.
    const update = (change: Partial<Turn> | ((t: Turn) => Partial<Turn>)) =>
      setTurns((all) => {
        const last = all.at(-1);
        if (!last) return all;
        return [...all.slice(0, -1), { ...last, ...(typeof change === "function" ? change(last) : change) }];
      });
    setTurns((all) => (newChat ? [newTurn(question)] : [...all, newTurn(question)]));
    if (newChat) setNote(null);
    setBusy(true);
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    try {
      const res = await fetch(ask.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...ask.body, words: question, chatId: chatId.current, place, requestKey: crypto.randomUUID() }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const said = (await res.json().catch(() => null)) as { error?: unknown } | null;
        update({ error: typeof said?.error === "string" ? said.error : BAR_WORDS.unreachable });
        return;
      }
      for await (const event of readEvents(res.body)) {
        if (event.type === "go") {
          update({ opening: event.title });
          window.location.assign(event.href);
          return;
        }
        if (event.type === "start") setChat(event.chatId);
        else if (event.type === "text") update((t) => ({ text: t.text + event.text }));
        else if (event.type === "end") update({ notice: event.notice });
        else if (event.type === "refused") {
          if (event.reason === "no_chat") setChat(null);
          update({ error: BAR_WORDS.refused[event.reason], needsNewChat: event.reason === "new_chat" });
        }
      }
    } catch {
      if (!controller.signal.aborted) update({ error: BAR_WORDS.unreachable });
    } finally {
      window.clearTimeout(timer);
      if (running.current === controller) {
        running.current = null;
        setBusy(false);
        setSlow(false);
        if (panelOpen.current) panelInput.current?.focus();
        else barInput.current?.select();
      }
    }
  }

  const answer = turns.at(-1) ?? null;
  const waiting = busy && answer !== null && answer.text.length === 0 && !answer.opening;

  return (
    <>
      <div className="flex h-20 items-center justify-center border-b border-border px-12 print:hidden">
        <button
          type="button"
          onClick={open}
          aria-haspopup={panel ? undefined : "dialog"}
          aria-keyshortcuts={mac === null ? undefined : mac ? "Meta+K" : "Control+K"}
          className="flex h-[52px] w-full max-w-[760px] items-center gap-3 rounded-xl border-2 border-primary bg-sheet px-4 text-left shadow-[0_2px_10px_rgba(179,58,90,0.16)] transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <MessageCircleQuestionMark size={22} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[18px] text-muted">{BAR_WORDS.box}</span>
          <span className="min-w-[3.25rem] shrink-0 rounded-md border border-border bg-sheet px-1.5 py-0.5 text-center text-[15px] text-muted" aria-hidden>
            {mac === null ? " " : keyName(mac)}
          </span>
        </button>
      </div>

      <dialog
        ref={dialog}
        aria-label={BAR_WORDS.label}
        onCancel={(e) => {
          e.preventDefault();
          closeBar();
        }}
        onClose={() => {
          if (continuing.current) continuing.current = false;
          else forget();
        }}
        onClick={(e) => {
          if (e.target === dialog.current) closeBar();
        }}
        className="mx-auto mb-auto mt-16 max-h-[calc(100dvh-8rem)] w-[min(800px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-bg p-0 text-text shadow-[0_12px_32px_rgba(42,21,24,0.14)] backdrop:bg-text/30"
      >
        <div className="flex max-h-[calc(100dvh-8rem)] flex-col">
          <form
            className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            <MessageCircleQuestionMark size={22} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
            <label htmlFor={`${ids}-ask`} className="sr-only">
              {BAR_WORDS.label}
            </label>
            <input
              ref={barInput}
              id={`${ids}-ask`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_WORDS}
              autoComplete="off"
              enterKeyHint="send"
              placeholder={BAR_WORDS.box}
              className="h-11 min-w-0 flex-1 bg-transparent text-[18px] text-text placeholder:text-muted focus:outline-none"
            />
            <button
              type="button"
              onClick={closeBar}
              aria-label={BAR_WORDS.close}
              className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[15px] text-muted transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-primary"
            >
              Esc
            </button>
          </form>

          {answer && !panel ? (
            <div aria-live="polite" aria-busy={busy} className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-5 pt-4 text-[18px] leading-[1.55]">
              <AnswerView turn={answer} working={waiting && slow} onNewChat={busy ? null : () => void send(answer.words, { newChat: true })} />
              {inChat && !busy ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={continueInPanel}
                    className="flex h-11 items-center gap-2 rounded-lg border border-edge bg-bg px-4 text-[15px] font-medium text-text transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <PanelRight size={20} strokeWidth={2} aria-hidden />
                    {BAR_WORDS.continue}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </dialog>

      {panel ? (
        <Panel
          turns={turns}
          busy={busy}
          slow={slow}
          note={note}
          reply={reply}
          setReply={setReply}
          input={panelInput}
          onSend={() => {
            const words = reply;
            if (words.trim().length === 0 || busy) return;
            setReply("");
            void send(words);
          }}
          onNewChat={(words) => void send(words, { newChat: true })}
          onClose={closePanel}
        />
      ) : null}
    </>
  );
}
