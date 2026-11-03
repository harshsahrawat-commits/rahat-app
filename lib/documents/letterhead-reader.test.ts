import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The model call that reads a school's letterhead from its own paper ("Read
 * it from your paper", pull request 8, part 2), with Anthropic's client
 * mocked: the picture the model sees and the logos are cut from (upright,
 * on white, at exactly the size Claude reads it, so Claude never shrinks it
 * and a box it answers is in this picture's pixels; its size said in words), what the
 * model is told (Rahat's three layouts and four fonts), the words as the look
 * form takes them, and every failure as a reason instead of an exception.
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

import { LETTERHEAD_CANDIDATES, LETTERHEAD_EFFORT, LETTERHEAD_MODEL, MODEL_PRICES } from "@/lib/ai-models";
import { claudePictureSize, HIGH_RES_VISION, visualTokens } from "@/lib/ai-vision";
import { DOCUMENT_FONTS } from "./fonts";
import { LETTERHEAD_PROMPT, letterheadBlocks, letterheadPicture, letterheadWords, NO_LETTERHEAD, readingFromAnswer, readLetterhead, type LetterheadReading } from "./letterhead-reader";
import { LETTERHEAD_LIMITS, LETTERHEAD_PRESETS } from "./look";

const NO_LOGO = { found: false, left: 0, top: 0, right: 0, bottom: 0 };
const READING: LetterheadReading = {
  has_letterhead: true,
  name: "GREEN VALLEY PUBLIC SCHOOL",
  lines: ["Sector 12, Dwarka, New Delhi 110075", "Affiliated to CBSE, Affiliation No. 2739999"],
  layout: "centred",
  school_logo: { found: true, left: 560, top: 40, right: 680, bottom: 160 },
  board_logo: NO_LOGO,
  font: "tinos",
};
const USAGE = { input_tokens: 3100, output_tokens: 420 };
/** The model's response, its answer given as the text it would write. */
const answered = (answer: unknown, stop_reason = "end_turn") => ({
  stop_reason,
  content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }],
  usage: USAGE,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
});
afterEach(() => vi.unstubAllEnvs());

