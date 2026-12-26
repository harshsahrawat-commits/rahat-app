"use client";

/**
 * The Your chats page, on the staff side and the parent side (the Rahat bar,
 * pull request 7; the owner's answer 8, 4 November 2026: laid out like
 * Claude's, the mock-up "8 (a) A Chats page like Claude's"). The person's
 * chats with Rahat of the last 30 days, only theirs to read.
 *
 * On the left, a 320px column: "New chat", "Search chats" and the
 * chats under Today, Yesterday, Previous 7 days and Earlier
 * (lib/agent/chat-list.ts), each named from its first question, the open one
 * raised. In the middle, the chat: its name, when it started, the whole chat
 * as the panel draws it (./rahat-chat.tsx), and "Reply" at the
 * foot. The same chat the panel beside a page holds, at a larger size.
 *
 * Which chat is open and what was searched for are in the address (?chat=,
 * ?q=), so a row, "New chat" and a search are plain links and a form, and
 * the browser's Back works. Everything is read through the bar's endpoints
 * under the person's own sign-in (GET <endpoint>/chats and /chat), so the
 * parent side, whose pages read nothing from the database themselves, works
 * the same. A search looks in each chat's name and every message. A new chat
 * takes its place at the top of the list as soon as Rahat starts it.
 *
 * A chat's cards show under the answers they came with, decided here as in
 * the panel (./rahat-card.tsx; on the parent side, a note for their diary,
 * decided at the chat's own school). On the staff side, above a new chat,
 * the cards still waiting for the person, from every chat, the newest
 * first, each with a link to its chat
 * (GET <endpoint>/cards; the Rahat bar, pull request 8b), so the day's cards
 * can be decided here alone; "Waiting for you" and the bell open this page
 * for them (lib/waiting/rahat-card-items.ts).
 *
 * On the staff side, "What Rahat did for you" under the search (?view=done;
 * the Rahat bar, pull request 8c): every change Rahat carried out for the
 * person in the last 30 days, the newest first, each with Undo for its 30
 * minutes (./rahat-done.tsx; GET <endpoint>/done). The home page's opening
 * line, "Rahat's changes (2)", opens it. This view, Scheduled
 * tasks and Reminders (below) are lists, so they have no field at the foot:
 * the box across the top asks Rahat there (#623).
 *
 * On the staff side, "Scheduled tasks" under it (?view=scheduled; the Rahat
 * bar, step 16): what Rahat does for the person by itself at the times they
 * asked, each with its next and last runs and Stop (./rahat-scheduled.tsx;
 * GET <endpoint>/scheduled). A "Schedule it" card, once done, links here.
 *
 * On the staff side, "Reminders" under it (?view=reminders; the owner, 6
 * November 2026, answering #622): what Rahat reminds the person of, each
 * with when it goes off, when it shows next, and Stop
 * (./rahat-reminders.tsx; GET <endpoint>/reminders). "Waiting for you" and
 * the bell open it from a reminder whose time has come.
 */

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { BellRing, CalendarClock, History, MessagesSquare, Plus, Search } from "lucide-react";
import { BAR_WORDS, CHATS_WORDS, MAX_WORDS } from "@/lib/agent/bar-words";
import { chatGroups, startedWords } from "@/lib/agent/chat-list";
import { titleFrom, turnsFrom, type ChatRow, type ShownChat } from "@/lib/agent/chat-turns";
import { DONE_WORDS, type DoneChange, type ShownCard } from "@/lib/agent/cards";
import { SCHEDULED_WORDS, type ShownTask } from "@/lib/agent/scheduled-view";
import { REMINDER_WORDS, type ShownReminder } from "@/lib/reminders/view";
import { CardsContext, CardView, type CardsAt } from "./rahat-card";
import { ChangeRow } from "./rahat-done";
import { TaskRow } from "./rahat-scheduled";
import { ReminderRow } from "./rahat-reminders";
import { ChatLog, useRahatChat } from "./rahat-chat";

/** Where this side's chats live: its endpoint, its page, and what a request carries. */
export type ChatsSide =
  | { side: "staff"; school: string }
  /** A parent's new chat asks at their first child's school (null while the family is read). */
  | { side: "parent"; newChatSchool: string | null };

