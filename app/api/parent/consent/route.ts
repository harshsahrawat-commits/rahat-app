import { after } from "next/server";
import { sendConsentCopy } from "@/lib/email/consent-copy";
import { familyEmailFor } from "@/lib/parent/contact-email";
import { CONSENT_REFUSALS, consentGroups, toConsentChildren, toLanguages } from "@/lib/parent/consent";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";
import type { Json } from "@/lib/supabase/database.types";

export const runtime = "nodejs";

// Every family page asks whether an answer is needed, so reading is generous;
// answering happens once, or when a parent changes their mind.
const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const answers = createRateLimiter({ windowMs: 60_000, max: 20 });

const FAILED = "Couldn't load right now. Try again in a moment.";
const NOT_SAVED = "Couldn't save your answer. Try again in a moment.";

/**
 * GET /api/parent/consent — whether the school may keep the child's record in
 * Rahat, for each child this parent has confirmed (the owner, 22 December
 * 2026, option A; docs/parents-consent.md). Answers
 * `{ ok, languages, children }` (lib/parent/consent.ts): the children with
 * whether an answer is needed and the one that stands, from
 * `parent_consents()`, and the page's words in each language, from
 * `consent_words()`.
 *
 * The words are long and every family page asks this, so they come only when
 * the page will be shown: an answer is needed, a no stands, or the parent asks
 * to change one (`?change`). While no words are in force there are no children
 * here either, and nobody is asked.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { data, error } = await session.supabase.rpc("parent_consents");
  if (error) return failedRead(session.user.id, error);
  const children = toConsentChildren(data ?? []);
  const shown = children.some((c) => c.needsAnswer || c.answer?.agreed === false) || (children.length > 0 && new URL(req.url).searchParams.has("change"));
  if (!shown) return json({ ok: true, languages: [], children });

  const words = await session.supabase.rpc("consent_words");
  if (words.error) return failedRead(session.user.id, words.error);
  const languages = toLanguages(words.data ?? []);
  if (languages.length < (words.data ?? []).length) console.error("[parent/consent] a language of the consent page misses a part and is not shown");
  return json({ ok: true, languages, children });
}

/**
 * POST /api/parent/consent — the parent's answer: Agree or Don't agree, for
 * the children of one school on the page. Body: `{ children, who, agree,
 * adult, version, language, revision, shown }`: the words they read, and in
 * `shown` the names the page was filled in with (consentShown()).
 * `answer_consent()` decides everything: that every child is the caller's,
 * that `who` may answer from this sign-in, that a yes says they are 18 or
 * older, that these words are in force and that the names still stand. Its refusals come back in
 * words, with the line of the page they belong to in `field`.
 *
 * A copy of the page goes to the family's email once the answer is saved and
 * only when it changed something; an email that fails is logged, and the
 * answer stands.
 */
export async function POST(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = answers.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const body = await readBody(req);
  const students = Array.isArray(body.children) && body.children.length > 0 && body.children.length <= 50 && body.children.every(isId) ? (body.children as string[]) : null;
  if (!students) return refused("not_yours");
  const { who, agree, adult, version, language, revision, shown } = body;
  if (typeof agree !== "boolean") return refused("answer");
  // Nobody picked: the page stops this press itself.
  if (!isId(who)) return json({ ok: false, error: "Choose who is answering.", field: "who" }, 400);
  if (!Number.isInteger(version) || !Number.isInteger(revision) || typeof language !== "string") return refused("words");
  if (typeof shown !== "object" || shown === null || Array.isArray(shown)) return refused("words_changed");

  const [before, words] = await Promise.all([session.supabase.rpc("parent_consents"), session.supabase.rpc("consent_words")]);
  const error = before.error ?? words.error;
  if (error) return failedSave(session.user.id, error);
  // The page and its copy are the words as they stand: one opened before a corrected wording is read again.
  const read = toLanguages(words.data ?? []).find((l) => l.version === version && l.language === language && l.revision === revision);
  if (!read) return refused("words_changed");

  const saved = await session.supabase.rpc("answer_consent", {
    p_students: students,
    p_who: who,
    p_agree: agree,
    p_adult: adult === true,
    p_version: read.version,
    p_language: read.language,
    p_revision: read.revision,
    p_shown: shown as Json,
  });
  if (saved.error) {
    const hint = typeof saved.error.hint === "string" ? saved.error.hint : "";
    return Object.hasOwn(CONSENT_REFUSALS, hint) ? refused(hint) : failedSave(session.user.id, saved.error);
  }

  const asked = toConsentChildren(before.data ?? []).filter((c) => students.includes(c.studentId));
  const group = consentGroups(asked)[0];
  // A press that wrote no new line comes back with the time of an answer already there.
  const changed = !asked.some((c) => c.answer?.at === saved.data);
  if (group && changed) {
    const { id, email } = session.user;
    after(async () => {
      const to = await familyEmailFor(id, group.schoolId, email ?? null);
      if (!to) return;
      const sent = await sendConsentCopy(to, { language: read, group: { ...group, children: asked }, who, agreed: agree, at: saved.data });
      if (!sent.ok) console.error("[parent/consent] the copy of an answer was not emailed");
    });
  }
  return json({ ok: true, at: saved.data });
}

function refused(hint: string) {
  const { error, field, status } = CONSENT_REFUSALS[hint]!;
  return json({ ok: false, error, field }, status);
}

function tooMany(retryAfterMs: number) {
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))) });
}

function failedRead(userId: string, error: unknown) {
  // Never the parent's fault: the slot goes back.
  reads.forget(userId);
  console.error("[parent/consent] read failed:", error);
  return json({ ok: false, error: FAILED }, 502);
}

function failedSave(userId: string, error: unknown) {
  answers.forget(userId);
  console.error("[parent/consent] an answer was not saved:", error);
  return json({ ok: false, error: NOT_SAVED, field: "failed" }, 502);
}
