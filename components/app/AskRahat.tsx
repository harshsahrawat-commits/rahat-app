"use client";

/**
 * The Ask Rahat box across the top of every page, and the bar it opens (the
 * owner's answer 7 b, 3 November 2026; the agent plan, "Where the person
 * meets it"; pull request 5 of the Rahat bar). A wide box with a wine border
 * reads "Ask Rahat about your classes, your children or the school"; a
 * click, or ⌘K on a Mac and Ctrl+K elsewhere, opens the bar in place over a
 * lightly dimmed page. There is no "Ask Rahat" row in the side menu.
 *
 * The bar is a modal dialog, so the keyboard stays inside it and Esc closes
 * it; a press on the dimmed page closes it too, and nothing stays on the
 * page. Rahat's answer streams in under the question (lib/agent/wire.ts),
 * drawn as paragraphs and lists only (lib/agent/answer-blocks.ts). A
 * question Rahat answers by opening a page opens it, with no model run
 * (lib/agent/pages.ts). While the bar stays open, the next question goes
 * into the same chat; closing it stops an answer still coming (the run is
 * recorded as cancelled) and the next opening starts a new chat. The panel
 * beside the page, with "Continue", is the next pull request.
 *
 * The page is opened with a plain navigation, never the router's, because
 * Next.js 15.5 stalls an in-app move on a long page (#252).
 *
 * The same box on the parent side asks the parent endpoint; `ask` names
 * where to send a question and what else the request carries (the school).
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LoaderCircle, MessageCircleQuestionMark } from "lucide-react";
import { answerBlocks, type Run } from "@/lib/agent/answer-blocks";
import { BAR_WORDS, keyName, MAX_WORDS, opensBar } from "@/lib/agent/bar-words";
import { readEvents } from "@/lib/agent/wire";

type Answer = {
  words: string;
  text: string;
  /** The line Rahat shows in place of, or after, its words. */
  notice: string | null;
  /** Why the question went unanswered, in words. */
  error: string | null;
  /** The question needs a new chat: the bar offers "Ask in a new chat". */
  needsNewChat: boolean;
  /** The page Rahat is opening. */
  opening: string | null;
};

/** After this long with no words, the bar says Rahat is looking. */
const SLOW_MS = 1000;

function isMac(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac/i.test(nav.userAgentData?.platform || nav.platform || nav.userAgent);
}

function Words({ runs }: { runs: Run[] }) {
  return runs.map((r, i) => (r.bold ? <strong key={i} className="font-semibold">{r.text}</strong> : <span key={i}>{r.text}</span>));
}

export default function AskRahat({ ask }: { ask: { endpoint: string; body: Record<string, string> } }) {
  const ids = useId();
  const place = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController | null>(null);
  const chatId = useRef<string | null>(null);
  const [mac, setMac] = useState<boolean | null>(null);
  const [draft, setDraft] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => setMac(isMac()), []);

  const open = useCallback(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    input.current?.focus();
    input.current?.select();
  }, []);

  // Closing stops an answer still coming and forgets the chat: the next
  // opening starts a new one.
  const close = useCallback(() => {
    running.current?.abort();
    running.current = null;
    chatId.current = null;
    setAnswer(null);
    setDraft("");
    setBusy(false);
    setSlow(false);
    if (dialog.current?.open) dialog.current.close();
  }, []);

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

  // A chat belongs to one school: asking somewhere else (a parent moving to
  // a child at another school) starts a new one.
  const where = JSON.stringify(ask.body);
  useEffect(() => {
    chatId.current = null;
  }, [where]);

  async function send(words: string, { newChat = false } = {}) {
    const question = words.trim();
    if (question.length === 0 || busy) return;
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    if (newChat) chatId.current = null;
    const update = (change: Partial<Answer>) => setAnswer((a) => (a ? { ...a, ...change } : a));
    setAnswer({ words: question, text: "", notice: null, error: null, needsNewChat: false, opening: null });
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
        if (event.type === "start") chatId.current = event.chatId;
        else if (event.type === "text") setAnswer((a) => (a ? { ...a, text: a.text + event.text } : a));
        else if (event.type === "end") update({ notice: event.notice });
        else if (event.type === "refused") {
          if (event.reason === "no_chat") chatId.current = null;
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
        input.current?.select();
      }
    }
  }

  const blocks = answer ? answerBlocks(answer.text) : [];
  const waiting = busy && answer !== null && answer.text.length === 0 && !answer.opening;

  return (
    <>
      <div className="flex h-20 items-center justify-center border-b border-border px-12 print:hidden">
        <button
          type="button"
          onClick={open}
          aria-haspopup="dialog"
          aria-keyshortcuts={mac === null ? undefined : mac ? "Meta+K" : "Control+K"}
          className="flex h-[52px] w-full max-w-[760px] items-center gap-3 rounded-xl border-2 border-primary bg-sheet px-4 text-left shadow-[0_2px_10px_rgba(179,58,90,0.16)] transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <MessageCircleQuestionMark size={22} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[18px] text-muted">{BAR_WORDS.box}</span>
          <span className="min-w-[3.25rem] shrink-0 rounded-md border border-border bg-sheet px-1.5 py-0.5 text-center text-[15px] text-muted" aria-hidden>
            {mac === null ? " " : keyName(mac)}
          </span>
        </button>
      </div>

      <dialog
        ref={dialog}
        aria-label={BAR_WORDS.label}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClose={close}
        onClick={(e) => {
          if (e.target === dialog.current) close();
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
              ref={input}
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
              onClick={close}
              aria-label={BAR_WORDS.close}
              className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[15px] text-muted transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-primary"
            >
              Esc
            </button>
          </form>

          {answer ? (
            <div aria-live="polite" aria-busy={busy} className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-5 pt-4 text-[18px] leading-[1.55]">
              {blocks.map((b, i) =>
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
              {waiting && slow ? (
                <p className="flex items-center gap-2 text-[15px] text-muted">
                  <LoaderCircle size={20} strokeWidth={2} className="animate-spin motion-reduce:animate-none" aria-hidden />
                  {BAR_WORDS.working}
                </p>
              ) : null}
              {answer.opening ? <p className="text-[15px] text-muted">{BAR_WORDS.opening(answer.opening)}</p> : null}
              {answer.notice ? <p>{answer.notice}</p> : null}
              {answer.error ? <p>{answer.error}</p> : null}
              {answer.needsNewChat ? (
                <div>
                  <button
                    type="button"
                    onClick={() => void send(answer.words, { newChat: true })}
                    className="h-11 rounded-lg bg-primary px-4 text-[15px] font-medium text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {BAR_WORDS.askInNewChat}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </dialog>
    </>
  );
}
