import { NextResponse, type NextRequest } from "next/server";
import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_MODEL } from "@/lib/ai-models";
import { ParseRosterResultSchema } from "@/lib/roster-schema";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
// Adaptive thinking + structured extraction can take 10–25s. Give it room.
export const maxDuration = 60;

// Per-teacher rate limit. A normal teacher imports a roster maybe once per
// class per term — this cap (10 calls per 5 minutes) is generous for normal
// use and only kicks in for runaway loops or stolen-cookie abuse. Each call
// hits Anthropic at ~$0.067; a tight retry loop could otherwise drain the
// API budget overnight before anyone notices.
//
// In-memory: per Vercel instance, not global. Acceptable for V1 alpha at
// <100 users on a single region (bom1). Swap to Vercel KV / Upstash before
// horizontal scaling — see lib/rate-limit.ts docstring.
const limiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 10,
});

const SYSTEM_PROMPT = `You parse Indian school student rosters from messy pasted text into structured data.

Input is a raw paste from a teacher — it could be from a printed sheet, an Excel paste, a Word doc, a WhatsApp forward, or anywhere else. The format varies wildly. Common fields:
- Roll number (e.g., "1", "01", "4A-12") — can change year to year
- Admission number (e.g., "4521", "23-0421") — labelled "Adm No", "Admission No", "AdmissionNo", or similar; stable across years; not always present
- Student's full name (in English or transliterated Hindi)
- Father's name and/or mother's name (often prefixed "S/o", "D/o", "Father:", "Mother:")
- Date of birth (in any format — DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, "12 May 2014")

Your job:
- Extract one row per student.
- Skip header rows, blank lines, page numbers, school logos, totals, signature blocks.
- Preserve roll numbers and admission numbers exactly as written (text — they may have leading zeros, hyphens, or letters). Don't conflate the two: roll numbers are usually small (1–80) and may repeat across classes; admission numbers are usually larger and unique school-wide.
- Names: keep them exactly as written, even if they have unusual transliteration or honorifics. Do not "correct" spelling.
- Dates: convert to YYYY-MM-DD only if the day/month order is unambiguous; otherwise return null.
- Indian schools commonly use DD/MM/YYYY (NOT MM/DD/YYYY). When the input shows e.g. "12/05/2014" assume DD/MM unless context overrides.
- Fields you can't find: return null. Do not invent or guess.
- Father's / mother's names: extract just the name, drop "S/o", "D/o", honorifics like "Shri", "Smt." etc.

Return only the structured data via the schema. Use the notes field for one short line if you skipped or couldn't make sense of part of the input — leave it empty otherwise.`;

type ErrorResponse = { ok: false; error: string };

function err(error: string, status: number): NextResponse<ErrorResponse> {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: NextRequest) {
  // Auth check.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return err("Sign in again.", 401);
  }

  // Per-user rate limit. Auth-gated, so user.id is the right key.
  const limit = limiter.check(user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return NextResponse.json(
      {
        ok: false,
        error: "Too many tries at once. Wait a moment and retry.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      },
    );
  }

  // Validate API key is set.
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn("[parse-roster] ANTHROPIC_API_KEY not set");
    // Our misconfiguration, not the teacher's request — don't spend her slot.
    limiter.forget(user.id);
    return err(
      "AI roster import isn't wired up yet. Add students manually for now.", // brand-ai-allow: the class-list import really sends the pasted list to Claude (lib/ai-models.ts); this text is shown to the teacher
      503,
    );
  }

  // Parse request body.
  let body: { rawText?: unknown };
  try {
    body = await req.json();
  } catch {
    return err("Invalid request.", 400);
  }

  const rawText = typeof body.rawText === "string" ? body.rawText.trim() : "";
  if (!rawText) {
    return err("Paste your roster text first.", 400);
  }
  if (rawText.length > 50_000) {
    return err(
      "That's a lot to parse at once. Try splitting it into smaller chunks.",
      400,
    );
  }

  // Call Claude. The model id lives in lib/ai-models.ts (DEFAULT_MODEL) —
  // Sonnet is the V1 sweet spot for structured extraction: ~$0.067 per parse
  // (vs $0.11 for Opus), 4–10s latency (vs 8–20s), and virtually identical
  // quality on this kind of well-defined schema task.
  const client = new Anthropic();

  try {
    const response = await client.messages.parse({
      model: DEFAULT_MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: rawText }],
      output_config: {
        format: zodOutputFormat(ParseRosterResultSchema),
      },
    });

    if (!response.parsed_output) {
      console.error("[parse-roster] no parsed_output", {
        stop_reason: response.stop_reason,
      });
      // Model returned nothing usable — not the teacher's fault; free the slot.
      limiter.forget(user.id);
      return err(
        "Couldn't make sense of that. Try cleaning up the text, or add students manually.",
        502,
      );
    }

    if (response.parsed_output.students.length === 0) {
      return err(
        "No student rows found in that text. Try a different paste.",
        422,
      );
    }

    return NextResponse.json({
      ok: true as const,
      students: response.parsed_output.students,
      notes: response.parsed_output.notes ?? null,
    });
  } catch (e) {
    // Every path that throws here is an upstream/model/unexpected failure, not
    // the teacher's fault — give the slot back so a real retry isn't blocked.
    limiter.forget(user.id);
    if (e instanceof Anthropic.RateLimitError) {
      return err("Too many tries at once. Wait a moment and retry.", 429);
    }
    if (e instanceof Anthropic.APIError) {
      console.error("[parse-roster] Anthropic error:", e.status, e.message);
      return err("Couldn't reach the AI. Try again in a moment.", 502); // brand-ai-allow: the class-list import really sends the pasted list to Claude (lib/ai-models.ts); this text is shown to the teacher
    }
    // The SDK's zodOutputFormat helper throws a base AnthropicError — not an
    // APIError, and not a raw ZodError — when the model's structured output
    // fails schema validation or isn't valid JSON. RateLimitError and APIError
    // (its subclasses) are handled above, so a plain AnthropicError here is
    // that parse failure: the AI replied, but in a shape we can't use.
    if (e instanceof AnthropicError) {
      console.error("[parse-roster] structured-output parse failed:", e.message);
      return err(
        "The AI couldn't structure that cleanly. Try a smaller or tidier paste, or add students manually.", // brand-ai-allow: the class-list import really sends the pasted list to Claude (lib/ai-models.ts); this text is shown to the teacher
        502,
      );
    }
    console.error("[parse-roster] unexpected error:", e);
    return err("Something went wrong. Try again in a moment.", 500);
  }
}
