/**
 * Rahat reads a school's year planner (the school calendar flow, step 3; the
 * owner's answer 1a of 30 October 2026): one bounded model call, the pages in
 * and the days out, in a fixed shape (docs/ai-execution-rules.md, "a direct
 * model call"). The answer is a proposal: lib/calendar/planner.ts checks every
 * date and Class, and the admin reviews it before anything is saved.
 *
 * Claude reads a PDF directly (each page as an image with its text) and
 * photos as images: JPEG, PNG, GIF or WebP up to 10 MB each, base64-encoded,
 * and no more than 2576 px on the long edge before it shrinks them (Anthropic's
 * PDF support and vision documentation, read 30 October 2026). A phone's photo
 * can pass 10 MB once encoded and often relies on its EXIF tag to stand
 * upright, so each photo is turned upright and brought within 2576 px here.
 *
 * For the server only (it reads ANTHROPIC_API_KEY and runs sharp): imported by
 * app/actions/setup-calendar.ts and nothing in the browser.
 */

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import sharp from "sharp";
import { z } from "zod";
import { DEFAULT_MODEL, PLANNER_EFFORT } from "@/lib/ai-models";
import { DAY_KINDS } from "./days";
import type { RawReading } from "./planner";

/** One page of the upload as stored: a PDF, or a photo. */
export type PlannerPage = { contentType: "application/pdf" | "image/jpeg" | "image/png"; data: Buffer };

export type PlannerReadResult =
  | { ok: true; reading: RawReading; model: string }
  | { ok: false; reason: "no_key" | "refused" | "failed" };

/** Claude's longest edge for an image before it shrinks it (the high-resolution tier). */
export const PHOTO_LONG_EDGE = 2576;

const ReadingSchema = z.object({
  saturdays: z.enum(["all", "none", "second_fourth_off", "first_third_off", "unclear"]),
  days: z.array(
    z.object({
      kind: z.enum(DAY_KINDS),
      name: z.string(),
      starts_on: z.string(),
      ends_on: z.string(),
      whole_school: z.boolean(),
      classes: z.array(z.string()),
      unsure: z.boolean(),
      note: z.string().nullable(),
    }),
  ),
});

const SYSTEM_PROMPT = `You read an Indian school's academic calendar (its year planner) and list the days that break the school's ordinary week, so that the school's admin can check them before they go into Rahat, the school's software.

The ordinary week: Monday to Friday are school days and Sunday is a holiday. Report the school's Saturdays as one of:
- all: every Saturday is a school day
- none: no Saturday is a school day
- second_fourth_off: the second and fourth Saturdays of each month are holidays, the others school days
- first_third_off: the first and third Saturdays of each month are holidays, the others school days
- unclear: the planner doesn't say, or follows another pattern

List each of these as one entry, from its first to its last date:
- closed: a holiday or break when the school is shut (a festival, a national holiday, summer or winter vacation)
- open: a working day on a day the school is usually closed (a working Saturday or Sunday, a compensatory working day)
- exam: an examination or test period (Unit Test, Periodic Test, Half-Yearly, Annual, Pre-Board); the school stays open
- ptm: a parent-teacher meeting
- event: a school event (Sports Day, Annual Day, an excursion, a celebration)

Rules:
- Leave out ordinary Sundays, and Saturdays that follow the pattern you reported.
- Dates are YYYY-MM-DD. A date written without a year belongs to the year that puts it inside the session you are given.
- A run of days under one name (a vacation, an exam week) is one entry from its first to its last day.
- whole_school is true when the entry is for everyone. Otherwise it is false and classes names the Classes it is for, each written exactly as in the list of the school's Classes you are given.
- name is the school's own name for the entry, in English, under 80 characters.
- Set unsure to true, with a short note to the admin in plain English, when a date, a range or the Classes are hard to read or could mean more than one thing. Otherwise unsure is false and note is null.
- List only what the planner says. Leave out what is not a day, such as syllabus, timings or instructions. If the file is not a school calendar, answer unclear with no days.`;

/** A photo, upright and within Claude's long edge, as JPEG. */
async function preparePhoto(data: Buffer): Promise<string> {
  const out = await sharp(data)
    .autoOrient()
    .resize(PHOTO_LONG_EDGE, PHOTO_LONG_EDGE, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return out.toString("base64");
}

/** The pages as the request's blocks: a PDF as a document, photos as images. */
export async function pageBlocks(pages: readonly PlannerPage[]): Promise<Anthropic.ContentBlockParam[]> {
  return Promise.all(
    pages.map(async (p): Promise<Anthropic.ContentBlockParam> =>
      p.contentType === "application/pdf"
        ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: p.data.toString("base64") } }
        : { type: "image", source: { type: "base64", media_type: "image/jpeg", data: await preparePhoto(p.data) } },
    ),
  );
}

/** Reads the planner's pages for one session of one school. Never throws. */
export async function readPlannerPages(
  pages: readonly PlannerPage[],
  context: { sessionName: string; startsOn: string; endsOn: string; classes: readonly string[] },
): Promise<PlannerReadResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, reason: "no_key" };
  try {
    const content = await pageBlocks(pages);
    const classes = context.classes.length > 0 ? context.classes.join(", ") : "(none added yet: use whole_school)";
    content.push({
      type: "text",
      text: `The session: ${context.sessionName}, from ${context.startsOn} to ${context.endsOn}.\nThe school's Classes, in order: ${classes}.\n\nRead the planner above.`,
    });
    // One retry at most, and each try cut off at two minutes, inside the
    // Calendar page's five minutes (its maxDuration).
    const client = new Anthropic({ timeout: 120_000, maxRetries: 1 });
    // create(), not parse(): a declined answer need not fit the shape, and parse()
    // would throw on it before the stop reason could be read (#508).
    const format = zodOutputFormat(ReadingSchema);
    const response = await client.messages.create({
      model: DEFAULT_MODEL,
      // Room for a full year's entries (a typical planner has 40 to 80) and
      // the thinking before them: an answer cut short does not parse.
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content }],
      output_config: { effort: PLANNER_EFFORT, format },
    });
    if (response.stop_reason === "refusal") return { ok: false, reason: "refused" };
    const answer = response.content.find((block) => block.type === "text");
    if (!answer) return { ok: false, reason: "failed" };
    return { ok: true, reading: format.parse(answer.text), model: DEFAULT_MODEL };
  } catch (e) {
    if (e instanceof Anthropic.APIError || e instanceof AnthropicError) {
      console.error("[calendar-planner] reading failed:", e.message);
    } else {
      console.error("[calendar-planner] reading failed:", e);
    }
    return { ok: false, reason: "failed" };
  }
}
