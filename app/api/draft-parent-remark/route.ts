import { NextResponse, type NextRequest } from "next/server";
import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createClient } from "@/lib/supabase/server";
import { COULDNT_REACH, actorForAction } from "@/lib/supabase/access";
import { DEFAULT_MODEL, REMARK_MAX_TOKENS } from "@/lib/ai-models";
import { createRateLimiter } from "@/lib/rate-limit";
import {
  DraftSchema,
  SYSTEM_PROMPT,
  buildDraftInput,
  validateFacts,
  type DraftInput,
  type ValidationResult,
} from "@/lib/draft-parent-remark";
import { checkVoice } from "@/lib/draft-parent-remark-voice";

export const runtime = "nodejs";
// A 2-3 sentence structured output is much smaller than roster parsing —
// the model usually responds in 3-6s, but allow headroom for a single
// validation-retry round-trip.
export const maxDuration = 30;

// Tighter than parse-roster's 10/5min — drafting isn't a bulk operation.
// A teacher running PTMs presses this button maybe a few hundred times across
// a term, never more than once or twice in quick succession on the same
// student. 5/5min is generous for that pattern and clamps abuse.
const limiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 5,
});

// Model id and output cap live in lib/ai-models.ts, shared with the live
// voice test so the route and the test can't drift apart.
const MODEL = DEFAULT_MODEL;
const MAX_TOKENS = REMARK_MAX_TOKENS;

type ErrorResponse = { ok: false; error: string };

function err(error: string, status: number): NextResponse<ErrorResponse> {
  return NextResponse.json({ ok: false, error }, { status });
}

// Both post-generation safety nets in one place: the fact-check (no invented
// numbers, and no place in the class, good or bad: issue #96) AND the
// mechanical voice check (no banned phrases, exclamation marks, em-dashes,
// emojis, ALL CAPS, etc.).
// Running checkVoice here is what enforces the deterministic voice rules at
// request time — without it they only ever ran in tests. Failures from either
// check are combined so the single retry can correct everything at once.
function validateRemark(remark: string, input: DraftInput): ValidationResult {
  const reasons: string[] = [];
  const facts = validateFacts(remark, input);
  if (!facts.ok) reasons.push(facts.reason);
  const voice = checkVoice(remark);
  if (!voice.ok) {
    reasons.push(
      `voice rules violated: ${voice.violations
        .map((v) => `${v.rule} (${v.detail})`)
        .join("; ")}`,
    );
  }
  if (reasons.length === 0) return { ok: true };
  return { ok: false, reason: reasons.join(" | ") };
}

