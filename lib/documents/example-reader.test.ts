import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The model call that reads a school's own report card ("Show Rahat your
 * card", pull request 8), with Anthropic's client mocked: what is sent (a PDF
 * as a document, a photo upright and within Claude's long edge, a Word file's
 * words as HTML), what the model is told (every record Rahat has, by key),
 * and that every failure comes back as a reason instead of an exception. Its
 * answer is made a layout in example-layout.ts.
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

import { EXAMPLE_CARD_CANDIDATES, EXAMPLE_CARD_MODEL, EXAMPLE_DOCUMENT_CANDIDATES, EXAMPLE_DOCUMENT_EFFORT, EXAMPLE_DOCUMENT_MODEL, MODEL_PRICES } from "@/lib/ai-models";
import { FIELDS } from "./fields";
import { cardBlocks, documentBlocks, documentPrompt, PHOTO_LONG_EDGE, readExampleCard, readExampleDocument, SYSTEM_PROMPT } from "./example-reader";
import { SCHOOL_DOCUMENT_KINDS } from "./school-documents";

const PDF = { kind: "pdf" as const, data: Buffer.from("%PDF-1.4 card") };
const READING = { is_card: true, blocks: [], unplaced: [] };
const USAGE = { input_tokens: 5200, output_tokens: 6100 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
});
afterEach(() => vi.unstubAllEnvs());

describe("the card as the model reads it", () => {
  it("sends a PDF as a document as it is", async () => {
    const [doc, ask] = await cardBlocks(PDF);
    expect(doc).toEqual({ type: "document", source: { type: "base64", media_type: "application/pdf", data: PDF.data.toString("base64") } });
    expect(ask).toEqual({ type: "text", text: "Rebuild the report card above as a layout." });
  });

  it("sends a large photo as JPEG within Claude's long edge", async () => {
    const photo = await sharp({ create: { width: 1000, height: 4000, channels: 4, background: "#ffffff00" } }).png().toBuffer();
    const [block] = await cardBlocks({ kind: "image", data: photo });
    expect(block).toMatchObject({ type: "image", source: { type: "base64", media_type: "image/jpeg" } });
    const out = await sharp(Buffer.from((block as { source: { data: string } }).source.data, "base64")).metadata();
    expect(out.format).toBe("jpeg");
    expect(out.height).toBe(PHOTO_LONG_EDGE);
    expect(out.width).toBe(Math.round((1000 * PHOTO_LONG_EDGE) / 4000));
  });

  it("sends a Word file's words and tables as HTML, saying its page header is not there", async () => {
    const [block] = await cardBlocks({ kind: "html", html: "<table><tr><td>Name</td></tr></table>" });
    expect(block).toMatchObject({ type: "text" });
    const text = (block as { text: string }).text;
    expect(text).toContain("<card>\n<table><tr><td>Name</td></tr></table>\n</card>");
    expect(text).toContain("page header is not included");
  });
});

describe("what the model is told", () => {
  it("names every record Rahat can fill, by its key", () => {
    for (const f of FIELDS) expect(SYSTEM_PROMPT).toContain(`- ${f.key}: ${f.label}`);
  });

  it("says never to copy a child's details and never to guess", () => {
    expect(SYSTEM_PROMPT).toContain("Never copy one child's details into the layout");
    expect(SYSTEM_PROMPT).toContain("Never guess.");
  });
});

