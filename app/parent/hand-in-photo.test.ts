import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrepare } = vi.hoisted(() => ({ mockPrepare: vi.fn() }));
vi.mock("@/components/documents/slides/picture", () => ({ prepareSlidePicture: mockPrepare }));

import { readyToHandIn } from "./hand-in-photo";

// The browser's own redrawing is mocked: what is tested is which file goes, under which name.
const SMALLER = new Blob(["smaller"], { type: "image/jpeg" });

beforeEach(() => vi.clearAllMocks());

describe("a family's photo of finished homework, before it is sent", () => {
  it("goes smaller, and a PNG turned into a JPEG is named as one", async () => {
    mockPrepare.mockResolvedValue({ ok: true, blob: SMALLER, type: "image/jpeg" });
    expect(await readyToHandIn(new File(["big"], "Page 12.jpg", { type: "image/jpeg" }), "image/jpeg")).toEqual({ blob: SMALLER, type: "image/jpeg", name: "Page 12.jpg" });
    expect((await readyToHandIn(new File(["big"], "Page 12.png", { type: "image/png" }), "image/png")).name).toBe("Page 12.jpg");
  });

  it("goes as it is when the browser cannot redraw it, and a PDF always does", async () => {
    mockPrepare.mockResolvedValue({ ok: false, error: "unreadable" });
    const photo = new File(["big"], "Page 12.jpg", { type: "image/jpeg" });
    expect(await readyToHandIn(photo, "image/jpeg")).toEqual({ blob: photo, type: "image/jpeg", name: "Page 12.jpg" });
    const pdf = new File(["%PDF"], "Sums.pdf", { type: "application/pdf" });
    expect(await readyToHandIn(pdf, "application/pdf")).toEqual({ blob: pdf, type: "application/pdf", name: "Sums.pdf" });
    expect(mockPrepare).toHaveBeenCalledTimes(1);
  });

  it("is read by the type its name gives when the browser names none", async () => {
    mockPrepare.mockResolvedValue({ ok: true, blob: SMALLER, type: "image/jpeg" });
    await readyToHandIn(new File(["big"], "Page 12.jpeg"), "image/jpeg");
    expect((mockPrepare.mock.calls[0]![0] as Blob).type).toBe("image/jpeg");
  });
});
