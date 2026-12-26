import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The model call that reads a book's title and author from a photo
 * (docs/library.md, part 11), with Anthropic's client mocked: the picture the
 * model is sent, what counts as a book, and every failure as a reason instead
 * of an exception. What each model really reads is the by-hand comparison
 * (photo-reader.live.test.ts).
 */

const { mockCreate, MockAPIError } = vi.hoisted(() => {
  class MockAPIError extends Error {}
  return { mockCreate: vi.fn(), MockAPIError };
});
vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    static APIError = MockAPIError;
    messages = { create: mockCreate };
  }
  return { default: Anthropic, AnthropicError: MockAPIError };
});

import { BOOK_PHOTO_CANDIDATES, BOOK_PHOTO_EFFORT, BOOK_PHOTO_MODEL, MODEL_PRICES } from "@/lib/ai-models";
import { visualTokens } from "@/lib/ai-vision";
import { BOOK_PHOTO_PROMPT, BOOK_PHOTO_SIZE, bookPicture, readBookPhoto } from "./photo-reader";

const PICTURE = { jpeg: Buffer.from("jpeg"), width: 900, height: 1200 };
const answered = (answer: unknown, stop_reason = "end_turn") => ({
  stop_reason,
  content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }],
  usage: { input_tokens: 2100, output_tokens: 60 },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
});
afterEach(() => vi.unstubAllEnvs());

describe("reading a book's title and author from a photo", () => {
  it("check 2: a photo of The Blue Umbrella gives its title and its author", async () => {
    mockCreate.mockResolvedValue(answered({ is_book: true, title: " The  Blue Umbrella ", author: "Ruskin Bond" }));
    expect(await readBookPhoto(PICTURE)).toEqual({
      ok: true,
      book: { title: "The Blue Umbrella", author: "Ruskin Bond" },
      model: BOOK_PHOTO_MODEL,
      usage: { inputTokens: 2100, outputTokens: 60 },
    });
    const sent = mockCreate.mock.calls[0]![0];
    expect(sent).toMatchObject({ model: BOOK_PHOTO_MODEL, system: BOOK_PHOTO_PROMPT, output_config: { effort: BOOK_PHOTO_EFFORT } });
    expect(sent.messages[0].content[0].source).toEqual({ type: "base64", media_type: "image/jpeg", data: Buffer.from("jpeg").toString("base64") });
  });

  it("check 2: a Hindi book keeps its title and author in Hindi", async () => {
    mockCreate.mockResolvedValue(answered({ is_book: true, title: "नीली छतरी", author: "रस्किन बॉन्ड" }));
    expect(await readBookPhoto(PICTURE)).toMatchObject({ ok: true, book: { title: "नीली छतरी", author: "रस्किन बॉन्ड" } });
  });

  it("a book that prints no author gives its title alone", async () => {
    mockCreate.mockResolvedValue(answered({ is_book: true, title: "Mathematics, Class 6", author: "" }));
    expect(await readBookPhoto(PICTURE)).toMatchObject({ ok: true, book: { title: "Mathematics, Class 6", author: "" } });
  });

  it("a photo of something else, or of a title that can't be read, fills in nothing", async () => {
    mockCreate.mockResolvedValueOnce(answered({ is_book: false, title: "Lunch box", author: "" }));
    expect(await readBookPhoto(PICTURE)).toMatchObject({ ok: true, book: null });
    mockCreate.mockResolvedValueOnce(answered({ is_book: true, title: "  ", author: "Ruskin Bond" }));
    expect(await readBookPhoto(PICTURE)).toMatchObject({ ok: true, book: null });
  });

  it("a title longer than the library keeps is cut to 200 letters", async () => {
    mockCreate.mockResolvedValue(answered({ is_book: true, title: "a".repeat(250), author: "" }));
    const read = await readBookPhoto(PICTURE);
    expect(read.ok && read.book?.title).toHaveLength(200);
  });

  it("says why when there is no key, the model refuses, the answer is broken or the call fails, and never throws", async () => {
    mockCreate.mockResolvedValueOnce(answered("", "refusal"));
    expect(await readBookPhoto(PICTURE)).toEqual({ ok: false, reason: "refused" });
    mockCreate.mockResolvedValueOnce(answered('{"is_book": tr', "max_tokens"));
    expect(await readBookPhoto(PICTURE)).toEqual({ ok: false, reason: "failed" });
    mockCreate.mockRejectedValueOnce(new MockAPIError("overloaded"));
    expect(await readBookPhoto(PICTURE)).toEqual({ ok: false, reason: "failed" });
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await readBookPhoto(PICTURE)).toEqual({ ok: false, reason: "no_key" });
    expect(mockCreate).toHaveBeenCalledTimes(3);
  });

  it("sends a sideways phone photo upright, and small enough that a reading stays cheap", async () => {
    const sideways = await sharp({ create: { width: 1920, height: 1440, channels: 3, background: "#ffffff" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const picture = await bookPicture(sideways);
    expect(picture.height).toBeGreaterThan(picture.width);
    expect(visualTokens(picture.width, picture.height)).toBeLessThanOrEqual(BOOK_PHOTO_SIZE.maxTokens);
    expect(await sharp(picture.jpeg).metadata()).toMatchObject({ format: "jpeg", width: picture.width, height: picture.height });
  });

  it("has a price for each model it is compared on, so the comparison can say what it cost", () => {
    expect(BOOK_PHOTO_CANDIDATES).toContain(BOOK_PHOTO_MODEL);
    for (const model of BOOK_PHOTO_CANDIDATES) expect(MODEL_PRICES[model]).toBeDefined();
  });
});
