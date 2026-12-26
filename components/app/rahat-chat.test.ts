// @vitest-environment happy-dom
// The Rahat bar's side of Rahat's own "Which Section?" (#1583): Rahat keeps no
// record of the question, so the bar sends the request it asked about with the
// next words, and only with those. A reply that did not get through keeps it,
// so sending the reply again still opens the register (the reviewer's first
// reading of #1788).

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS, CANT_ANSWER } from "@/lib/agent/bar-words";
import type { SocketEvent } from "@/lib/agent/socket";
import { RAHAT_WRITING, type WritingDetail } from "@/lib/documents/rahat-writes";

vi.mock("next/navigation", () => ({ usePathname: () => "/dev-school", useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./use-refresh-page", () => ({ useRefreshPage: () => () => {} }));

import { useRahatChat } from "./rahat-chat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let chat: ReturnType<typeof useRahatChat>;
function Bar() {
  chat = useRahatChat("/api/rahat");
  return null;
}

/** What the bar sent with each question, in order. */
const sent: { words: string; after?: string }[] = [];
/** How the endpoint answers each next question: a stream of events, a refusal by its status, or no connection. */
let answers: (() => Response)[] = [];

const stream = (...events: SocketEvent[]) => () => new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""), { status: 200 });
const status = (code: number) => () => new Response(JSON.stringify({ error: BAR_WORDS.tooMany }), { status: code });
const noConnection = () => () => {
  throw new TypeError("Failed to fetch");
};

const WHICH: SocketEvent = {
  type: "choice",
  ask: "Which Section?",
  links: [
    { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
    { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
  ],
};
const ANSWER: SocketEvent[] = [
  { type: "start", chatId: "00000001-1111-4111-8111-111111111111", runId: "r1" },
  { type: "text", text: "Here you are." },
  { type: "end", outcome: "done", notice: null },
];

let root: Root;
let page: HTMLDivElement;
beforeEach(() => {
  sent.length = 0;
  answers = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    const next = answers.shift();
    if (!next) throw new Error("the test gave no answer for this question");
    return next();
  });
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  act(() => root.render(createElement(Bar)));
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.unstubAllGlobals();
});

const ask = (words: string) => act(() => chat.send(words, { school: "dev-school" }).then(() => {}));

describe("the Rahat bar's reply to Rahat's own \"Which Section?\" (#1583)", () => {
  it("shows Sunita (teacher) Rahat's \"Which Section?\" with a button to each register, sends her request with her reply, and not with the question after it", async () => {
    answers = [stream(WHICH), stream(...ANSWER), stream(...ANSWER)];
    await ask("Rahat, open the register.");
    expect(chat.turns.at(-1)).toMatchObject({ text: "Which Section?", links: WHICH.type === "choice" ? WHICH.links : [] });
    await ask("8-B");
    await ask("Who is absent today?");
    expect(sent.map((s) => [s.words, s.after])).toEqual([
      ["Rahat, open the register.", undefined],
      ["8-B", "Rahat, open the register."],
      ["Who is absent today?", undefined],
    ]);
  });

  it("keeps Sunita's (teacher) request when her reply names more than one Section and Rahat asks again, so her answer to that second \"Which Section?\" still opens the attendance register", async () => {
    const again: SocketEvent = { type: "choice", ask: "Which Section?", links: [{ href: "/dev-school/sections/s-8b/attendance", title: "8-B register" }, { href: "/dev-school/sections/s-viii-b/attendance", title: "VIII-B register" }], about: "Rahat, open the register." };
    answers = [stream(WHICH), stream(again), stream(...ANSWER)];
    await ask("Rahat, open the register.");
    await ask("eight B");
    await ask("VIII-B");
    expect(sent.map((s) => [s.words, s.after])).toEqual([
      ["Rahat, open the register.", undefined],
      ["eight B", "Rahat, open the register."],
      ["VIII-B", "Rahat, open the register."],
    ]);
  });

  it("sends Sunita's (teacher) new request, not the earlier one, with her reply when the new request gets a \"Which Section?\" of its own", async () => {
    answers = [stream(WHICH), stream(WHICH), stream(...ANSWER)];
    await ask("Rahat, open the register.");
    await ask("open the marks page");
    await ask("8-B");
    expect(sent.map((s) => [s.words, s.after])).toEqual([
      ["Rahat, open the register.", undefined],
      ["open the marks page", "Rahat, open the register."],
      ["8-B", "open the marks page"],
    ]);
  });

  it("forgets the request when Sunita (teacher) opens another chat from Your chats, so \"8-B\" there opens no attendance register", async () => {
    answers = [stream(WHICH), stream(...ANSWER)];
    await ask("Rahat, open the register.");
    act(() => chat.setChat("00000002-2222-4222-8222-222222222222"));
    await ask("8-B");
    expect(sent.map((s) => [s.words, s.after])).toEqual([
      ["Rahat, open the register.", undefined],
      ["8-B", undefined],
    ]);
  });

  it("forgets the request when Sunita (teacher) closes the bar's chat", async () => {
    answers = [stream(WHICH), stream(...ANSWER)];
    await ask("Rahat, open the register.");
    act(() => chat.forget());
    await ask("8-B");
    expect(sent.map((s) => s.after)).toEqual([undefined, undefined]);
  });

  it("keeps the request for a reply from Mrs Rao (principal) that did not get through, so sending \"8-B\" again still opens 8-B's attendance", async () => {
    // No connection, too many questions in a minute, Rahat refusing the words unread, a fault on the server before any answer
    // began (its one line, lib/agent/wire.ts; part 62's first reading of #1831), and a document on the page that could not save first.
    const holdFails = (e: Event) => (e as CustomEvent<WritingDetail>).detail.waits.push(Promise.resolve(false));
    answers = [stream(WHICH), noConnection(), status(429), stream({ type: "refused", reason: "duplicate" }), stream({ type: "end", outcome: "failed", notice: CANT_ANSWER }), stream(...ANSWER), stream(...ANSWER)];
    await ask("open the register");
    await ask("8-B");
    expect(chat.turns.at(-1)?.error).toBe(BAR_WORDS.unreachable);
    await ask("8-B");
    expect(chat.turns.at(-1)?.error).toBe(BAR_WORDS.tooMany);
    await ask("8-B");
    expect(chat.turns.at(-1)?.error).toBe(BAR_WORDS.refused.duplicate);
    await ask("8-B");
    expect(chat.turns.at(-1)?.notice).toBe(CANT_ANSWER);
    window.addEventListener(RAHAT_WRITING, holdFails);
    await ask("8-B");
    window.removeEventListener(RAHAT_WRITING, holdFails);
    expect(chat.turns.at(-1)?.error).toBe(BAR_WORDS.pageNotSaved);
    await ask("8-B");
    // Once an answer has begun, the request is spent.
    await ask("8-B");
    expect(sent.map((s) => [s.words, s.after])).toEqual([
      ["open the register", undefined],
      ["8-B", "open the register"],
      ["8-B", "open the register"],
      ["8-B", "open the register"],
      ["8-B", "open the register"],
      // The page that could not save sent nothing.
      ["8-B", "open the register"],
      ["8-B", undefined],
    ]);
  });
});
