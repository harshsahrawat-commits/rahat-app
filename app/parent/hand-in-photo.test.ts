import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrepare } = vi.hoisted(() => ({ mockPrepare: vi.fn() }));
vi.mock("@/components/documents/slides/picture", () => ({ prepareSlidePicture: mockPrepare }));

import { readyToHandIn } from "./hand-in-photo";

// The browser's own redrawing is mocked: what is tested is which file goes, under which name.
const SMALLER = new Blob(["smaller"], { type: "image/jpeg" });
/** What she chose, heavier than what the browser makes of it. */
const chosen = (name: string, type?: string) => new File(["a photo as heavy as a phone takes it"], name, type ? { type } : undefined);

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe("a family's photo of finished homework, before it is sent", () => {
  it("goes smaller, and a PNG turned into a JPEG is named as one", async () => {
    mockPrepare.mockResolvedValue({ ok: true, blob: SMALLER, type: "image/jpeg" });
    expect(await readyToHandIn(chosen("Page 12.jpg", "image/jpeg"), "image/jpeg")).toEqual({ blob: SMALLER, type: "image/jpeg", name: "Page 12.jpg" });
    expect((await readyToHandIn(chosen("Page 12.png", "image/png"), "image/png")).name).toBe("Page 12.jpg");
  });

  it("a photo she got through WhatsApp, small already, goes as she has it when redrawing would only make it heavier or no lighter", async () => {
    const photo = new File(["212 KB"], "Page 12.png", { type: "image/png" });
    const asItIs = { blob: photo, type: "image/png", name: "Page 12.png" };
    mockPrepare.mockResolvedValue({ ok: true, blob: new Blob(["257 KB, heavier"]), type: "image/jpeg" });
    expect(await readyToHandIn(photo, "image/png")).toEqual(asItIs);
    mockPrepare.mockResolvedValue({ ok: true, blob: new Blob(["212 kb"]), type: "image/jpeg" });
    expect(await readyToHandIn(photo, "image/png")).toEqual(asItIs);
  });

  it("goes as it is when the browser cannot redraw it, and a PDF always does", async () => {
    mockPrepare.mockResolvedValue({ ok: false, error: "unreadable" });
    const photo = chosen("Page 12.jpg", "image/jpeg");
    expect(await readyToHandIn(photo, "image/jpeg")).toEqual({ blob: photo, type: "image/jpeg", name: "Page 12.jpg" });
    const pdf = new File(["%PDF"], "Sums.pdf", { type: "application/pdf" });
    expect(await readyToHandIn(pdf, "application/pdf")).toEqual({ blob: pdf, type: "application/pdf", name: "Sums.pdf" });
    expect(mockPrepare).toHaveBeenCalledTimes(1);
  });

  it("is read by the type its name gives when the browser names none", async () => {
    mockPrepare.mockResolvedValue({ ok: true, blob: SMALLER, type: "image/jpeg" });
    await readyToHandIn(chosen("Page 12.jpeg"), "image/jpeg");
    expect((mockPrepare.mock.calls[0]![0] as Blob).type).toBe("image/jpeg");
  });

  // The redrawing itself, on a stand-in for the browser's canvas: the size each picture is redrawn at.
  it.each([
    ["a phone's photo of one page, 3,000 by 4,000", 3000, 4000, [1440, 1920]],
    ["the same page held sideways", 4000, 3000, [1920, 1440]],
    ["five pages joined into one long picture, 1,080 by 12,000, keeps every pixel, or its words could not be read", 1080, 12000, [1080, 12000]],
    ["a small photo is never made larger", 600, 800, [600, 800]],
    ["a picture longer than a phone can redraw whole comes down to what it can", 2000, 40000, [894, 17889]],
  ])("%s", async (_picture, width, height, drawn) => {
    const { prepareSlidePicture } = await vi.importActual<typeof import("@/components/documents/slides/picture")>("@/components/documents/slides/picture");
    mockPrepare.mockImplementation(prepareSlidePicture);
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: () => {}, fillRect: () => {} }), toBlob: (done: (b: Blob) => void) => done(SMALLER) };
    vi.stubGlobal("createImageBitmap", async () => ({ width, height, close: () => {} }));
    vi.stubGlobal("document", { createElement: () => canvas });
    const ready = await readyToHandIn(chosen("Page 12.jpg", "image/jpeg"), "image/jpeg");
    expect(ready.blob).toBe(SMALLER);
    expect([canvas.width, canvas.height]).toEqual(drawn);
  });
});
