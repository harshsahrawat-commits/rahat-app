// The first-visit loader's script runs on its own in the visitor's browser (InkLoader.tsx, #362), so it is run here
// the same way, from the text the page carries, against a stand-in for the page: it must show the loader, lift it
// only once "Rahat" has been written and the page's pictures and typeface are ready, never stay past its cap, and
// show once in a browsing session.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inkLoaderScript } from "./ink-loader-script";

const OPTIONS = { cap: 3000, motion: 1250, paper: "/marketing/paper.webp", remember: "rahat-ink-loader" };

type Listener = (event: { target: unknown }) => void;

class FakeElement {
  attributes = new Map<string, string>();
  listeners = new Map<string, Listener[]>();
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  setAttribute(name: string, value: string) { this.attributes.set(name, String(value)); }
  addEventListener(type: string, listener: Listener) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]); }
  removeEventListener() {}
  fire(type: string) { (this.listeners.get(type) ?? []).forEach(listener => listener({ target: this })); }
}

// A picture whose arrival the test decides.
class FakeImage extends FakeElement {
  static made: FakeImage[] = [];
  src = "";
  arrive = () => {};
  private settled = new Promise<void>(resolve => { this.arrive = resolve; });
  constructor() { super(); FakeImage.made.push(this); }
  decode() { return this.settled; }
}

// What the browser keeps for the session; blocked, it refuses, as some private windows do.
let session = new Map<string, string>();
let storageBlocked = false;

function page({ drawing = true, reduced = false, loader = true, plant = false } = {}) {
  FakeImage.made = [];
  const shown = new FakeElement();
  const picture = drawing ? new FakeImage() : null;
  // A small picture inside the scene's SVG, as the home page's plants are.
  const inScene = new FakeElement();
  inScene.setAttribute("href", "/marketing/plant-left.webp");
  const sources = [...(picture ? [picture] : []), ...(plant ? [inScene] : [])];
  const documentListeners = new Map<string, (() => void)[]>();
  vi.stubGlobal("HTMLImageElement", FakeImage);
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => { if (storageBlocked) throw new Error("blocked"); return session.get(key) ?? null; },
    setItem: (key: string, value: string) => { if (storageBlocked) throw new Error("blocked"); session.set(key, value); },
  });
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("document", {
    readyState: "loading",
    fonts: { ready: Promise.resolve() },
    getElementById: (id: string) => (loader && id === "ink-loader" ? shown : null),
    querySelector: () => ({ querySelectorAll: () => sources }),
    addEventListener: (type: string, listener: () => void) => documentListeners.set(type, [...(documentListeners.get(type) ?? []), listener]),
    removeEventListener: () => {},
  });
  // The page carries the script as text, so that is what runs.
  new Function(inkLoaderScript(OPTIONS))();
  const read = () => (documentListeners.get("DOMContentLoaded") ?? []).forEach(listener => listener());
  const asked = (src: string) => FakeImage.made.find(image => image.src === src)!;
  const paper = () => asked(OPTIONS.paper);
  const plantPicture = () => asked("/marketing/plant-left.webp");
  return { state: () => shown.getAttribute("data-state"), picture, read, paper, plantPicture };
}

async function wait(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}

describe("the first-visit loader's script", () => {
  beforeEach(() => { vi.useFakeTimers(); session = new Map(); storageBlocked = false; });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("is JavaScript the browser can run as it stands", () => {
    expect(() => new Function(inkLoaderScript(OPTIONS))).not.toThrow();
  });

  it("shows the loader at once and lifts it when the word is written and the pictures have arrived", async () => {
    const visit = page();
    expect(visit.state()).toBe("writing");
    visit.read();
    visit.picture!.arrive();
    visit.paper().arrive();
    await wait(1000);
    expect(visit.state()).toBe("writing");
    await wait(250);
    expect(visit.state()).toBe("gone");
  });

  it("waits for the drawing after the word is written", async () => {
    const visit = page();
    visit.read();
    visit.paper().arrive();
    await wait(1500);
    expect(visit.state()).toBe("writing");
    visit.picture!.arrive();
    await wait(0);
    expect(visit.state()).toBe("gone");
  });

  it("waits for the paper too", async () => {
    const visit = page();
    visit.read();
    visit.picture!.arrive();
    await wait(1500);
    expect(visit.state()).toBe("writing");
    visit.paper().arrive();
    await wait(0);
    expect(visit.state()).toBe("gone");
  });

  it("waits for the small pictures inside the scene too, even those that arrived before the page was read", async () => {
    const visit = page({ plant: true });
    visit.read();
    visit.picture!.arrive();
    visit.paper().arrive();
    await wait(1500);
    expect(visit.state()).toBe("writing");
    visit.plantPicture().arrive();
    await wait(0);
    expect(visit.state()).toBe("gone");
  });

  it("never stays past its cap, whatever has not arrived", async () => {
    const visit = page();
    visit.read();
    await wait(2999);
    expect(visit.state()).toBe("writing");
    await wait(1);
    expect(visit.state()).toBe("gone");
  });

  it("does not wait for a drawing on a page that has none", async () => {
    const visit = page({ drawing: false });
    visit.read();
    visit.paper().arrive();
    await wait(1250);
    expect(visit.state()).toBe("gone");
  });

  it("with reduced motion, does not hold the page for a motion it does not play", async () => {
    const visit = page({ reduced: true });
    visit.read();
    visit.picture!.arrive();
    visit.paper().arrive();
    await wait(20);
    expect(visit.state()).toBe("gone");
  });

  it("shows once in a browsing session: a reload or the next page opened in full goes straight to the page", () => {
    expect(page().state()).toBe("writing");
    expect(page().state()).toBeNull();
  });

  it("still shows where the browser keeps nothing for the session", () => {
    storageBlocked = true;
    expect(page().state()).toBe("writing");
    expect(page().state()).toBe("writing");
  });

  it("does nothing where the page has no loader", () => {
    expect(() => page({ loader: false })).not.toThrow();
  });
});
