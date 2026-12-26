/**
 * The one model call that reads a student list's layout (capability 6, A4,
 * part 2; the owner's answer 4a of 24 November 2026): a bounded direct call,
 * some rows of the sheet and what Rahat's code read in, the layout out, in a
 * fixed shape (docs/ai-execution-rules.md, "a direct model call"). What to
 * show the model, the shape it answers in and the checks on its answer are
 * lib/adapting/student-layout.ts; this sends it and gives back the answer,
 * the model and the tokens it used, for the case's cost line.
 *
 * For the server only (it reads ANTHROPIC_API_KEY): imported by
 * lib/adapting/propose.ts and nothing in the browser.
 */

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { DEFAULT_MODEL, LIST_LAYOUT_EFFORT } from "@/lib/ai-models";
import type { ExampleUsage } from "@/lib/documents/example-reader";
import { LayoutSchema, type ProposedLayout } from "./student-layout";

export type LayoutReadResult =
  | { ok: true; layout: ProposedLayout; model: string; usage: ExampleUsage }
  | { ok: false; reason: "no_key" | "refused" | "failed"; model?: string; usage?: ExampleUsage };

export const LAYOUT_PROMPT = `You read the layout of a student list an Indian school sent as a spreadsheet, so that Rahat, the school's software, can read every child's row from it. Rahat's own code copies every name, number and date; you never copy or correct a child's details. You only say how the sheet is laid out, where the code could not tell by itself, and the Rahat team checks what you say before anything is used.

You are shown some rows of the sheet (not all of them), each with its row number and each filled cell with its column letter; a phone number's digits after the first two and an email's name are hidden. Then what Rahat's code read and could not read, what the Rahat team has already answered, and which fields to answer.

Answer only the fields you are asked for, and leave the others empty or null:
- headings_row: the number of the row of column headings ("Student's Name", "Class", "Father's Name"). Not a title above them, and not a row of children.
- columns: for each column of the headings row whose holding you can tell, its letter and what it holds, as one of the roles listed. Leave out a column you cannot tell. An ID or registration number such as "STD001" or "GV/2019/014" is the admissionNo, even when it starts with letters like STD that could stand for Standard. A column that is not listed (gender, address, religion, category, house, a remark) holds skip.
- classes: for each of the words the code could not read as a Class, what they are, with the words copied exactly as listed. If you changed the headings row or the columns, also for words in the Class column you named that are not plainly Class I to XII, Nursery, LKG or UKG. One of:
  - numbered: one of Class I to XII; level is its number, 1 to 12. Only when the words show that number (8, VIII, 8th, Eighth).
  - named: a Class with a name of the school's own, such as a pre-primary Class (Prep, Playgroup, KG, Balvatika, "Prep-II"). level is its place before Class I: 0 for the year just before Class I (UKG), -1 the year before that (LKG), -2 Nursery, -3 before Nursery; null when you cannot tell. short_name only when the name is over 12 characters, as the school would shorten it; else null.
  - with_section: the words name a Class and its Section together in a way the code does not read by itself ("Class VIII-B Student List", "Rose House 8"). class_words is the part that names the Class and section the Section's name, each copied exactly from the words; section is null when the words name no Section.
  - none: the words are not a Class at all (a remark, a page number, a title).
  Leave out words you cannot tell. Fill level, short_name, class_words and section only for the kinds that use them; else null.
- under: the Class and Section the whole sheet is for, copied from its title rows or its file's name ("VIII-B"), when its rows name no Class themselves.
- unsure: anything the Rahat team should look at, including what you left out because you could not tell, each as what it is about and why, in one plain sentence each. Empty when there is nothing.

Never guess a child's admission day, and never name a row, a column, a Class or a Section the sheet does not show.`;

/** Reads a student list's layout from the message layoutAskText makes. Never throws. */
export async function readStudentLayout(ask: string): Promise<LayoutReadResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, reason: "no_key" };
  try {
    // One retry at most, and each try cut off at two minutes, inside the case page's five minutes (its maxDuration).
    const client = new Anthropic({ timeout: 120_000, maxRetries: 1 });
    // create(), not parse(): a declined answer need not fit the shape, and parse()
    // would throw on it before the stop reason could be read (#508).
    const format = zodOutputFormat(LayoutSchema);
    const response = await client.messages.create({
      model: DEFAULT_MODEL,
      // Room for the thinking and a list of sixty columns and forty Class words: an answer cut short does not parse.
      max_tokens: 12000,
      system: LAYOUT_PROMPT,
      messages: [{ role: "user", content: ask }],
      output_config: { effort: LIST_LAYOUT_EFFORT, format },
    });
    const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
    if (response.stop_reason === "refusal") return { ok: false, reason: "refused", model: DEFAULT_MODEL, usage };
    const answer = response.content.find((block) => block.type === "text");
    if (!answer) return { ok: false, reason: "failed", model: DEFAULT_MODEL, usage };
    return { ok: true, layout: format.parse(answer.text), model: DEFAULT_MODEL, usage };
  } catch (e) {
    if (e instanceof Anthropic.APIError || e instanceof AnthropicError) {
      console.error("[student-layout] reading failed:", e.message);
    } else {
      console.error("[student-layout] reading failed:", e);
    }
    return { ok: false, reason: "failed" };
  }
}
