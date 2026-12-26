import { NextResponse } from "next/server";
import { SPEECH_MODEL } from "@/lib/ai-models";
import { createRateLimiter } from "@/lib/rate-limit";
import { MAX_PIECE_BYTES, SPEECH_WORDS, hearPiece, readPiece, type Heard } from "@/lib/speech/hear";
import { sarvamTranscriber } from "@/lib/speech/sarvam";
import { createSchoolWordsCache, readSchoolWords } from "@/lib/speech/school-words";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Sarvam is given 15 seconds for a piece (lib/speech/sarvam.ts); this leaves
// room to read the piece and record its cost.
export const maxDuration = 30;

/**
 * Pieces in a minute, per person. A piece ends at a 700 ms pause, so a
 * teacher reading marks briskly sends about thirty. It stays well under the
 * 60 a minute Sarvam takes for the whole of Rahat on pay as you go
 * (docs/voice.md), so no one person, or one screen stuck in a loop, uses up
 * every school's speech for the minute.
 */
const limiter = createRateLimiter({ windowMs: 60_000, max: 40 });
/** Each person's school words (subjects, Classes, tests), kept ten minutes so a piece does not wait on reading them. */
const schoolWords = createSchoolWordsCache();
/** When Sarvam's own minute is used up: long enough for its count to move on. */
const SARVAM_BUSY_RETRY_SECONDS = 5;

/** The piece, plus the names list and the form's own wrapping. */
const MAX_BODY_BYTES = MAX_PIECE_BYTES + 128 * 1024;

function reply(body: { ok: true; words: string } | { ok: false; error: string }, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

/**
 * POST /api/speech: one piece of a person's speech, written down (Rahat's
 * voice; docs/voice.md). The browser cuts what a teacher says at her pauses
 * (lib/speech/pieces.ts) and sends each piece here as a form: `school` (the
 * school's id), `side` ("staff" or "parent"), `place` (the page), `names`
 * (the names on that page, as a JSON list, so Sarvam spells them as the
 * register does) and `audio` (a WAV of 16 kHz mono speech, under 25
 * seconds). For staff, Sarvam is also told the school's own words (its
 * subjects, Classes and the codes in its tests' names such as "UT-2", as the
 * person can see them) after the names (lib/speech/school-words.ts). The answer is `{ ok: true, words }`, or `{ ok: false, error }`
 * with words a screen shows as they are.
 *
 * Who is speaking is the signed-in person, by cookie or bearer token
 * (lib/supabase/api-session.ts), and they must belong to the school on that
 * side today (memory_side_open, asked as them). Rahat's server holds
 * Sarvam's key; the browser never sees it. Each piece Sarvam writes down is
 * counted in speech_uses, its seconds and cost and never its words or sound
 * (lib/speech/hear.ts); Rahat keeps no recording.
 *
 * Refused before Sarvam hears anything: a body with no declared length
 * (411) or too big to be a piece (413), a signed-out person (401), too many
 * pieces in a minute (429), a body that is not a piece (400), someone who
 * does not belong to the school on that side (403), the school not
 * answering (502) and no Sarvam key on this server (503). Sarvam failing to
 * write it down is a 502, and Sarvam's own minute used up a 429.
 */
export async function POST(req: Request) {
  // A browser or an app sends a form with its length declared; one without, or too long, is refused unread,
  // so a body sent in chunks with no length is never held in memory to find out how big it is.
  const declared = req.headers.get("content-length");
  const length = declared === null ? NaN : Number(declared);
  if (!Number.isFinite(length)) return reply({ ok: false, error: SPEECH_WORDS.badPiece }, 411);
  if (length > MAX_BODY_BYTES) return reply({ ok: false, error: SPEECH_WORDS.badPiece }, 413);

  const session = await resolveApiSession(req);
  if (!session) return reply({ ok: false, error: SPEECH_WORDS.signIn }, 401);
  const userId = session.user.id;

  const allowed = limiter.check(userId);
  if (!allowed.ok) {
    return reply({ ok: false, error: SPEECH_WORDS.tooMany }, 429, { "Retry-After": String(Math.ceil(allowed.retryAfterMs / 1000)) });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return reply({ ok: false, error: SPEECH_WORDS.badPiece }, 400);
  }
  const piece = await readPiece(form);
  if (!piece) return reply({ ok: false, error: SPEECH_WORDS.badPiece }, 400);

  const apiKey = process.env.SARVAM_API_KEY;
  const heard: Heard = await hearPiece(userId, piece, {
    belongs: async (schoolId, side) => {
      const { data, error } = await session.supabase.rpc("memory_side_open", { s: schoolId, p_side: side });
      if (error) return "try_again";
      return data === true ? "yes" : "no";
    },
    transcriber: apiKey ? sarvamTranscriber({ apiKey, model: SPEECH_MODEL }) : null,
    // Read as the person, so only the subjects, Classes and tests they can already see; of a test only its codes, never what else a teacher typed.
    schoolWords: (schoolId) => schoolWords.get(userId, schoolId, () => readSchoolWords(session.supabase, schoolId)),
    record: async (use) => {
      // The service role may only add rows here (20261114170000_speech_uses.sql).
      const { error } = await createAdminClient().from("speech_uses").insert({
        school_id: use.schoolId,
        user_id: use.userId,
        side: use.side,
        place: use.place,
        provider: use.provider,
        model: use.model,
        seconds: use.seconds,
        cost_inr: use.costInr,
      });
      if (error) throw new Error(error.message);
    },
    log: (message) => console.error(message),
  });

  if (heard.ok) return reply({ ok: true, words: heard.words }, 200);
  // A failed piece still counts against the person's minute, so a screen that keeps resending cannot use up Sarvam's.
  const retry = heard.status === 429 ? { "Retry-After": String(SARVAM_BUSY_RETRY_SECONDS) } : undefined;
  return reply({ ok: false, error: heard.error }, heard.status, retry);
}