function sideOf(where: ChatsSide) {
  if (where.side === "staff") {
    const school = { school: where.school };
    return { endpoint: "/api/rahat", page: `/${where.school}/chats`, list: school, read: () => school, ask: () => school };
  }
  return {
    endpoint: "/api/parent/rahat",
    page: "/parent/chats",
    list: {} as Record<string, string>,
    read: () => ({}) as Record<string, string>,
    ask: (schoolId: string | null) => (schoolId ? { schoolId } : null),
  };
}

type Loaded<T> = { ok: true; value: T } | { ok: false; error: string };

async function readJson<T>(url: string, pick: (said: Record<string, unknown>) => T | undefined): Promise<Loaded<T> & { status: number }> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const said = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const value = said?.ok === true ? pick(said) : undefined;
    if (res.ok && value !== undefined) return { ok: true, value, status: res.status };
    return { ok: false, error: typeof said?.error === "string" ? said.error : BAR_WORDS.unreachable, status: res.status };
  } catch {
    return { ok: false, error: BAR_WORDS.unreachable, status: 0 };
  }
}

/** A card waiting for the person, with the chat it was proposed in, as GET <endpoint>/cards answers. */
type WaitingCard = { card: ShownCard; chat: { id: string; title: string } | null };

/** A chat's link in the list, keeping the search it was found by. */
function chatHref(page: string, id: string, search: string): string {
  const q = new URLSearchParams({ chat: id });
  if (search) q.set("q", search);
  return `${page}?${q.toString()}`;
}

