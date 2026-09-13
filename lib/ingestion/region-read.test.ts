import { describe, expect, it, vi } from "vitest";
import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import sharp from "sharp";
import { CROP_READ_MODEL } from "@/lib/ai-models";
import type { ExtractedField, FieldKey } from "./fields";
import {
  arbitrateField,
  blindReadAgrees,
  cropRegion,
  orientImage,
  readCropsBlind,
} from "./region-read";

const solid = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#ffffff" } })
    .jpeg()
    .toBuffer();

// A stub Anthropic whose messages.parse resolves to a fixed structured reply.
function stubClient(reply: unknown) {
  const parse = vi.fn().mockResolvedValue(reply);
  return { client: { messages: { parse } } as unknown as Anthropic, parse };
}

function region(x: number, y: number, w: number, h: number) {
  return { page: 1, box: { x, y, w, h } };
}

function fieldOf(value: string): ExtractedField {
  return { value, confidence: 0, grounded: false, source_region: region(0.25, 0.25, 0.5, 0.5) };
}

describe("orientImage — EXIF-normalize once, report oriented dimensions", () => {
  it("returns the oriented buffer and its pixel dimensions", async () => {
    const { oriented, width, height } = await orientImage(await solid(200, 100));
    expect(width).toBe(200);
    expect(height).toBe(100);
    expect(oriented.length).toBeGreaterThan(0);
  });
});

describe("cropRegion — padded crop math out of an oriented image", () => {
  it("crops the padded region and returns a JPEG buffer", async () => {
    const { oriented, width, height } = await orientImage(await solid(200, 100));
    const crop = await cropRegion(oriented, region(0.25, 0.25, 0.5, 0.5), width, height);
    expect(crop).not.toBeNull();
    const meta = await sharp(crop!).metadata();
    // x: round((0.25-0.015)*200)=47 .. round((0.75+0.015)*200)=153 → 106
    // y: round((0.25-0.008)*100)=24 .. round((0.75+0.008)*100)=76  → 52
    expect(meta.width).toBe(106);
    expect(meta.height).toBe(52);
    expect(meta.format).toBe("jpeg");
  });

  it("returns null when the padded region is under the 4px guard", async () => {
    const { oriented, width, height } = await orientImage(await solid(100, 100));
    // w: round((0.5+0.015)*100)-round((0.5-0.015)*100)=52-49=3 (<4) → null
    const crop = await cropRegion(oriented, region(0.5, 0.5, 0, 0), width, height);
    expect(crop).toBeNull();
  });
});

describe("readCropsBlind — one structured, blind call over N crops", () => {
  it("returns one reading per crop, in order, and calls the arbiter model constrained", async () => {
    const { client, parse } = stubClient({
      parsed_output: { readings: [{ text: "13" }, { text: null }] },
      stop_reason: "end_turn",
    });
    const out = await readCropsBlind(client, [Buffer.from("a"), Buffer.from("b")]);
    expect(out).toEqual(["13", null]);

    const args = parse.mock.calls[0]![0] as Record<string, unknown>;
    expect(args.model).toBe(CROP_READ_MODEL);
    expect(args.max_tokens).toBe(2000);
    expect(args.thinking).toBeUndefined(); // thinking OFF for constrained output
    // Blind: no field name / expected value anywhere in the request.
    expect(JSON.stringify(args)).not.toMatch(/father|admission|date_of_birth|expected/i);
  });

  it("throws on a reading-count mismatch (treated as a soft failure by callers)", async () => {
    const { client } = stubClient({
      parsed_output: { readings: [{ text: "only one" }] },
      stop_reason: "end_turn",
    });
    await expect(
      readCropsBlind(client, [Buffer.from("a"), Buffer.from("b")]),
    ).rejects.toBeInstanceOf(AnthropicError);
  });

  it("throws when the model returns no parsed_output", async () => {
    const { client } = stubClient({ parsed_output: null, stop_reason: "max_tokens" });
    await expect(readCropsBlind(client, [Buffer.from("a")])).rejects.toBeInstanceOf(
      AnthropicError,
    );
  });
});

describe("blindReadAgrees — reuses the shipped grounding comparators, blind", () => {
  it("agrees when the crop text carries the value", () => {
    expect(blindReadAgrees("full_name", "AROHI SEN", "AROHI SEN")).toBe(true);
  });

  it("never agrees on a null (unreadable) read", () => {
    expect(blindReadAgrees("admission_no", "707", null)).toBe(false);
  });

  it("uses the date-aware compare for DOB (same date, different spelling)", () => {
    expect(blindReadAgrees("date_of_birth", "2017-10-31", "31 OCT 2017")).toBe(true);
    expect(blindReadAgrees("date_of_birth", "2017-10-30", "31 OCT 2017")).toBe(false);
  });

  it("grounds a mobile from a merged father/mother cell via rule 2", () => {
    expect(blindReadAgrees("father_mobile", "9911002772", "9911002772/7701942213")).toBe(true);
  });

  it("does not agree with a value the crop does not contain (fabrication stays caught)", () => {
    expect(blindReadAgrees("full_name", "RAJESH KUMAR", "AROHI SEN")).toBe(false);
  });
});

describe("arbitrateField — folds one blind read into a field", () => {
  const AT = "2026-07-21T00:00:00.000Z";

  it("agree → grounds via region_read at 0.7, records the read", () => {
    const out = arbitrateField("full_name", fieldOf("AROHI SEN"), "AROHI SEN", AT);
    expect(out.grounded).toBe(true);
    expect(out.grounded_via).toBe("region_read");
    expect(out.confidence).toBe(0.7);
    expect(out.region_read).toEqual({ text: "AROHI SEN", model: CROP_READ_MODEL, at: AT });
  });

  it("disagree → stays ungrounded, but the read is recorded as evidence", () => {
    const out = arbitrateField("full_name", fieldOf("AROHI SEN"), "SOMETHING ELSE", AT);
    expect(out.grounded).toBe(false);
    expect(out.grounded_via).toBeUndefined();
    expect(out.confidence).toBe(0);
    expect(out.region_read?.text).toBe("SOMETHING ELSE");
  });

  it("null read → stays ungrounded, records text null", () => {
    const out = arbitrateField("admission_no", fieldOf("707123"), null, AT);
    expect(out.grounded).toBe(false);
    expect(out.region_read?.text).toBeNull();
  });

  it("agree on a malformed value → grounds but the format penalty halves confidence", () => {
    // 9-digit mobile: its own crop confirms it, so it grounds via region_read,
    // but passesFormat fails → 0.7 * 0.5 = 0.35.
    const out = arbitrateField(
      "father_mobile" as FieldKey,
      fieldOf("987654321"),
      "987654321",
      AT,
    );
    expect(out.grounded).toBe(true);
    expect(out.grounded_via).toBe("region_read");
    expect(out.confidence).toBe(0.35);
  });
});