describe("reading a card", () => {
  it("asks nothing without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await readExampleCard(PDF)).toEqual({ ok: false, reason: "no_key" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("makes one call on the card's model (Opus 5.5, the owner's pick) and effort, and returns the reading with the tokens it used", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(READING) }], usage: USAGE });
    expect(EXAMPLE_CARD_MODEL).toBe("claude-opus-5-5");
    expect(await readExampleCard(PDF)).toEqual({
      ok: true,
      reading: READING,
      model: "claude-opus-5-5",
      usage: { inputTokens: 5200, outputTokens: 6100 },
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const request = mockCreate.mock.calls[0]![0];
    expect(request.model).toBe("claude-opus-5-5");
    expect(request.output_config.effort).toBe("low");
    expect(request.output_config.format).toBeDefined();
    expect(request.system).toBe(SYSTEM_PROMPT);
    expect(request.max_tokens).toBeLessThanOrEqual(21000);
    expect(request.messages[0].content[0].type).toBe("document");
  });

  it("reads on another of the compared models, or at another effort, when the by-hand check names one", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(READING) }], usage: USAGE });
    for (const model of EXAMPLE_CARD_CANDIDATES) {
      mockCreate.mockClear();
      expect(await readExampleCard(PDF, model)).toMatchObject({ ok: true, model });
      expect(mockCreate.mock.calls[0]![0]).toMatchObject({ model, output_config: { effort: "low" } });
    }
    expect(EXAMPLE_CARD_CANDIDATES).toContain(EXAMPLE_CARD_MODEL);
    mockCreate.mockClear();
    await readExampleCard(PDF, EXAMPLE_CARD_MODEL, "medium");
    expect(mockCreate.mock.calls[0]![0]).toMatchObject({ model: "claude-opus-5-5", output_config: { effort: "medium" } });
    for (const model of EXAMPLE_CARD_CANDIDATES) expect(MODEL_PRICES[model], model).toBeDefined();
  });

  it("comes back with a reason when the model declines, the answer doesn't parse, or the call fails", async () => {
    mockCreate.mockResolvedValueOnce({ stop_reason: "refusal", content: [], usage: USAGE });
    expect(await readExampleCard(PDF)).toEqual({ ok: false, reason: "refused" });
    mockCreate.mockResolvedValueOnce({ stop_reason: "max_tokens", content: [], usage: USAGE });
    expect(await readExampleCard(PDF)).toEqual({ ok: false, reason: "failed" });
    mockCreate.mockResolvedValueOnce({ stop_reason: "end_turn", content: [{ type: "text", text: '{"is_card":1}' }], usage: USAGE });
    expect(await readExampleCard(PDF)).toEqual({ ok: false, reason: "failed" });
    mockCreate.mockRejectedValueOnce(new MockAPIError("overloaded"));
    expect(await readExampleCard(PDF)).toEqual({ ok: false, reason: "failed" });
    mockCreate.mockRejectedValueOnce(new Error("socket hang up"));
    expect(await readExampleCard(PDF)).toEqual({ ok: false, reason: "failed" });
  });

  it("comes back with a reason when a photo can't be read", async () => {
    expect(await readExampleCard({ kind: "image", data: Buffer.from("not a picture") })).toEqual({ ok: false, reason: "failed" });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe("reading one of the school's other documents", () => {
  it("asks about the document, not a report card, and keeps a Word file's words inside <document>", async () => {
    const [, ask] = await documentBlocks(PDF);
    expect(ask).toEqual({ type: "text", text: "Rebuild the document above as a layout." });
    const [block] = await documentBlocks({ kind: "html", html: "<p>This is to certify that</p>" });
    const text = (block as { text: string }).text;
    expect(text).toContain("<document>\n<p>This is to certify that</p>\n</document>");
    expect(text).toContain("Rebuild this document as a layout.");
    expect(text).not.toContain("report card");
  });

  it("tells the model the kind the admin said, every record by key, and the same never-copy and never-guess rules", () => {
    const said = {
      certificate: "a certificate the school issues for one child",
      letter: "a letter the school writes",
      circular: "a circular or notice",
      form: "a form the school hands out",
      other: "a document the school uses",
    };
    for (const kind of SCHOOL_DOCUMENT_KINDS) {
      const prompt = documentPrompt(kind);
      expect(prompt).toContain(`says it is ${said[kind]}`);
      for (const f of FIELDS) expect(prompt).toContain(`- ${f.key}: ${f.label}`);
      expect(prompt).toContain("Never copy one child's details into the layout");
      expect(prompt).toContain("Never guess.");
      expect(prompt).toContain("answer is_document false");
      expect(prompt).not.toContain("is_card");
    }
  });

  it("names the places a certificate leaves inside its sentences", () => {
    const prompt = documentPrompt("certificate");
    expect(prompt).toContain('"son/daughter of", "S/o", "D/o" or "Father\'s name" is child.father');
    expect(prompt).toContain('"studying in Class" is child.class');
    expect(prompt).toContain('"Date of admission" is child.joined');
    // CBSE's "Date of first admission in the school with Class" is the first admission's day and its Class (#1873).
    expect(prompt).toContain('"Date of first admission in the school with Class" is child.joined, then the printed words ", Class ", then child.joined_class');
    expect(prompt).toContain('"Class to which admitted" or "Class at admission" is child.joined_class');
    // A transfer certificate's leaving lines are records once the office has recorded the leaving (#749), no longer places left empty.
    expect(prompt).toContain('"Date on which the pupil\'s name was struck off the rolls", "Date of leaving" or "Date the pupil left the school" is child.left_on');
    expect(prompt).toContain('"Reason for leaving" is child.leaving_reason');
    // A character certificate's "from ... to ..." sentence ends on the same recorded last day (#749).
    expect(prompt).toContain('the two dates of "was a student of this school from ... to ..." are child.joined and child.left_on');
    expect(prompt).not.toContain("a reason for leaving, the date the child left");
    expect(prompt).toContain("any other date line, such as \"Date:\" or \"Dated\", is card.today");
    // A date a parent or child writes when signing stays empty (#519: a consent form's signature date was filled with today's).
    expect(prompt).toContain("except a date beside a parent's or a child's signature, which they write themselves when they sign, so it stays empty");
    expect(SYSTEM_PROMPT).not.toContain("beside a parent's or a child's signature");
  });

  it("makes one call on the documents' model and effort with the kind's instructions", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ is_document: true, blocks: [], unplaced: [] }) }], usage: USAGE });
    expect(await readExampleDocument(PDF, "letter")).toEqual({
      ok: true,
      reading: { is_document: true, blocks: [], unplaced: [] },
      model: EXAMPLE_DOCUMENT_MODEL,
      usage: { inputTokens: 5200, outputTokens: 6100 },
    });
    const request = mockCreate.mock.calls[0]![0];
    expect(request.model).toBe(EXAMPLE_DOCUMENT_MODEL);
    expect(request.output_config.effort).toBe(EXAMPLE_DOCUMENT_EFFORT);
    expect(request.system).toBe(documentPrompt("letter"));
    expect(request.messages[0].content[1]).toEqual({ type: "text", text: "Rebuild the document above as a layout." });
    for (const { model } of EXAMPLE_DOCUMENT_CANDIDATES) expect(MODEL_PRICES[model], model).toBeDefined();
  });

  it("comes back with a reason, never an exception", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await readExampleDocument(PDF, "form")).toEqual({ ok: false, reason: "no_key" });
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    mockCreate.mockResolvedValueOnce({ stop_reason: "refusal", content: [], usage: USAGE });
    expect(await readExampleDocument(PDF, "form")).toEqual({ ok: false, reason: "refused" });
    mockCreate.mockRejectedValueOnce(new Error("socket hang up"));
    expect(await readExampleDocument(PDF, "form")).toEqual({ ok: false, reason: "failed" });
  });
});
