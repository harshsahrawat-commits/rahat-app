// @vitest-environment happy-dom
// The Rahat bar's side of Rahat's own "Which Section?" (#1583): the question
// shows with a button to each register, and the person's next words are sent
// as a question of their own, since Rahat reads no reply to it as a Section
// (the coordinator, 23 December 2026).

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SocketEvent } from "@/lib/agent/socket";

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
const sent: Record<string, unknown>[] = [];
/** How the endpoint answers each next question: a stream of events. */
let answers: (() => Response)[] = [];

const stream = (...events: SocketEvent[]) => () => new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""), { status: 200 });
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

describe("the Rahat bar showing Rahat's own \"Which Section?\" (#1583)", () => {
  it("shows Sunita (teacher) Rahat's \"Which Section?\" with a button to each register, and sends her next words as a question of their own", async () => {
    answers = [stream(WHICH), stream(...ANSWER)];
    await ask("Rahat, open the register.");
    expect(chat.turns.at(-1)).toMatchObject({ text: "Which Section?", links: WHICH.type === "choice" ? WHICH.links : [] });
    await ask("8-B");
    expect(sent.map((s) => s.words)).toEqual(["Rahat, open the register.", "8-B"]);
    expect(sent.every((s) => !("after" in s))).toBe(true);
  });
});