export async function POST(req: NextRequest) {
  // 1. Auth check.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return err("Sign in again.", 401);

  // 2. Per-user rate limit.
  const limit = limiter.check(user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return NextResponse.json(
      { ok: false, error: "Too many tries at once. Wait a moment and retry." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
    );
  }

  // 3. API key configured?
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn("[draft-parent-remark] ANTHROPIC_API_KEY not set");
    // Our misconfiguration, not the teacher's request — don't spend her slot.
    limiter.forget(user.id);
    return err(
      "AI drafting isn't wired up yet. Write your own remark for now.", // brand-ai-allow: the remark writer really sends the request to Claude (lib/ai-models.ts); this text is shown to the teacher
      503,
    );
  }

  // 4. Parse the request body — just two IDs, no large free-text payload.
  let body: { classId?: unknown; studentId?: unknown };
  try {
    body = await req.json();
  } catch {
    return err("Invalid request.", 400);
  }
  const classId = typeof body.classId === "string" ? body.classId.trim() : "";
  const studentId =
    typeof body.studentId === "string" ? body.studentId.trim() : "";
  if (!classId || !studentId || classId.length > 100 || studentId.length > 100) {
    return err("Invalid request.", 400);
  }

  // Resolve the active school for tenancy scoping. Done after body validation
  // so a bad request bails before the staff lookup.
  // A failed read of who is asking is Rahat's hiccup, not the teacher's: 503
  // and "try again", never "sign in again" (issue #33).
  const actor = await actorForAction();
  if (!actor.ok) return err(actor.error, actor.error === COULDNT_REACH ? 503 : 401);
  const schoolId = actor.schoolId;

  // 5. Re-fetch every input row server-side. Don't trust the client to
  // supply derived data — devtools could forge a flattering DraftInput.
  // Same Promise.all shape as the profile page; same school_id + class_id
  // scoping for defense in depth on top of RLS.
  const [
    { data: student },
    { data: classRow },
    { data: attendance },
    { data: assessments },
    { data: allMarks },
  ] = await Promise.all([
    supabase
      .from("class_roster")
      .select("id, full_name, archived_at")
      .eq("id", studentId)
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id, name, subject")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("attendance")
      .select("day, status, student_id")
      .eq("student_id", studentId)
      .eq("school_id", schoolId),
    supabase
      .from("assessments")
      .select("id, name, conducted_on, created_at, max_marks, archived_at")
      .eq("class_id", classId)
      .eq("school_id", schoolId),
    supabase
      .from("marks")
      .select("assessment_id, student_id, obtained_marks, status")
      .eq("school_id", schoolId),
  ]);

  if (!student || !classRow) return err("Student not found.", 404);

  // 6. Archived students don't get a fresh remark — the UI hides the button
  // already, but defense in depth on the API matters too.
  if (student.archived_at) {
    return err(
      "This student is archived. Restore them to draft a fresh remark.",
      422,
    );
  }

  // 7. Filter marks to this class's assessments (matches the page's pattern).
  const assessmentList = assessments ?? [];
  const assessmentIds = new Set(assessmentList.map((a) => a.id));
  const classMarks = (allMarks ?? []).filter((m) =>
    assessmentIds.has(m.assessment_id),
  );

  const draftInput = buildDraftInput({
    // class_roster is a view (nullable columns); an enrolled student's name is present.
    student: { full_name: student.full_name ?? "" },
    classRow: { name: classRow.name, subject: classRow.subject },
    assessments: assessmentList,
    classMarks,
    attendance: attendance ?? [],
    studentId,
  });

  // 8. Call Claude. Up to one retry on programmatic-validation failure: if
  // the model invents a number or breaks a mechanical voice rule, we feed
  // back a stricter user message and try again. Two tries total. Adaptive
  // thinking is off — this is a small constrained task and the extra latency
  // isn't worth it.
  const client = new Anthropic();

  try {
    const firstAttempt = await callModel(client, draftInput, null);
    const firstCheck = validateRemark(firstAttempt.remark, draftInput);
    if (firstCheck.ok) {
      return NextResponse.json({
        ok: true as const,
        remark: firstAttempt.remark,
        facts_cited: firstAttempt.facts_cited,
      });
    }

    // Validation failed once — retry with explicit correction feedback.
    console.warn(
      "[draft-parent-remark] first attempt failed validation:",
      firstCheck.reason,
    );
    const secondAttempt = await callModel(
      client,
      draftInput,
      firstCheck.reason,
    );
    const secondCheck = validateRemark(secondAttempt.remark, draftInput);
    if (secondCheck.ok) {
      return NextResponse.json({
        ok: true as const,
        remark: secondAttempt.remark,
        facts_cited: secondAttempt.facts_cited,
      });
    }

    console.error(
      "[draft-parent-remark] both attempts failed validation:",
      secondCheck.reason,
    );
    // The model ran but produced nothing usable through no fault of the
    // teacher's — free her slot so a genuine "draft again" isn't locked out.
    limiter.forget(user.id);
    return err(
      "Couldn't draft a reliable remark right now. Try again, or write your own.",
      502,
    );
  } catch (e) {
    // Every path that throws here is an upstream/model/unexpected failure, not
    // the teacher's fault — give the slot back so a real retry isn't blocked.
    limiter.forget(user.id);
    if (e instanceof Anthropic.RateLimitError) {
      return err("Too many tries at once. Wait a moment and retry.", 429);
    }
    if (e instanceof Anthropic.APIError) {
      console.error(
        "[draft-parent-remark] Anthropic error:",
        e.status,
        e.message,
      );
      return err("Couldn't reach the AI. Try again in a moment.", 502); // brand-ai-allow: the remark writer really sends the request to Claude (lib/ai-models.ts); this text is shown to the teacher
    }
    // A base AnthropicError here means the model's structured output failed
    // schema validation, was invalid JSON, or was missing entirely (callModel
    // throws AnthropicError for the no-output case). RateLimitError and
    // APIError — its subclasses — are handled above, so this branch is
    // specifically the "AI replied, but unusably" case.
    if (e instanceof AnthropicError) {
      console.error(
        "[draft-parent-remark] structured-output parse failed:",
        e.message,
      );
      return err(
        "The AI returned an unexpected response. Try again, or write your own remark.", // brand-ai-allow: the remark writer really sends the request to Claude (lib/ai-models.ts); this text is shown to the teacher
        502,
      );
    }
    console.error("[draft-parent-remark] unexpected error:", e);
    return err("Something went wrong. Try again in a moment.", 500);
  }
}

async function callModel(
  client: Anthropic,
  input: DraftInput,
  retryReason: string | null,
) {
  const userContent = retryReason
    ? `<data>\n${JSON.stringify(input, null, 2)}\n</data>\n\nYour previous draft was rejected by an automated check (${retryReason}). Try again. Every number in the remark must come from the <data> block, and you must follow all the VOICE and FORBIDDEN PHRASES rules above.`
    : `<data>\n${JSON.stringify(input, null, 2)}\n</data>\n\nDraft the parent remark.`;

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userContent }],
    output_config: {
      format: zodOutputFormat(DraftSchema),
    },
  });

  if (!response.parsed_output) {
    console.error("[draft-parent-remark] no parsed_output", {
      stop_reason: response.stop_reason,
    });
    // Throw an AnthropicError so the route's catch handles "model returned
    // no usable output" with the same 502 as a schema-validation failure,
    // matching how parse-roster treats its own no-output case.
    throw new AnthropicError("model returned no parsed output");
  }
  return response.parsed_output;
}
