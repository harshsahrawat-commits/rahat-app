/**
 * Rahat reads a school's letterhead from its own paper (the documents' core,
 * pull request 8, part 2; the owner's answer of 2 November 2026: "the admin
 * [should] be able to upload an example document, and then Rahat picking up
 * the right format details from it"). One bounded model call, in a fixed
 * shape (docs/ai-execution-rules.md, "a direct model call"): the top of one
 * page in, the letterhead out, as School set-up › Documents keeps it.
 *
 * What the model is given is always one picture: a photo, or the first page
 * of a PDF drawn by the admin's browser (LetterheadRead.tsx). A picture,
 * because the logo is cut out of it: the model answers where each logo sits,
 * in pixels of the picture it reads, and lib/documents/letterhead-cut.ts cuts
 * it from that very picture. So the picture is first brought to exactly the
 * size Claude reads it at (lib/ai-vision.ts), and the request asks Claude to
 * refuse rather than shrink it again (`oversized_image: "error"`, Anthropic's
 * vision coordinates guide): a box is never measured on a smaller copy.
 *
 * The answer is a proposal. The look form is filled with it and nothing is
 * kept until the admin checks it and presses Save.
 *
 * Never throws: a missing key, a refusal or any failure comes back as a
 * reason the form puts in words. The tokens are returned for the ledger line.
 * The answer is read here rather than by the SDK's parse(), so a refusal is
 * known before its answer is read (a refusal's answer may not fit the
 * shape), and a "no letterhead" answer is taken whatever its layout and font
 * say: in the second paid run (3 November 2026) Haiku 5.5 answered a page
 * with no letterhead with a layout and a font outside the choices, and the
 * whole reading failed.
 *
 * For the server only (it reads ANTHROPIC_API_KEY and runs sharp).
 */

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import sharp from "sharp";
import { z } from "zod";
import { LETTERHEAD_EFFORT, LETTERHEAD_MODEL } from "@/lib/ai-models";
import { claudePictureSize } from "@/lib/ai-vision";
import { DEFAULT_DOCUMENT_FONT, DOCUMENT_FONTS, type DocumentFont } from "./fonts";
import { cleanLine, LETTERHEAD_LIMITS, LETTERHEAD_PRESETS, type LetterheadPreset } from "./look";
import type { CardEffort, ExampleUsage } from "./example-reader";

const FONT_KEYS = Object.keys(DOCUMENT_FONTS) as [DocumentFont, ...DocumentFont[]];

/** Where a logo sits, in pixels of the picture sent; found is false when the paper has none. */
const LogoBox = z.object({
  found: z.boolean(),
  left: z.number().int(),
  top: z.number().int(),
  right: z.number().int(),
  bottom: z.number().int(),
});

export const LetterheadReadingSchema = z.object({
  has_letterhead: z.boolean(),
  name: z.string(),
  lines: z.array(z.string()),
  layout: z.enum(LETTERHEAD_PRESETS),
  school_logo: LogoBox,
  board_logo: LogoBox,
  font: z.enum(FONT_KEYS),
});

export type LetterheadReading = z.infer<typeof LetterheadReadingSchema>;
export type LogoBoxReading = z.infer<typeof LogoBox>;

const NO_LOGO: LogoBoxReading = { found: false, left: 0, top: 0, right: 0, bottom: 0 };

/** A page with no letterhead, as Rahat takes it whatever else the answer filled in. */
export const NO_LETTERHEAD: LetterheadReading = {
  has_letterhead: false,
  name: "",
  lines: [],
  layout: "centred",
  school_logo: NO_LOGO,
  board_logo: NO_LOGO,
  font: DEFAULT_DOCUMENT_FONT,
};

/** The model's answer as a reading, or null when it is not one; "no letterhead" counts whatever the rest says. */
export function readingFromAnswer(text: string): LetterheadReading | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const reading = LetterheadReadingSchema.safeParse(raw);
  if (reading.success) return reading.data;
  const noLetterhead = typeof raw === "object" && raw !== null && (raw as { has_letterhead?: unknown }).has_letterhead === false;
  return noLetterhead ? NO_LETTERHEAD : null;
}

export type LetterheadReadResult =
  | { ok: true; reading: LetterheadReading; model: string; usage: ExampleUsage }
  | { ok: false; reason: "no_key" | "refused" | "failed" };

/** The picture as the model sees it and the logos are cut from: upright, on white, at the size Claude reads it. */
export type LetterheadPicture = { jpeg: Buffer; width: number; height: number };

/** A short answer: the letterhead's words, two boxes and three choices, with room for the thinking before it. */
const MAX_TOKENS = 8000;

