"use client";

/**
 * The Ask Rahat box across the top of every page, the bar it opens, and the
 * panel beside the page (the owner's answers 7 b and 8, 3 and 4 November
 * 2026; docs/rahat-bar.md, section 2; pull requests 5 and 6
 * of the Rahat bar). A wide box with a wine border reads "Ask Rahat about
 * your classes, your children or the school" (a parent's, `box`, "Ask Rahat
 * about your children or the school"); a click, or ⌘K on a Mac and Ctrl+K
 * elsewhere, opens the bar in place over a lightly dimmed page. There is no
 * "Ask Rahat" row in the side menu.
 *
 * The bar is a modal dialog, so the keyboard stays inside it and Esc closes
 * it; a press on the dimmed page closes it too, and nothing stays on the
 * page. Rahat's answer streams in under the question (lib/agent/wire.ts),
 * drawn as paragraphs and lists only (lib/agent/answer-blocks.ts). A
 * question Rahat answers by opening a page opens it, with no model run
 * (lib/agent/pages.ts). A button under an answer that only moves to a spot
 * on this page closes the bar, so the spot is not left under it. While the
 * bar stays open, the next question goes
 * into the same chat; closing it stops an answer still coming (the run is
 * recorded as cancelled) and the next opening starts a new chat.
 *
 * "Continue in panel", under an answer, moves the chat into the
 * panel on the right, beside the page, which narrows to make room
 * (app/globals.css; on the Your chats page, "Continue here"): the whole
 * chat, and a field for the next question, so a teacher keeps 3-A's
 * register in view while she talks to Rahat. The panel holds the current
 * chat only; it stays open from page to page in that tab, each page reading
 * the chat back (GET <endpoint>/chat, lib/agent/chat-read.ts), and every
 * question tells Rahat the page it was asked on. While it is open, the box
 * and the key go to its field; closing it ends the chat there, as closing
 * the bar does.
 *
 * Asking and drawing a chat are shared with the Your chats page
 * (./rahat-chat.tsx). Pages are opened with a plain navigation, never the
 * router's, because Next.js 15.5 stalls an in-app move on a long page
 * (#252).
 *
 * The same box on the parent side asks the parent endpoint; `ask` names
 * where to send a question and what else the request carries (the school),
 * and `chats` the side's Your chats page. The cards Rahat proposes in an
 * answer are decided at the same endpoint (POST <endpoint>/card and /undo,
 * ./rahat-card.tsx); on the parent side, a note for their own diary.
 *
 * SPEAKING (the voice plan's V4; docs/voice.md, "Speak in the bar"). Where
 * the server can hear (`voice`, given only when Sarvam's key is set), a
 * microphone sits beside the box and in the bar, and holding ⌘K or Ctrl+K
 * listens for as long as the key is held: a quick press still opens the bar
 * to type. What the person says is written down by the Speak control
 * (components/speech/useSpeak.ts) and added to the field (the bar's, or the
 * panel's while it is open) for them to check; nothing is asked until they
 * send it, and Rahat never answers aloud (the owner's answer 2a). Closing the
 * bar stops listening and drops words still on their way.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { usePathname } from "next/navigation";
import { Mic, MessageCircleQuestionMark, MessagesSquare, PanelRight, Square, X } from "lucide-react";
import { SPEAK_BUTTON_WORDS } from "@/components/speech/SpeakButton";
import { useSpeak, type SpeakState } from "@/components/speech/useSpeak";
import { addSpoken, BAR_VOICE_WORDS, BAR_WORDS, CHATS_WORDS, endsHold, HOLD_TO_SPEAK_MS, keyName, MAC_REPEAT_GAP_MS, MAX_WORDS, opensBar } from "@/lib/agent/bar-words";
import type { SpeechSide } from "@/lib/speech/hear";
import { turnsFrom, type ShownChat, type Turn } from "@/lib/agent/chat-turns";
import { CardsContext } from "./rahat-card";
import { AnswerView, ChatLog, useRahatChat } from "./rahat-chat";
import { hearWords, keepHeard, spokenQuestion } from "./spoken-words";
import { RAHAT_PANEL_ATTR } from "./wide-page";

type Ask = { endpoint: string; body: Record<string, string> };

/** Where the speech route checks the person belongs, when this server can hear; null when it cannot. */
export type BarVoice = { schoolId: string; side: SpeechSide } | null;

/** The bar sends Sarvam no names of its own: "Rahat" is always among them (lib/speech/sarvam.ts). */
const NO_NAMES: readonly string[] = [];