export default function YourChats({ where }: { where: ChatsSide }) {
  const ids = useId();
  // The side's endpoints follow its school, not the parent's new-chat
  // school, so the list is not read again when the family arrives.
  const sideKey = where.side === "staff" ? `staff:${where.school}` : "parent";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the endpoints follow sideKey, not the object
  const side = useMemo(() => sideOf(where), [sideKey]);
  // What the address asks for, read once the page is in the browser.
  const [asked, setAsked] = useState<{ chat: string | null; search: string; view: string | null } | null>(null);
  const [list, setList] = useState<Loaded<ChatRow[]> | null>(null);
  const [open, setOpen] = useState<Loaded<ShownChat> | "gone" | null>(null);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState<string | null>(null);
  // The cards waiting for the person, read for a new chat on the staff side.
  const [waiting, setWaiting] = useState<Loaded<WaitingCard[]> | null>(null);
  // What Rahat did for the person, read for its view on the staff side.
  const [done, setDone] = useState<Loaded<DoneChange[]> | null>(null);
  // The person's scheduled tasks, read for their view on the staff side.
  const [tasks, setTasks] = useState<Loaded<ShownTask[]> | null>(null);
  // The person's reminders, read for their view on the staff side.
  const [reminders, setReminders] = useState<Loaded<ShownReminder[]> | null>(null);
  const chat = useRahatChat(side.endpoint);
  const { turns, setTurns, setChat, busy, slow } = chat;
  const listQuery = new URLSearchParams(side.list).toString();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setAsked({ chat: params.get("chat"), search: (params.get("q") ?? "").trim(), view: params.get("view") });
  }, []);

  // The list, or what a search found.
  useEffect(() => {
    if (!asked) return;
    const q = new URLSearchParams(listQuery);
    if (asked.search) q.set("q", asked.search);
    void readJson(`${side.endpoint}/chats?${q.toString()}`, (said) => (Array.isArray(said.chats) ? (said.chats as ChatRow[]) : undefined)).then(setList);
  }, [asked, side, listQuery]);

  // What Rahat did, in its view; otherwise the cards waiting, above a new chat.
  const doneView = where.side === "staff" && asked !== null && !asked.chat && asked.view === "done";
  const scheduledView = where.side === "staff" && asked !== null && !asked.chat && asked.view === "scheduled";
  const remindersView = where.side === "staff" && asked !== null && !asked.chat && asked.view === "reminders";
  // The lists that are not a chat.
  const listView = doneView || scheduledView || remindersView;
  useEffect(() => {
    if (!asked || asked.chat || where.side !== "staff") return;
    if (asked.view === "done") {
      void readJson(`${side.endpoint}/done?${listQuery}`, (said) => (Array.isArray(said.changes) ? (said.changes as DoneChange[]) : undefined)).then(setDone);
      return;
    }
    if (asked.view === "scheduled") {
      void readJson(`${side.endpoint}/scheduled?${listQuery}`, (said) => (Array.isArray(said.tasks) ? (said.tasks as ShownTask[]) : undefined)).then(setTasks);
      return;
    }
    if (asked.view === "reminders") {
      void readJson(`${side.endpoint}/reminders?${listQuery}`, (said) => (Array.isArray(said.reminders) ? (said.reminders as ShownReminder[]) : undefined)).then(setReminders);
      return;
    }
    void readJson(`${side.endpoint}/cards?${listQuery}`, (said) => (Array.isArray(said.cards) ? (said.cards as WaitingCard[]) : undefined)).then(setWaiting);
  }, [asked, side, listQuery, where.side]);

  // The open chat, read back.
  const readOpen = useCallback(
    async (id: string) => {
      const q = new URLSearchParams({ ...side.read(), chatId: id });
      const read = await readJson(`${side.endpoint}/chat?${q.toString()}`, (said) => said.chat as ShownChat | undefined);
      if (read.status === 404) {
        setOpen("gone");
        return;
      }
      setOpen(read);
      if (read.ok) {
        setChat(read.value.id);
        setTurns(turnsFrom(read.value.messages));
      }
    },
    [side, setChat, setTurns],
  );
  useEffect(() => {
    if (asked?.chat) void readOpen(asked.chat);
  }, [asked, readOpen]);

  const openChat = open !== null && open !== "gone" && open.ok ? open.value : null;
  const chatSchool = openChat?.schoolId ?? (where.side === "parent" ? where.newChatSchool : null);

  async function send(words: string) {
    const question = words.trim();
    if (question.length === 0 || busy) return;
    const body = side.ask(chatSchool);
    if (!body) {
      setNote(BAR_WORDS.unreachable);
      return;
    }
    setNote(null);
    setReply("");
    const before = chat.chatId.current;
    // This page has no listening: every word of a question here is typed, so a child's name counts as typed (#1550).
    const ended = await chat.send(question, { ...body, spoken: "no" });
    if (!ended) return;
    const id = chat.chatId.current;
    if (!id) return;
    const now = new Date().toISOString();
    if (id !== before) {
      // A new chat: into the address and at the top of the list, named as
      // Rahat names it.
      window.history.replaceState(null, "", chatHref(side.page, id, ""));
      const schoolId = ("schoolId" in body ? body.schoolId : null) ?? openChat?.schoolId ?? "";
      setOpen({ ok: true, value: { id, title: titleFrom(question), schoolId, startedAt: now, messages: [] } });
      setList((l) => (l?.ok ? { ok: true, value: [{ id, title: titleFrom(question), schoolId, lastMessageAt: now }, ...l.value] } : l));
    } else {
      setList((l) => (l?.ok ? { ok: true, value: l.value.map((c) => (c.id === id ? { ...c, lastMessageAt: now } : c)) } : l));
    }
  }

  const search = asked?.search ?? "";
  const groups = list?.ok ? chatGroups(list.value) : [];
  const fresh = asked !== null && !asked.chat;
  // A parent's cards are decided at the school of the chat they came in.
  const cardsAt: CardsAt | null = where.side === "staff" ? { endpoint: side.endpoint, body: { school: where.school } } : chatSchool ? { endpoint: side.endpoint, body: { schoolId: chatSchool } } : null;
  const heading = openChat
    ? openChat.title
    : open === "gone" || (open !== null && !open.ok)
      ? CHATS_WORDS.title
      : doneView && turns.length === 0
        ? DONE_WORDS.title
        : scheduledView && turns.length === 0
          ? SCHEDULED_WORDS.title
          : remindersView && turns.length === 0
            ? REMINDER_WORDS.title
            : CHATS_WORDS.newChat;

  return (
    <div className="flex h-[calc(100dvh-5rem)] min-h-[480px]">
      <nav aria-label={CHATS_WORDS.listLabel} className="flex w-[320px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-border px-3 py-5">
        <a
          href={side.page}
          className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary text-[15px] font-medium text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Plus size={20} strokeWidth={2} aria-hidden />
          {CHATS_WORDS.newChat}
        </a>
        <form role="search" action={side.page} method="get" className="relative shrink-0">
          <label htmlFor={`${ids}-q`} className="sr-only">
            {CHATS_WORDS.search}
          </label>
          <Search size={20} strokeWidth={2} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id={`${ids}-q`}
            name="q"
            type="search"
            defaultValue={search}
            key={search}
            maxLength={200}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={CHATS_WORDS.search}
            className="h-11 w-full rounded-lg border border-edge bg-sheet pl-10 pr-3 text-[15px] text-text placeholder:text-muted focus:outline-2 focus:outline-offset-0 focus:outline-primary"
          />
        </form>
        {search ? (
          <a href={side.page} className="self-start px-3 text-[15px] font-medium text-primary underline underline-offset-4">
            {CHATS_WORDS.clearSearch}
          </a>
        ) : null}
        {where.side === "staff" ? (
          <a
            href={`${side.page}?view=done`}
            aria-current={doneView ? "page" : undefined}
            className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-[15px] text-text transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-primary ${
              doneView ? "bg-current-page font-semibold" : "hover:bg-text/[0.06]"
            }`}
          >
            <History size={20} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
            {DONE_WORDS.title}
          </a>
        ) : null}
        {where.side === "staff" ? (
          <a
            href={`${side.page}?view=scheduled`}
            aria-current={scheduledView ? "page" : undefined}
            className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-[15px] text-text transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-primary ${
              scheduledView ? "bg-current-page font-semibold" : "hover:bg-text/[0.06]"
            }`}
          >
            <CalendarClock size={20} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
            {SCHEDULED_WORDS.title}
          </a>
        ) : null}
        {where.side === "staff" ? (
          <a
            href={`${side.page}?view=reminders`}
            aria-current={remindersView ? "page" : undefined}
            className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-[15px] text-text transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-primary ${
              remindersView ? "bg-current-page font-semibold" : "hover:bg-text/[0.06]"
            }`}
          >
            <BellRing size={20} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
            {REMINDER_WORDS.title}
          </a>
        ) : null}

        {list === null ? (
          <p role="status" className="px-3 text-[15px] text-muted">
            {CHATS_WORDS.loading}
          </p>
        ) : !list.ok ? (
          <p className="px-3 text-[15px]">{list.error}</p>
        ) : groups.length === 0 ? (
          <p className="px-3 text-[15px] text-muted">{search ? CHATS_WORDS.noneFound(search) : CHATS_WORDS.none}</p>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="flex flex-col">
              <h2 className="px-3 pb-1 pt-3 text-[15px] font-medium text-muted">{g.label}</h2>
              <ul className="flex flex-col">
                {g.chats.map((c) => {
                  const current = openChat?.id === c.id;
                  return (
                    <li key={c.id}>
                      <a
                        href={chatHref(side.page, c.id, search)}
                        aria-current={current ? "page" : undefined}
                        className={`block truncate rounded-lg px-3 py-2.5 text-[15px] text-text transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-primary ${
                          current ? "bg-current-page font-semibold" : "hover:bg-text/[0.06]"
                        }`}
                      >
                        {c.title}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
        <p className="mt-auto px-3 pt-4 text-[15px] text-muted">{CHATS_WORDS.intro}</p>
      </nav>

      <section aria-labelledby={`${ids}-title`} className="flex min-w-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-border px-12 pb-3 pt-6">
          <h1 id={`${ids}-title`} className="truncate text-[26px] font-semibold leading-[1.2]">
            {heading}
          </h1>
          {openChat ? <p className="mt-1 text-[15px] text-muted">{startedWords(openChat.startedAt)}</p> : null}
        </div>

        {open === "gone" ? (
          <p className="max-w-[860px] px-12 py-6 text-[18px]">{CHATS_WORDS.gone}</p>
        ) : open !== null && !open.ok ? (
          <p className="max-w-[860px] px-12 py-6 text-[18px]">{open.error}</p>
        ) : asked === null || (asked.chat && open === null) ? (
          <p role="status" className="px-12 py-6 text-[18px] text-muted">
            {CHATS_WORDS.loading}
          </p>
        ) : (
          <>
            <CardsContext.Provider value={cardsAt}>
              {fresh && turns.length === 0 ? (
                // A new chat, before its first question: the cards waiting
                // for the person, read from the top (the log below keeps
                // to its foot as answers arrive).
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-12 py-6 text-[18px] leading-[1.55] [&>*]:max-w-[860px]">
                  <p className="text-muted">{doneView ? DONE_WORDS.intro : scheduledView ? SCHEDULED_WORDS.intro : remindersView ? REMINDER_WORDS.intro : CHATS_WORDS.newChatHint}</p>
                  {note ? <p>{note}</p> : null}
                  {doneView ? (
                    done === null ? (
                      <p role="status" className="text-muted">
                        {DONE_WORDS.loading}
                      </p>
                    ) : !done.ok ? (
                      <p>{done.error}</p>
                    ) : done.value.length === 0 ? (
                      <p>{DONE_WORDS.none}</p>
                    ) : (
                      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
                        {done.value.map((change) => (
                          <ChangeRow key={change.stepId} change={change} chatHref={(id) => chatHref(side.page, id, "")} />
                        ))}
                      </ul>
                    )
                  ) : scheduledView ? (
                    tasks === null ? (
                      <p role="status" className="text-muted">
                        {SCHEDULED_WORDS.loading}
                      </p>
                    ) : !tasks.ok ? (
                      <p>{tasks.error}</p>
                    ) : tasks.value.length === 0 ? (
                      <p>{SCHEDULED_WORDS.none}</p>
                    ) : (
                      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
                        {tasks.value.map((task) => (
                          <TaskRow key={task.id} task={task} school={where.side === "staff" ? where.school : ""} chatHref={(id) => chatHref(side.page, id, "")} />
                        ))}
                      </ul>
                    )
                  ) : remindersView ? (
                    reminders === null ? (
                      <p role="status" className="text-muted">
                        {REMINDER_WORDS.loading}
                      </p>
                    ) : !reminders.ok ? (
                      <p>{reminders.error}</p>
                    ) : reminders.value.length === 0 ? (
                      <p>{REMINDER_WORDS.none}</p>
                    ) : (
                      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
                        {reminders.value.map((reminder) => (
                          <ReminderRow key={reminder.id} reminder={reminder} school={where.side === "staff" ? where.school : ""} />
                        ))}
                      </ul>
                    )
                  ) : waiting && (!waiting.ok || waiting.value.length > 0) ? (
                    <section aria-labelledby={`${ids}-waiting`} className="flex flex-col gap-4 pt-4">
                      <h2 id={`${ids}-waiting`} className="text-[22px] font-semibold leading-[1.3]">
                        {CHATS_WORDS.waiting}
                      </h2>
                      {!waiting.ok ? (
                        <p>{waiting.error}</p>
                      ) : (
                        waiting.value.map(({ card, chat: from }) => (
                          <div key={card.id} className="flex flex-col gap-2">
                            <CardView card={card} />
                            {from ? (
                              <p className="text-[15px] text-muted">
                                {CHATS_WORDS.fromChat}{" "}
                                <a href={chatHref(side.page, from.id, "")} className="font-medium text-primary underline underline-offset-4">
                                  {from.title}
                                </a>
                              </p>
                            ) : null}
                          </div>
                        ))
                      )}
                    </section>
                  ) : null}
                </div>
              ) : (
                <ChatLog turns={turns} busy={busy} slow={slow} className="flex-1 px-12 py-6 [&>*]:max-w-[860px]">
                  {note ? <p>{note}</p> : null}
                </ChatLog>
              )}
            </CardsContext.Provider>
            {/* What Rahat did, Scheduled tasks and Reminders are lists, not
                a chat: the box across the top is their one Ask Rahat (#623). */}
            {listView ? null : (
              <form
                className="shrink-0 px-12 pb-6 pt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(reply);
                }}
              >
                <label htmlFor={`${ids}-reply`} className="sr-only">
                  {openChat ? BAR_WORDS.reply : BAR_WORDS.label}
                </label>
                <div className="flex max-w-[860px] items-center gap-3 rounded-xl border border-edge bg-sheet px-4 focus-within:outline-2 focus-within:outline-primary">
                  <MessagesSquare size={22} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
                  <input
                    id={`${ids}-reply`}
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    maxLength={MAX_WORDS}
                    autoComplete="off"
                    enterKeyHint="send"
                    placeholder={openChat ? BAR_WORDS.reply : where.side === "parent" ? BAR_WORDS.parentBox : BAR_WORDS.box}
                    className="h-[52px] min-w-0 flex-1 bg-transparent text-[18px] text-text placeholder:text-muted focus:outline-none"
                  />
                </div>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