describe("the picture Rahat reads and cuts the logos from", () => {
  it("is a JPEG at the size Claude reads it, upright, on white, with its size", async () => {
    const tall = await sharp({ create: { width: 1000, height: 4000, channels: 4, background: "#00000000" } }).png().toBuffer();
    const picture = await letterheadPicture(tall);
    expect(picture.height).toBe(HIGH_RES_VISION.maxEdge);
    expect(picture.width).toBe(Math.round((1000 * HIGH_RES_VISION.maxEdge) / 4000));
    const meta = await sharp(picture.jpeg).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: picture.width, height: picture.height });
    // See-through paper is white, not black.
    const { data } = await sharp(picture.jpeg).raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(240);
  });

  it("brings an A4 page under Claude's token limit too, where its long edge alone would leave it to be shrunk again", async () => {
    // A page scanned at 300 dots to the inch: brought to 2,576 pixels tall it would still be 6,072 visual tokens.
    const page = await sharp({ create: { width: 2481, height: 3508, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();
    const picture = await letterheadPicture(page);
    expect(visualTokens(picture.width, picture.height)).toBeLessThanOrEqual(HIGH_RES_VISION.maxTokens);
    expect({ width: picture.width, height: picture.height }).toEqual(claudePictureSize(2481, 3508));
    expect(claudePictureSize(picture.width, picture.height)).toEqual({ width: picture.width, height: picture.height });
  });

  it("turns a sideways photo upright and leaves a small one its size", async () => {
    const sideways = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#ffffff" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const picture = await letterheadPicture(sideways);
    expect([picture.width, picture.height]).toEqual([200, 300]);
  });

  it("goes to the model with its size in words, which the logo boxes are measured in, refused rather than shrunk", () => {
    const blocks = letterheadBlocks({ jpeg: Buffer.from("jpeg"), width: 1414, height: 2000 });
    expect(blocks[0]).toEqual({
      type: "image",
      source: { type: "base64", media_type: "image/jpeg", data: Buffer.from("jpeg").toString("base64") },
      transformations: { oversized_image: "error" },
    });
    expect(blocks[1]).toEqual({ type: "text", text: "This picture is 1414 pixels wide and 2000 pixels tall. Read the letterhead at its top." });
  });
});

describe("what the model is told", () => {
  it("names Rahat's three layouts and four fonts by the keys the answer uses", () => {
    for (const preset of LETTERHEAD_PRESETS) expect(LETTERHEAD_PROMPT).toContain(`${preset}:`);
    for (const font of Object.keys(DOCUMENT_FONTS)) expect(LETTERHEAD_PROMPT).toContain(font);
  });

  it("keeps a child's details, the page's title and dates out of the letterhead, and never guesses", () => {
    expect(LETTERHEAD_PROMPT).toContain("anything written about a child");
    expect(LETTERHEAD_PROMPT).toContain("the page's own title");
    expect(LETTERHEAD_PROMPT).toContain("Never guess");
  });
});

describe("the reading", () => {
  const picture = { jpeg: Buffer.from("jpeg"), width: 1414, height: 2000 };

  it("is one call on the letterhead's model and effort, answering the reading and the tokens", async () => {
    mockCreate.mockResolvedValue(answered(READING));
    const read = await readLetterhead(picture);
    expect(read).toEqual({ ok: true, reading: READING, model: LETTERHEAD_MODEL, usage: { inputTokens: 3100, outputTokens: 420 } });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const request = mockCreate.mock.calls[0]![0];
    expect(request).toMatchObject({ model: LETTERHEAD_MODEL, system: LETTERHEAD_PROMPT, output_config: { effort: LETTERHEAD_EFFORT } });
    expect(request.output_config.format).toBeDefined();
    expect(request.max_tokens).toBeLessThanOrEqual(16000);
    expect(request.messages[0].content).toEqual(letterheadBlocks(picture));
  });

  it("reads on another of the compared models, or at another effort, when the by-hand check names one", async () => {
    mockCreate.mockResolvedValue(answered(READING));
    expect(LETTERHEAD_CANDIDATES).toContain(LETTERHEAD_MODEL);
    for (const model of LETTERHEAD_CANDIDATES) {
      mockCreate.mockClear();
      expect(await readLetterhead(picture, model)).toMatchObject({ ok: true, model });
      expect(mockCreate.mock.calls[0]![0]).toMatchObject({ model, output_config: { effort: LETTERHEAD_EFFORT } });
      expect(MODEL_PRICES[model], model).toBeDefined();
    }
    mockCreate.mockClear();
    await readLetterhead(picture, LETTERHEAD_MODEL, "low");
    expect(mockCreate.mock.calls[0]![0]).toMatchObject({ output_config: { effort: "low" } });
  });

  it("answers a reason, never an exception: no key, a refusal, no answer, a failure", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await readLetterhead(picture)).toEqual({ ok: false, reason: "no_key" });
    expect(mockCreate).not.toHaveBeenCalled();
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    // A refusal is known before its answer is read, which may not fit the shape.
    mockCreate.mockResolvedValueOnce(answered({ has_letterhead: true, layout: "" }, "refusal"));
    expect(await readLetterhead(picture)).toEqual({ ok: false, reason: "refused" });
    mockCreate.mockResolvedValueOnce(answered(`{"has_letterhead": true, "name": "GREEN`, "max_tokens"));
    expect(await readLetterhead(picture)).toEqual({ ok: false, reason: "failed" });
    mockCreate.mockResolvedValueOnce(answered({ ...READING, layout: "banner" }));
    expect(await readLetterhead(picture)).toEqual({ ok: false, reason: "failed" });
    mockCreate.mockResolvedValueOnce({ stop_reason: "end_turn", content: [], usage: USAGE });
    expect(await readLetterhead(picture)).toEqual({ ok: false, reason: "failed" });
    mockCreate.mockRejectedValueOnce(new MockAPIError("overloaded"));
    expect(await readLetterhead(picture)).toEqual({ ok: false, reason: "failed" });
    mockCreate.mockRejectedValueOnce(new Error("socket"));
    expect(await readLetterhead(picture)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("a page with no letterhead", () => {
  const picture = { jpeg: Buffer.from("jpeg"), width: 1294, height: 1792 };

  it("is told what to fill in, since every choice needs an answer", () => {
    expect(LETTERHEAD_PROMPT).toContain("False otherwise, and then the name is empty, there are no lines, the layout is centred, both logos are not found and the font is tinos.");
  });

  it("is taken whatever its layout and font say, as the second paid run's Haiku answered one", async () => {
    const odd = { has_letterhead: false, name: "", lines: [], layout: "", school_logo: { found: false }, board_logo: null, font: "none" };
    expect(readingFromAnswer(JSON.stringify(odd))).toEqual(NO_LETTERHEAD);
    mockCreate.mockResolvedValueOnce(answered(odd));
    expect(await readLetterhead(picture)).toEqual({ ok: true, reading: NO_LETTERHEAD, model: LETTERHEAD_MODEL, usage: { inputTokens: 3100, outputTokens: 420 } });
  });

  it("is kept as answered when the answer fits, and a letterhead's answer must fit", () => {
    const fits = { ...NO_LETTERHEAD, font: "arimo" };
    expect(readingFromAnswer(JSON.stringify(fits))).toEqual(fits);
    expect(readingFromAnswer(JSON.stringify({ ...READING, font: "none" }))).toBeNull();
    expect(readingFromAnswer("not an answer")).toBeNull();
    expect(readingFromAnswer("null")).toBeNull();
  });
});

describe("the words as the look form takes them", () => {
  it("keeps the name, lines, layout and font as read", () => {
    expect(letterheadWords(READING)).toEqual({ preset: "centred", name: "GREEN VALLEY PUBLIC SCHOOL", lines: READING.lines, font: "tinos" });
  });

  it("folds spaces, drops empty lines, and cuts to what a letterhead holds", () => {
    const words = letterheadWords({
      ...READING,
      name: `  Green\u0000  Valley ${"x".repeat(200)}`,
      lines: ["  one\n line ", "", "   ", "two", "three", "four", "y".repeat(200)],
      layout: "two_logos",
      font: "arimo",
    });
    expect(words.name.startsWith("Green Valley x")).toBe(true);
    expect(words.name).toHaveLength(LETTERHEAD_LIMITS.name);
    expect(words.lines).toEqual(["one line", "two", "three"]);
    expect(words).toMatchObject({ preset: "two_logos", font: "arimo" });
    expect(letterheadWords({ ...READING, lines: ["z".repeat(200)] }).lines[0]).toHaveLength(LETTERHEAD_LIMITS.line);
  });
});