/**
 * Where the open panel is kept in this tab, so the next page opens it again
 * with the same chat; the mark on the root element gives the page room
 * beside it (app/globals.css, the same width as the panel: 400px on a
 * screen under 1600px wide, so a 1440px laptop keeps about 760px for the
 * page, and 460px from 1600px, #555).
 */
const PANEL_KEY = "rahat-panel";
const PANEL_ATTR = RAHAT_PANEL_ATTR;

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

/** The panel on the right, beside the page: the current chat, a field for the next question, and Your chats. */
function Panel({
  turns,
  busy,
  slow,
  note,
  reply,
  setReply,
  input,
  chatsHref,
  onSend,
  onClose,
  voice,
}: {
  turns: Turn[];
  busy: boolean;
  slow: boolean;
  note: string | null;
  reply: string;
  setReply: (words: string) => void;
  input: RefObject<HTMLInputElement | null>;
  chatsHref: string;
  onSend: () => void;
  onClose: () => void;
  /** The microphone and what it is doing, when this server can hear. */
  voice: ReactNode;
}) {
  const ids = useId();
  return (
    <aside aria-label={BAR_WORDS.panel} className="fixed inset-y-0 right-0 z-30 flex w-[400px] min-[1600px]:w-[460px] flex-col border-l border-border bg-sheet text-text print:hidden">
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

      <ChatLog turns={turns} busy={busy} slow={slow} className="flex-1 px-5 py-5">
        {note ? <p>{note}</p> : null}
      </ChatLog>

      <div className="flex shrink-0 flex-col gap-3 border-t border-border px-5 py-4">
        {voice}
        <form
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
        <a href={chatsHref} className="flex min-h-11 items-center gap-2 self-start rounded-lg text-[15px] font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary">
          <MessagesSquare size={20} strokeWidth={2} aria-hidden />
          {CHATS_WORDS.open}
        </a>
      </div>
    </aside>
  );
}

/** The microphone button: listens, or stops listening. */
function MicButton({ state, onPress, className }: { state: SpeakState; onPress: () => void; className: string }) {
  const on = state !== "off";
  return (
    <button
      type="button"
      onClick={onPress}
      aria-pressed={on}
      aria-label={on ? SPEAK_BUTTON_WORDS.stop : BAR_VOICE_WORDS.speak}
      title={on ? SPEAK_BUTTON_WORDS.stop : BAR_VOICE_WORDS.speak}
      className={`flex shrink-0 items-center justify-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
        on ? "bg-primary text-on-primary hover:bg-primary-hover" : "text-primary hover:bg-text/[0.06]"
      } ${className}`}
    >
      {on ? <Square size={18} strokeWidth={2} aria-hidden /> : <Mic size={22} strokeWidth={2} aria-hidden />}
    </button>
  );
}

