import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The model call that reads a year planner, with Anthropic's client mocked:
 * what is sent (a PDF as a document, a photo upright and within Claude's long
 * edge, the session and the school's Classes), and that every failure comes
 * back as a reason instead of an exception. Its answer is checked in
 * lib/calendar/planner.ts.
 */

const { mockParse, MockAPIError } = vi.hoisted(() => {
  class MockAPIError extends Error {}
  return { mockParse: vi.fn(), MockAPIError };
});
vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    static APIError = MockAPIError;
    messages = { parse: mockParse };
  }
  return { default: Anthropic, AnthropicError: MockAPIError };
});

import { PHOTO_LONG_EDGE, pageBlocks, readPlannerPages } from "./planner-reader";

const CONTEXT = { sessionName: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", classes: ["Nursery", "Class I"] };
const PDF = { contentType: "application/pdf" as const, data: Buffer.from("%PDF-1.4 planner") };
const READING = { saturdays: "all", days: [] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
});
afterEach(() => vi.unstubAllEnvs());

describe("the pages as Claude reads them", () => {
  it("sends a PDF as a document as it is", async () => {
    expect(await pageBlocks([PDF])).toEqual([
      { type: "document", source: { type: "base64", media_type: "application/pdf", data: PDF.data.toString("base64") } },
    ]);
  });

  it("sends a large photo as JPEG within Claude's long edge", async () => {
    const photo = await sharp({ create: { width: 4000, height: 1000, channels: 3, background: "#ffffff" } }).png().toBuffer();
    const [block] = await pageBlocks([{ contentType: "image/png", data: photo }]);
    expect(block).toMatchObject({ type: "image", source: { type: "base64", media_type: "image/jpeg" } });
    const out = await sharp(Buffer.from((block as { source: { data: string } }).source.data, "base64")).metadata();
    expect(out.format).toBe("jpeg");
    expect(out.width).toBe(PHOTO_LONG_EDGE);
    expect(out.height).toBe(Math.round((1000 * PHOTO_LONG_EDGE) / 4000));
  });
});

describe("reading a planner", () => {
  it("asks nothing without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await readPlannerPages([PDF], CONTEXT)).toEqual({ ok: false, reason: "no_key" });
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("sends the pages first, then the session and the school's Classes, and returns the answer", async () => {
    mockParse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: READING });
    expect(await readPlannerPages([PDF], CONTEXT)).toEqual({ ok: true, reading: READING, model: "claude-sonnet-5-5" });
    const request = mockParse.mock.calls[0]![0];
    expect(request.model).toBe("claude-sonnet-5-5");
    expect(request.output_config.effort).toBe("medium");
    expect(request.output_config.format).toBeDefined();
    const content = request.messages[0].content;
    expect(content[0].type).toBe("document");
    expect(content[1]).toEqual({
      type: "text",
      text: "The session: 2026-27, from 2026-04-01 to 2027-03-31.\nThe school's Classes, in order: Nursery, Class I.\n\nRead the planner above.",
    });
  });

  it("comes back with a reason when Claude declines, the answer doesn't parse, or the call fails", async () => {
    mockParse.mockResolvedValueOnce({ stop_reason: "refusal", parsed_output: null });
    expect(await readPlannerPages([PDF], CONTEXT)).toEqual({ ok: false, reason: "refused" });
    mockParse.mockResolvedValueOnce({ stop_reason: "max_tokens", parsed_output: null });
    expect(await readPlannerPages([PDF], CONTEXT)).toEqual({ ok: false, reason: "failed" });
    mockParse.mockRejectedValueOnce(new MockAPIError("overloaded"));
    expect(await readPlannerPages([PDF], CONTEXT)).toEqual({ ok: false, reason: "failed" });
    expect(await readPlannerPages([{ contentType: "image/jpeg", data: Buffer.from("not an image") }], CONTEXT)).toEqual({
      ok: false,
      reason: "failed",
    });
  });
});
