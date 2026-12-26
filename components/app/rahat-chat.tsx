"use client";

/**
 * A chat with Rahat in the browser, shared by the bar and the panel
 * (./AskRahat.tsx) and the Your chats page (./YourChats.tsx): asking a
 * question and reading the answer as it streams back (lib/agent/wire.ts),
 * and drawing a chat's turns (lib/agent/chat-turns.ts). Each place keeps its
 * own chat; this holds what they do the same way.
 *
 * A question goes to the endpoint with what the place adds (the school),
 * the chat it continues, the page it was asked on, and a fresh request key,
 * so a retried request starts one run. A card Rahat proposes arrives with
 * its words and is drawn under them (./rahat-card.tsx), decided where the
 * place's CardsContext says; once that answer ends, the page's server part
 * is read again (./use-refresh-page.ts), so the card's item joins "Waiting
 * for you" and the bell's count at once. A question Rahat answers by opening
 * a page opens it with a plain navigation, never the router's, because
 * Next.js 15.5 stalls an in-app move on a long page (#252); so do the buttons
 * under an answer that open one of the person's own pages ("Notice:
 * Trip forms"), which a read made (lib/agent/tools/shape.ts, PageLink).
 * While Rahat reads, the line under its words says what it is doing
 * ("Reading 4-A's register for today…"), until its next words come: Rahat's
 * own line for each lookup (lib/agent/doing.ts), the owner's pick of 7
 * November 2026, in English whatever the question's language. On a
 * document's page while the person edits it, the page saves first and holds
 * its words still until the answer ends, and shows Rahat's change when it
 * made one (lib/documents/rahat-writes.ts).
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { answerBlocks, type Run } from "@/lib/agent/answer-blocks";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { newTurn, staysOnPage, type Turn } from "@/lib/agent/chat-turns";
import { pageAddress } from "@/lib/agent/page-address";
import { readEvents } from "@/lib/agent/wire";
import { holdPageForRahat, PAGE_CHANGING_TOOLS, releasePageAfterRahat } from "@/lib/documents/rahat-writes";
import { CardView } from "./rahat-card";
import { useRefreshPage } from "./use-refresh-page";

/** After this long with no words, Rahat is shown looking. */
const SLOW_MS = 1000;

/**
 * One chat's state and its asking. `onChat` hears each change of chat (a
 * new one started, or forgotten); `send` answers true once the answer has
 * ended, and false when another question or `forget` overtook it.
 */