/** What the microphone is doing, under the field its words go to; nothing when it is off and all words are in. */
function VoiceLine({ state, held, writing, problem, keyLabel }: { state: SpeakState; held: boolean; writing: boolean; problem: string | null; keyLabel: string }) {
  const line = state === "on" ? (held ? BAR_VOICE_WORDS.holding(keyLabel) : BAR_VOICE_WORDS.listening) : state === "starting" ? SPEAK_BUTTON_WORDS.startingLine : writing ? BAR_VOICE_WORDS.writing : null;
  if (!line && !problem) return null;
  return (
    <div className="flex flex-col gap-1">
      {line ? (
        <p role="status" className="flex items-center gap-2 text-[15px] text-muted">
          {state === "on" ? <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-primary" /> : null}
          {line}
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

export default function AskRahat({ ask, chats, box = BAR_WORDS.box, voice = null }: { ask: Ask; chats: string; box?: string; voice?: BarVoice }) {
  const ids = useId();
  const pathname = usePathname();
  // On the Your chats page the chat is the page itself, at its full size.
  const onChatsPage = pathname === chats;
  const dialog = useRef<HTMLDialogElement>(null);
  const barInput = useRef<HTMLInputElement>(null);
  const panelInput = useRef<HTMLInputElement>(null);
  // The bar closing because its chat moved into the panel, not to end it;
  // and the panel's field taking the keyboard then (but not when the panel
  // opens again on a new page, whose own place keeps it).
  const continuing = useRef(false);
  const focusPanel = useRef(false);
  const [mac, setMac] = useState<boolean | null>(null);
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState("");
  const [panel, setPanel] = useState(false);
  const panelOpen = useRef(false);
  const [note, setNote] = useState<string | null>(null);

  // Speaking: the words go to the field in front of the person, the panel's
  // while it is open. Closing the bar cancels (forget, below), which drops
  // words still on their way, so they never fill a field the person has left.
  // When the first words of a listening come back and the bar's field still
  // holds the last question asked, exactly as it went (left there selected,
  // so typing replaces it), they take its place, as typing would; words typed
  // into the field meanwhile keep it. The question counts from the moment it
  // goes, not once its answer has come, and the field's selection is not
  // looked at, since it moves while words are on their way. Once the field
  // is full, more words are not for it, so talk in the room stops the
  // listening after its quiet minute instead of running on.
  const voiceOn = voice !== null;
  // The last question's words, from the moment it goes (kept below as the chat's turns change).
  const lastAsked = useRef<string | null>(null);
  // No words of this listening have come back yet.
  const firstWords = useRef(false);
  // The words that came back from listening and are still in a box: a question holding one is spoken, so the speech
  // service chose how its names are spelled (#1550; spoken-words.ts).
  const heardWords = useRef<Set<string>>(new Set());
  const onWords = useCallback((words: string) => {
    heardWords.current = hearWords(heardWords.current, words);
    const field = panelOpen.current ? panelInput.current : barInput.current;
    const first = firstWords.current;
    firstWords.current = false;
    const asked = lastAsked.current;
    const replace = first && !panelOpen.current && asked !== null && asked !== "" && (field?.value.trim() ?? "") === asked;
    const put = (now: string) => addSpoken(now, words, MAX_WORDS, replace);
    if (panelOpen.current) setReply(put);
    else setDraft(put);
    return (replace ? 0 : (field?.value.length ?? 0)) + words.trim().length < MAX_WORDS;
  }, []);
  const speak = useSpeak({ schoolId: voice?.schoolId ?? "", side: voice?.side ?? "staff", names: NO_NAMES, onWords });
  // Once neither box holds a word heard (emptied, or typed over), what comes next is typed.
  useEffect(() => {
    heardWords.current = keepHeard(heardWords.current, [draft, reply]);
  }, [draft, reply]);
  const { start: startSpeaking, stop: stopSpeaking, cancel: cancelSpeaking, clearProblem } = speak;
  const speakState = useRef<SpeakState>("off");
  speakState.current = speak.state;
  // A hold of the bar's key: the wait before listening, and whether it is listening.
  const holdWait = useRef<number | null>(null);
  const holding = useRef(false);
  // On a Mac: when K last repeated, whether the wait is over and the hold
  // waits for K to repeat, and the check that K still repeats.
  const lastRepeat = useRef(0);
  const awaitingRepeat = useRef(false);
  const repeatWatch = useRef<number | null>(null);
  // A hold just ended with K still down (Ctrl let go first): its repeats are not typing.
  const swallowK = useRef(false);
  const [held, setHeld] = useState(false);
  // Said when a hold ended while the browser was still opening the microphone (first use asks for it).
  const [holdNote, setHoldNote] = useState<string | null>(null);

  const listen = useCallback(() => {
    setHoldNote(null);
    firstWords.current = true;
    void startSpeaking();
  }, [startSpeaking]);

  /** Ends a hold of the bar's key: no wait left, and no listening for it. */
  const dropHold = useCallback(() => {
    if (holdWait.current !== null) window.clearTimeout(holdWait.current);
    holdWait.current = null;
    if (repeatWatch.current !== null) window.clearInterval(repeatWatch.current);
    repeatWatch.current = null;
    awaitingRepeat.current = false;
    lastRepeat.current = 0;
    holding.current = false;
    setHeld(false);
  }, []);

  // A chat belongs to one school: asking somewhere else (a parent moving to
  // a child at another school) starts a new one.
  const where = JSON.stringify(ask.body);
  const whereNow = useRef(where);
  whereNow.current = where;

  // The open panel's chat is kept for the next page as it changes.
  const chat = useRahatChat(ask.endpoint, (id) => {
    if (panelOpen.current) keepPanel(id ? { where: whereNow.current, chatId: id } : null);
  });
  const { turns, setTurns, inChat, chatId, setChat, busy, slow } = chat;
  lastAsked.current = turns.at(-1)?.words.trim() ?? null;
  const forgetChat = chat.forget;

  useEffect(() => setMac(isMac()), []);

  // Stops an answer still coming and forgets the chat: the next question
  // starts a new one.
  const forget = useCallback(() => {
    forgetChat();
    setNote(null);
    setDraft("");
    setReply("");
    dropHold();
    cancelSpeaking();
    clearProblem();
    setHoldNote(null);
  }, [forgetChat, cancelSpeaking, clearProblem, dropHold]);

  const showPanel = useCallback(
    (on: boolean) => {
      panelOpen.current = on;
      setPanel(on);
      keepPanel(on && chatId.current ? { where: whereNow.current, chatId: chatId.current } : null);
    },
    [chatId],
  );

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

  // "Continue": the chat leaves the bar for the panel, as it is; on the
  // Your chats page, for the page.
  const continueInPanel = useCallback(() => {
    if (onChatsPage && chatId.current) {
      window.location.assign(`${chats}?chat=${encodeURIComponent(chatId.current)}`);
      return;
    }
    continuing.current = true;
    focusPanel.current = true;
    setDraft("");
    showPanel(true);
    if (dialog.current?.open) dialog.current.close();
  }, [onChatsPage, chats, chatId, showPanel]);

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

  // A press of the key opens the bar; held on where the server can hear, it
  // listens until the key is let go, and the words wait in the field. A Mac
  // sends no K let go while ⌘ is down, but a held K repeats: there the hold
  // starts once K repeats (a quick ⌘K with ⌘ held longer is a press), and
  // lasts until ⌘ is let go or K stops repeating. Any other key during the
  // wait (⌘V to paste) means typing, not a hold.
  useEffect(() => {
    if (mac === null) return;
    const beginHold = () => {
      awaitingRepeat.current = false;
      // The bar was closed during the wait: nothing to listen for.
      if (!dialog.current?.open && !panelOpen.current) return;
      holding.current = true;
      setHeld(true);
      listen();
      if (mac) {
        repeatWatch.current = window.setInterval(() => {
          if (Date.now() - lastRepeat.current > MAC_REPEAT_GAP_MS) endHold();
        }, 250);
      }
    };
    const endHold = () => {
      const wasHolding = holding.current;
      dropHold();
      if (!wasHolding) return;
      swallowK.current = true;
      if (speakState.current === "starting") setHoldNote(BAR_VOICE_WORDS.allowThenHold(keyName(mac)));
      stopSpeaking();
      const field = panelOpen.current ? panelInput.current : barInput.current;
      field?.focus();
      field?.setSelectionRange(field.value.length, field.value.length);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!opensBar(e, mac)) {
        if (swallowK.current && e.repeat && e.key.toLowerCase() === "k") {
          e.preventDefault();
          return;
        }
        if (!e.repeat) swallowK.current = false;
        if ((holdWait.current !== null || awaitingRepeat.current) && e.key !== (mac ? "Meta" : "Control")) dropHold();
        return;
      }
      e.preventDefault();
      // Held, the key repeats: the bar is already open. On a Mac the repeat is what shows a hold.
      if (e.repeat) {
        lastRepeat.current = Date.now();
        if (mac && awaitingRepeat.current) beginHold();
        return;
      }
      swallowK.current = false;
      open();
      // Already listening (the microphone button): the key only opens the bar.
      if (!voiceOn || holdWait.current !== null || awaitingRepeat.current || holding.current || speakState.current !== "off") return;
      holdWait.current = window.setTimeout(() => {
        holdWait.current = null;
        if (mac && lastRepeat.current === 0) awaitingRepeat.current = true;
        else beginHold();
      }, HOLD_TO_SPEAK_MS);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k") swallowK.current = false;
      if (endsHold(e, mac)) endHold();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", endHold);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", endHold);
      endHold();
    };
  }, [mac, open, voiceOn, listen, stopSpeaking, dropHold]);

  /** The microphone beside the box or in the bar: opens the bar (or the panel's field) and listens, or stops. */
  const pressMic = useCallback(() => {
    if (speakState.current !== "off") {
      stopSpeaking();
      return;
    }
    open();
    listen();
  }, [open, listen, stopSpeaking]);

  // The panel this tab kept open on the page before opens again with its
  // chat, read back; a chat of another school, or one that has gone, closes
  // it. Moving to another school without leaving the page ends the chat. On
  // the Your chats page it stays kept, for the page after.
  const seenWhere = useRef<string | null>(null);
  useEffect(() => {
    if (seenWhere.current !== null && seenWhere.current !== where) {
      forget();
      showPanel(false);
    }
    seenWhere.current = where;
    if (onChatsPage) return;
    const kept = keptPanel();
    if (!kept) return;
    if (kept.where !== where) {
      keepPanel(null);
      return;
    }
    const controller = new AbortController();
    setChat(kept.chatId);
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
  }, [where, onChatsPage, ask.endpoint, chatId, setChat, setTurns, forget, showPanel]);

  async function send(words: string) {
    const spoken = spokenQuestion(heardWords.current, words);
    const ended = await chat.send(words, { ...ask.body, spoken: spoken ? "yes" : "no" });
    if (!ended) return;
    if (panelOpen.current) panelInput.current?.focus();
    else barInput.current?.select();
  }

  const answer = turns.at(-1) ?? null;
  const waiting = busy && answer !== null && answer.text.length === 0 && !answer.opening;

  // Sending while listening, or while words are still being written down,
  // stops listening, and waits when words are still to come: the person
  // checks them first. When none are (a pause, or a microphone still
  // opening, which has heard nothing), the typed words go.
  const stillHearing = () => voiceOn && speak.finish();
  const voiceProblem = speak.problem ?? holdNote;
  const voiceShows = voiceOn && (speak.state !== "off" || speak.writing || voiceProblem !== null);
  const voiceLine = voiceShows ? <VoiceLine state={speak.state} held={held} writing={speak.writing} problem={voiceProblem} keyLabel={mac === null ? "" : keyName(mac)} /> : null;

  return (
    <CardsContext.Provider value={ask}>
      <div className="flex h-20 items-center justify-center gap-2 border-b border-border px-12 print:hidden">
        <button
          type="button"
          onClick={open}
          aria-haspopup={panel ? undefined : "dialog"}
          aria-keyshortcuts={mac === null ? undefined : mac ? "Meta+K" : "Control+K"}
          className="flex h-[52px] w-full max-w-[760px] items-center gap-3 rounded-xl border-2 border-primary bg-sheet px-4 text-left shadow-[0_2px_10px_rgba(179,58,90,0.16)] transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <MessageCircleQuestionMark size={22} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
          {/* With the panel open the box only moves the question there, so its long words would be cut (#555). */}
          <span className="min-w-0 flex-1 truncate text-[18px] text-muted">{panel ? BAR_WORDS.label : box}</span>
          <span className="min-w-[3.25rem] shrink-0 rounded-md border border-border bg-sheet px-1.5 py-0.5 text-center text-[15px] text-muted" aria-hidden>
            {mac === null ? " " : keyName(mac)}
          </span>
        </button>
        {voiceOn ? <MicButton state={speak.state} onPress={pressMic} className="h-[52px] w-[52px] rounded-xl border-2 border-primary" /> : null}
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
              if (stillHearing()) return;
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
              placeholder={box}
              className="h-11 min-w-0 flex-1 bg-transparent text-[18px] text-text placeholder:text-muted focus:outline-none"
            />
            {voiceOn ? <MicButton state={speak.state} onPress={pressMic} className="h-11 w-11 rounded-lg" /> : null}
            <button
              type="button"
              onClick={closeBar}
              aria-label={BAR_WORDS.close}
              className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[15px] text-muted transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-primary"
            >
              Esc
            </button>
          </form>
          {voiceLine && !panel ? <div className="shrink-0 border-b border-border px-4 py-2">{voiceLine}</div> : null}

          {answer && !panel ? (
            <div aria-live="polite" aria-busy={busy} className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-5 pt-4 text-[18px] leading-[1.55]">
              <AnswerView turn={answer} working={waiting && slow} onStay={closeBar} />
              {inChat && !busy ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={continueInPanel}
                    className="flex h-11 items-center gap-2 rounded-lg border border-edge bg-bg px-4 text-[15px] font-medium text-text transition-colors duration-150 hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <PanelRight size={20} strokeWidth={2} aria-hidden />
                    {onChatsPage ? BAR_WORDS.continueHere : BAR_WORDS.continue}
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
          chatsHref={chat.inChat && chatId.current ? `${chats}?chat=${encodeURIComponent(chatId.current)}` : chats}
          voice={voiceOn ? (
            <div className="flex items-start gap-2">
              <MicButton state={speak.state} onPress={pressMic} className="h-11 w-11 rounded-lg border border-edge" />
              <div className="min-w-0 flex-1 pt-2.5">{voiceLine}</div>
            </div>
          ) : null}
          onSend={() => {
            if (stillHearing()) return;
            const words = reply;
            if (words.trim().length === 0 || busy) return;
            setReply("");
            void send(words);
          }}
          onClose={closePanel}
        />
      ) : null}
    </CardsContext.Provider>
  );
}
