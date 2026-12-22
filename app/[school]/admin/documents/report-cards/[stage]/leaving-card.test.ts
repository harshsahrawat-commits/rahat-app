// @vitest-environment happy-dom
// A card or school document's draft typed into just before the admin leaves the page (#1633): the page used to
// drop the save that was waiting. The editor itself is stood in for; what is tested is the page's own saving.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CardEditor from "./CardEditor";
import { RAHAT_WRITING, RAHAT_WROTE } from "@/lib/documents/rahat-writes";

const stub = vi.hoisted(() => ({
  type: () => {},
  words: "",
  taken: [] as unknown[],
  held: [] as boolean[],
  readLayoutDraft: vi.fn(),
}));

vi.mock("@/components/documents/editor/RahatEditor", async () => {
  const { useEffect } = await import("react");
  function StandInEditor({ onChange, onReady, toolbarExtra }: { onChange?: () => void; onReady: (h: unknown) => void; toolbarExtra?: unknown }) {
    stub.type = () => onChange?.();
    useEffect(() => {
      onReady({
        getBody: () => ({ words: stub.words }),
        setBody: (b: unknown) => stub.taken.push(b),
        takeBody: (b: unknown) => (stub.taken.push(b), true),
        hold: (on: boolean) => stub.held.push(on),
        showPlace: () => {},
        insertField: () => {},
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // The toolbar is where the page says how its saving stands.
    return createElement("div", null, toolbarExtra as never);
  }
  const { createElement } = await import("react");
  return { default: StandInEditor };
});
vi.mock("@/app/actions/setup-layouts", () => ({
  activateReportCard: vi.fn(),
  chooseRahatsReportCard: vi.fn(),
  putRahatsCardBack: vi.fn(),
  readLayoutDraft: stub.readLayoutDraft,
  saveReportCardDraft: vi.fn(async () => ({ ok: true })),
  startReportCardChanges: vi.fn(),
}));
vi.mock("@/app/actions/setup-school-documents", () => ({ activateSchoolDocument: vi.fn(), startSchoolDocumentChanges: vi.fn() }));
vi.mock("@/components/app/wide-page", () => ({ useRahatPanelOpen: () => false, useWidePage: () => {} }));
vi.mock("../../../ui/useSetupAction", () => ({ useSetupAction: () => ({ pending: false, error: null, done: null, run: vi.fn() }) }));
vi.mock("../../ExamplePane", () => ({ default: () => null }));
vi.mock("./CardFill", () => ({ default: () => null }));
vi.mock("./GradeBands", () => ({ default: () => null }));
vi.mock("./RecordPicker", () => ({ default: () => null }));
vi.mock("./SchoolCardUpload", () => ({ default: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let sent: { url: string; sent: Record<string, unknown> }[];
let page: HTMLDivElement;
let root: Root;

beforeEach(() => {
  sent = [];
  stub.taken = [];
  stub.held = [];
  stub.words = "";
  stub.readLayoutDraft.mockResolvedValue({ ok: true, body: { words: "Attendance this term" } });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url, sent: JSON.parse(String(init.body)) });
    return Response.json({ ok: true, layoutId: "l1" });
  });
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  page.remove();
  vi.unstubAllGlobals();
});

const open = (draft: { layoutId?: string; unplaced?: unknown[] } = {}) =>
  act(async () => {
    root.render(
      createElement(CardEditor, {
        school: "dev-school",
        target: { type: "stage", stage: "foundational", classes: "Classes 1 and 2" },
        name: "Foundational",
        shown: { kind: "draft", layoutId: draft.layoutId ?? "l1", label: "Draft" },
        body: { type: "doc", content: [] },
        hasActive: false,
        hasDraft: true,
        versions: [],
        unplaced: draft.unplaced ?? [],
        example: false,
        terms: [],
        firstTerm: null,
        font: "tinos",
        letterhead: { name: "Dev School", address: null, logo: null, preset: "classic" },
      } as unknown as Parameters<typeof CardEditor>[0]),
    );
  });
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));

describe("leaving a card's page just after typing on it", () => {
  it("saves the last words through the draft's own address, and shows them on coming back", async () => {
    await open();
    stub.words = "Attendance this term";
    act(() => stub.type());
    act(() => root.unmount());
    await settle();
    expect(sent).toEqual([{ url: "/api/documents/layouts/l1/draft", sent: { school: "dev-school", body: { words: "Attendance this term" }, keep: [] } }]);

    // Coming back, by the back button say, the page is the one the browser kept, from before those words.
    root = createRoot(page);
    await open();
    await settle();
    expect(stub.readLayoutDraft).toHaveBeenCalledWith("dev-school", { layoutId: "l1" });
    expect(stub.taken).toEqual([{ words: "Attendance this term" }]);
    expect(stub.held).toEqual([true, false]);
    act(() => root.unmount());
  });

  it("is not read back before a save queued behind one on its way has landed", async () => {
    const waiting: (() => void)[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      sent.push({ url, sent: JSON.parse(String(init.body)) });
      return new Promise<Response>((done) => waiting.push(() => done(Response.json({ ok: true, layoutId: "l1" }))));
    });
    stub.readLayoutDraft.mockClear();
    vi.useFakeTimers();
    await open();
    stub.words = "one";
    act(() => stub.type());
    await act(() => vi.advanceTimersByTimeAsync(1200));
    stub.words = "one two";
    act(() => stub.type());
    await act(() => vi.advanceTimersByTimeAsync(1200));
    expect(sent).toHaveLength(1);
    act(() => root.unmount());
    root = createRoot(page);
    await open();
    await act(async () => {
      waiting[0]!();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(sent).toHaveLength(2);
    expect(stub.readLayoutDraft).not.toHaveBeenCalled();
    await act(async () => {
      waiting[1]!();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(stub.readLayoutDraft).toHaveBeenCalled();
    act(() => root.unmount());
    vi.useRealTimers();
  });

  // A place left to settle, so that the page has a Done button, which saves at once.
  const places = [{ id: "u1", blockId: "b1", label: "Signature" }];
  const done = () => [...page.querySelectorAll("button")].find((b) => b.textContent === "Done")!;
  const rahat = (name: string, detail: object) => act(async () => void window.dispatchEvent(new CustomEvent(name, { detail })));
  // Typed on the draft and left at once; the draft cannot be read on coming back.
  const leaveAndComeBackUnread = async (layoutId: string) => {
    stub.readLayoutDraft.mockResolvedValue({ ok: false, error: "No" });
    await open({ layoutId, unplaced: places });
    stub.words = "the last words";
    act(() => stub.type());
    act(() => root.unmount());
    await settle();
    sent = [];
    stub.held = [];
    // The page the browser kept, from before those words.
    stub.words = "older";
    root = createRoot(page);
    await open({ layoutId, unplaced: places });
    await settle();
    await settle();
  };

  it("saves nothing from the older page while the draft cannot be read: not Done on a place, not after Rahat answers", async () => {
    await leaveAndComeBackUnread("held");
    expect(page.textContent).toContain("Reload the page to see your last words");
    await act(async () => done().click());
    await settle();
    expect(sent).toEqual([]);
    expect(done()).toBeDefined();
    await rahat(RAHAT_WRITING, { waits: [] });
    await rahat(RAHAT_WROTE, { changed: false });
    await settle();
    expect(stub.held.at(-1)).toBe(true);
    act(() => root.unmount());
  });

  it("does not save from Done while the last words are still on their way to be read", async () => {
    stub.readLayoutDraft.mockReturnValue(new Promise(() => {}));
    await open({ layoutId: "reading", unplaced: places });
    stub.words = "the last words";
    act(() => stub.type());
    act(() => root.unmount());
    await settle();
    sent = [];
    stub.words = "older";
    root = createRoot(page);
    await open({ layoutId: "reading", unplaced: places });
    await act(async () => done().click());
    await settle();
    expect(sent).toEqual([]);
    act(() => root.unmount());
  });

  it("says nothing about last words on another draft opened on the same page", async () => {
    await leaveAndComeBackUnread("first");
    expect(page.textContent).toContain("Reload the page to see your last words");
    await open({ layoutId: "second" });
    await settle();
    expect(page.textContent).not.toContain("Reload the page to see your last words");
    act(() => root.unmount());
  });
});