export function useRahatChat(endpoint: string, onChat?: (chatId: string | null) => void) {
  const place = usePathname();
  const refresh = useRefreshPage();
  const running = useRef<AbortController | null>(null);
  const chatId = useRef<string | null>(null);
  const busyNow = useRef(false);
  // The request Rahat last answered with "Which Section?": it keeps no record of it, so the next question carries it (#1583).
  const askedAbout = useRef<string | null>(null);
  const heard = useRef(onChat);
  heard.current = onChat;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [inChat, setInChat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  const setChat = useCallback((id: string | null) => {
    chatId.current = id;
    setInChat(id !== null);
    heard.current?.(id);
  }, []);

  // Stops an answer still coming and forgets the chat: the next question
  // starts a new one.
  const forget = useCallback(() => {
    running.current?.abort();
    running.current = null;
    busyNow.current = false;
    askedAbout.current = null;
    setChat(null);
    setTurns([]);
    setBusy(false);
    setSlow(false);
  }, [setChat]);

  // Leaving the page by any other way stops the answer too (the run is
  // recorded as cancelled).
  useEffect(() => () => running.current?.abort(), []);

  async function send(words: string, body: Record<string, string>): Promise<boolean> {
    const question = words.trim();
    if (question.length === 0 || busyNow.current) return false;
    const controller = new AbortController();
    running.current = controller;
    busyNow.current = true;
    // Kept until an answer begins, so a reply that did not get through still carries it when sent again (#1583).
    const after = askedAbout.current;
    const update = (change: Partial<Turn> | ((t: Turn) => Partial<Turn>)) =>
      setTurns((all) => {
        const last = all.at(-1);
        if (!last) return all;
        return [...all.slice(0, -1), { ...last, ...(typeof change === "function" ? change(last) : change) }];
      });
    setTurns((all) => [...all, newTurn(question)]);
    setBusy(true);
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    let proposed = false;
    // A document being edited on this page saves first and holds still while Rahat answers (rahat-writes.ts).
    let changedPage = false;
    try {
      // A page that could not save what was typed: not asked, so it is not lost under Rahat's change.
      if (!(await holdPageForRahat())) {
        update({ error: BAR_WORDS.pageNotSaved });
        return true;
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // With the Section a page names after "?" (Your Class), read as the question goes (page-address.ts).
        body: JSON.stringify({ ...body, words: question, chatId: chatId.current, place: pageAddress(place, window.location.search), requestKey: crypto.randomUUID(), ...(after ? { after } : {}) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const said = (await res.json().catch(() => null)) as { error?: unknown } | null;
        update({ error: typeof said?.error === "string" ? said.error : BAR_WORDS.unreachable });
        return true;
      }
      let begun = false;
      for await (const event of readEvents(res.body)) {
        // An answer has begun, so the request it carried is spent; words Rahat refused unread, or a fault on the
        // server before any answer began (its one line, lib/agent/wire.ts), leave it for the next try.
        if (!begun && event.type !== "refused" && !(event.type === "end" && event.outcome === "failed")) {
          begun = true;
          askedAbout.current = null;
        }
        if (event.type === "go") {
          update({ opening: event.title });
          window.location.assign(event.href);
          return true;
        }
        // Rahat's own "Which Section?", with a button to each register; a reply that names one opens it.
        // Asked again for a reply that named several, it still answers the request it first asked about.
        if (event.type === "choice") {
          update({ text: event.ask, links: event.links });
          askedAbout.current = event.about ?? question;
          continue;
        }
        if (event.type === "start") setChat(event.chatId);
        else if (event.type === "text") update((t) => ({ text: t.text + event.text, doing: null }));
        // What Rahat is doing while it reads: its own line for the lookup (doing.ts).
        else if (event.type === "doing") update({ doing: event.line });
        else if (event.type === "card") {
          proposed = true;
          if (event.card.state === "done" && PAGE_CHANGING_TOOLS.has(event.card.tool)) changedPage = true;
          update((t) => ({ cards: [...t.cards, event.card], doing: null }));
        } else if (event.type === "link") update((t) => ({ links: [...t.links, event.link] }));
        else if (event.type === "end") update({ notice: event.notice, doing: null });
        else if (event.type === "refused") {
          if (event.reason === "no_chat") setChat(null);
          update({ error: BAR_WORDS.refused[event.reason], doing: null });
        }
      }
      return true;
    } catch {
      if (!controller.signal.aborted) update({ error: BAR_WORDS.unreachable });
      return !controller.signal.aborted;
    } finally {
      window.clearTimeout(timer);
      releasePageAfterRahat(changedPage);
      if (running.current === controller) {
        // An answer that broke off leaves no line saying Rahat is still reading.
        update({ doing: null });
        running.current = null;
        busyNow.current = false;
        setBusy(false);
        setSlow(false);
      }
      if (proposed) refresh();
    }
  }

  // Another chat opened from outside (Your chats, the panel kept across pages): a "Which Section?" asked in this one is not answered there.
  const openChat = useCallback(
    (id: string | null) => {
      askedAbout.current = null;
      setChat(id);
    },
    [setChat],
  );

  return { turns, setTurns, inChat, chatId, setChat: openChat, busy, slow, forget, send };
}

function Words({ runs }: { runs: Run[] }) {
  return runs.map((r, i) => (r.bold ? <strong key={i} className="font-semibold">{r.text}</strong> : <span key={i}>{r.text}</span>));
}

/**
 * Rahat's answer to one question: its words as paragraphs and lists, and the
 * lines that go with them. `onStay` hears a plain press on a button that
 * only moves to a spot on the page it was asked on (the bar closes then, so
 * the spot is not left under it); a press that opens a new tab leaves it be.
 */
export function AnswerView({ turn, working, onStay }: { turn: Turn; working: boolean; onStay?: () => void }) {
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
      {turn.cards.map((card) => (
        <CardView key={`${card.id}:${card.state}:${card.change?.undo ?? ""}`} card={card} />
      ))}
      {turn.links.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {turn.links.map((link) => (
            // A plain link, so the page opens with a full navigation (#252).
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => {
                if (!onStay || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                if (staysOnPage(link.href, window.location.href)) onStay();
              }}
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-edge bg-bg px-4 text-[15px] font-medium text-text transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {link.title}
              <ArrowRight size={18} strokeWidth={2} aria-hidden />
            </a>
          ))}
        </div>
      ) : null}
      {turn.doing || working ? (
        <p className="flex items-center gap-2 text-[15px] text-muted">
          <LoaderCircle size={20} strokeWidth={2} className="animate-spin motion-reduce:animate-none" aria-hidden />
          {turn.doing ?? BAR_WORDS.working}
        </p>
      ) : null}
      {turn.opening ? <p className="text-[15px] text-muted">{BAR_WORDS.opening(turn.opening)}</p> : null}
      {turn.notice ? <p>{turn.notice}</p> : null}
      {turn.error ? <p>{turn.error}</p> : null}
      {turn.stopped ? <p className="text-[15px] text-muted">{BAR_WORDS.stoppedEarly}</p> : null}
    </>
  );
}

/**
 * A whole chat, question by question, as the panel and the Your chats page
 * show it: each question on the right in a wine-tint bubble, Rahat's answer
 * under it. It follows the newest words unless the person has scrolled up to
 * read an earlier answer. A screen reader hears what is added (a log).
 */
export function ChatLog({
  turns,
  busy,
  slow,
  className,
  children,
}: {
  turns: Turn[];
  busy: boolean;
  slow: boolean;
  className: string;
  children?: React.ReactNode;
}) {
  const log = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useLayoutEffect(() => {
    const el = log.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [turns, slow, children]);

  return (
    <div
      ref={log}
      role="log"
      aria-busy={busy}
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className={`flex min-h-0 flex-col gap-4 overflow-y-auto text-[18px] leading-[1.55] ${className}`}
    >
      {children}
      {turns.map((turn, i) => {
        const last = i === turns.length - 1;
        return (
          <div key={i} className="flex flex-col gap-4">
            <p className="max-w-[85%] self-end whitespace-pre-wrap rounded-xl bg-primary-tint px-3.5 py-2.5">{turn.words}</p>
            <AnswerView turn={turn} working={last && busy && slow && turn.text.length === 0 && !turn.opening} />
          </div>
        );
      })}
    </div>
  );
}