export const LETTERHEAD_PROMPT = `You read the letterhead at the top of an Indian school's paper, so that Rahat, the school's software, can print the school's documents under the same letterhead. The school's admin uploaded a picture of one page: a letter, a circular, a report card or the letterhead alone. The admin checks your answer before it is kept.

Answer in the fixed shape:
- has_letterhead: true when the top of the page carries the school's own letterhead (its name, usually with a logo and lines such as the address). False otherwise, and then the name is empty, there are no lines, the layout is centred, both logos are not found and the font is tinos.
- name: the school's name exactly as the letterhead prints it, keeping its capitals.
- lines: the lines printed with the name, in order, as printed: the address, the board's affiliation number, the phone and email, a motto. At most three: when the letterhead has more, join the shortest neighbours with " · " so nothing is lost. Never include the page's own title (such as "Report Card" or "Circular"), a date, a reference number, or anything written about a child or a person.
- layout: the nearest of Rahat's three layouts:
  - centred: the logo above the name, everything centred;
  - two_logos: the board's logo (such as CBSE's) on one side and the school's own logo on the other, the name between them;
  - logo_left: the school's logo on the left, the name and lines beside it.
  A letterhead with no logo is centred when its words are centred, and logo_left otherwise.
- school_logo: the box around the school's own logo, crest or emblem, in pixels of this picture: left, top, right, bottom, measured from the picture's top left corner. Include the whole emblem, with its ring or motto band if it has one, and none of the name in letters. found is false when there is no logo, and then every number is 0.
- board_logo: the box around the board's logo, only when the letterhead carries one beside the school's own (two_logos). found is false otherwise, with every number 0.
- font: the nearest of Rahat's four fonts to the letterhead's name and lines: tinos (like Times New Roman, a classic serif), caladea (like Cambria, a rounder modern serif), carlito (like Calibri, a soft rounded sans serif) or arimo (like Arial, a plain sans serif).

Never guess a word you cannot read: leave it out.`;

/** The upload made the picture the model sees and the logos are cut from. */
export async function letterheadPicture(data: Buffer): Promise<LetterheadPicture> {
  // Upright first (a phone's photo says which way is up), so the size is worked out on the page as it stands.
  const upright = await sharp(data, { limitInputPixels: 60_000_000 })
    .rotate()
    .flatten({ background: "#ffffff" })
    .toBuffer({ resolveWithObject: true });
  const size = claudePictureSize(upright.info.width, upright.info.height);
  const { data: jpeg, info } = await sharp(upright.data)
    .resize({ width: size.width, height: size.height, fit: "fill" })
    .jpeg({ quality: 88 })
    .toBuffer({ resolveWithObject: true });
  return { jpeg, width: info.width, height: info.height };
}

/** The picture as the request's blocks, with its size in pixels, which the logo boxes are measured in. */
export function letterheadBlocks(picture: LetterheadPicture): Anthropic.ContentBlockParam[] {
  // `transformations` is newer than the SDK's types (0.91.1); the API reads it as sent.
  const image = {
    type: "image",
    source: { type: "base64", media_type: "image/jpeg", data: picture.jpeg.toString("base64") },
    transformations: { oversized_image: "error" },
  } as Anthropic.ImageBlockParam;
  return [
    image,
    { type: "text", text: `This picture is ${picture.width} pixels wide and ${picture.height} pixels tall. Read the letterhead at its top.` },
  ];
}

/**
 * Reads the letterhead in one picture. Never throws. The model is
 * LETTERHEAD_MODEL at LETTERHEAD_EFFORT; the by-hand comparison
 * (letterhead-reader.live.test.ts) may name one of LETTERHEAD_CANDIDATES or
 * another effort instead.
 */
export async function readLetterhead(
  picture: LetterheadPicture,
  model: string = LETTERHEAD_MODEL,
  effort: CardEffort = LETTERHEAD_EFFORT,
): Promise<LetterheadReadResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, reason: "no_key" };
  try {
    // One try, within a minute and a half: the look page's actions have Vercel's default of five minutes.
    const client = new Anthropic({ timeout: 90_000, maxRetries: 0 });
    const response = await client.messages.create({
      model,
      max_tokens: MAX_TOKENS,
      system: LETTERHEAD_PROMPT,
      messages: [{ role: "user", content: letterheadBlocks(picture) }],
      output_config: { effort, format: zodOutputFormat(LetterheadReadingSchema) },
    });
    if (response.stop_reason === "refusal") return { ok: false, reason: "refused" };
    const answer = response.content.find((block) => block.type === "text");
    const reading = answer ? readingFromAnswer(answer.text) : null;
    if (!reading) {
      console.error("[letterhead] the answer is not a reading; stop reason:", response.stop_reason);
      return { ok: false, reason: "failed" };
    }
    return {
      ok: true,
      reading,
      model,
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    };
  } catch (e) {
    console.error("[letterhead] reading failed:", e instanceof Anthropic.APIError || e instanceof AnthropicError ? e.message : e);
    return { ok: false, reason: "failed" };
  }
}

/** The letterhead's words and choices as the look form takes them; the logos are cut separately. */
export type LetterheadWords = { preset: LetterheadPreset; name: string; lines: string[]; font: DocumentFont };

/** The reading's words, cleaned and cut to what the letterhead holds, as checkLetterhead() takes them. */
export function letterheadWords(reading: LetterheadReading): LetterheadWords {
  const name = cleanLine(reading.name).slice(0, LETTERHEAD_LIMITS.name);
  const lines = reading.lines
    .map((l) => cleanLine(l).slice(0, LETTERHEAD_LIMITS.line))
    .filter(Boolean)
    .slice(0, LETTERHEAD_LIMITS.lines);
  return { preset: reading.layout, name, lines, font: reading.font };
}
