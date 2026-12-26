// @vitest-environment happy-dom
// Words typed just before a person leaves a document (#1633). Next.js sends a server action to whatever
// page the browser is on by then, and drops the answer of one still on its way, so the editors save through
// addresses of their own (app/api/documents). These draw the two saving hooks and take them away, as
// pressing another row of the side menu does.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDocumentSaving } from "./useDocumentSaving";

const actions = vi.hoisted(() => ({
  lockWorkspaceDocument: vi.fn(),
  saveWorkspaceDocument: vi.fn(),
  unlockWorkspaceDocument: vi.fn(),
}));
vi.mock("@/app/actions/documents", () => actions);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Sent = { url: string; op: string; keepalive: boolean; sent: Record<string, unknown> };
let sent: Sent[];
// What answers each request, by its op; a test replaces one to hold it back.
let answers: Record<string, () => Promise<Response>>;

const answer = (value: unknown) => () => Promise.resolve(Response.json(value));

let page: HTMLDivElement;
let root: Root;

beforeEach(() => {
  sent = [];
  answers = {
    lock: answer({ ok: true, value: "2026-12-22T10:02:00Z" }),
    save: answer({ ok: true, value: 2 }),
    unlock: answer({ ok: true }),
  };
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    sent.push({ url, op: String(body.op), keepalive: init.keepalive === true, sent: body });
    return answers[String(body.op)]!();
  });
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  page.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

let words = "";
let saving: ReturnType<typeof useDocumentSaving>;
function Editing() {
  saving = useDocumentSaving({ slug: "dev-school", documentId: "d1", versionNo: 1, savedAt: null, active: true, body: () => ({ words }) });
  return null;
}

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));

describe("leaving a document just after typing in it", () => {
  it("saves the last words and lets go of the document through the document's own address, never a server action", async () => {
    act(() => root.render(createElement(Editing)));
    await settle();
    words = "Please bring the worksheets";
    act(() => saving.changed());
    act(() => root.unmount());
    await settle();

    expect(sent.map((s) => s.op)).toEqual(["lock", "save", "unlock"]);
    expect(sent[1]!.url).toBe("/api/documents/d1/editing");
    expect(sent[1]!.sent).toMatchObject({ school: "dev-school", seenVersion: 1, body: { words: "Please bring the worksheets" } });
    // Small enough to be finished by the browser even if the tab is closed next.
    expect(sent[1]!.keepalive).toBe(true);
    expect(actions.saveWorkspaceDocument).not.toHaveBeenCalled();
    expect(actions.unlockWorkspaceDocument).not.toHaveBeenCalled();
  });

  it("lets the next opening of the same document wait until those words are saved", async () => {
    let finish = () => {};
    answers.save = () => new Promise((done) => (finish = () => done(Response.json({ ok: true, value: 2 }))));
    act(() => root.render(createElement(Editing)));
    await settle();
    words = "Please bring the worksheets";
    act(() => saving.changed());
    act(() => root.unmount());

    // The page opened again, as coming back at once does.
    root = createRoot(page);
    act(() => root.render(createElement(Editing)));
    let ready = false;
    void saving.settled().then(() => (ready = true));
    await settle();
    expect(ready).toBe(false);
    finish();
    await settle();
    expect(ready).toBe(true);
    act(() => root.unmount());
  });
});
