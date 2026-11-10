import { cookies } from "next/headers";
import { after } from "next/server";
import { staffAsker } from "@/lib/agent/ask";
import { noteRememberedDevice } from "@/lib/agent/away-sign-in";
import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { runDue } from "@/lib/agent/due";
import { realDueDeps } from "@/lib/agent/due-deps";
import { prepareReplies } from "@/lib/agent/prepare";
import { prepareAnswers } from "@/lib/agent/prepare-answers";
import { realPrepareAnswersDeps, realPrepareDeps } from "@/lib/agent/prepare-deps";
import { MARKER_COOKIE } from "@/lib/supabase/session-cookies";

export const runtime = "nodejs";

// Up to three due tasks and, beside them, up to three prepared replies and
// three families' answers, each a question of under a minute; a Vercel
// Function may run 300 seconds without the Pro plan.
export const maxDuration = 300;

/**
 * POST /api/rahat/due — run a member of staff's due scheduled tasks now that
 * they are in Rahat (the Rahat bar, step 16b; docs/rahat-bar.md, decision 5,
 * "prepare on arrival"). Body `{ school }`. The staff layout's DueRunner
 * calls it once per visit, after the page shows (components/app/DueRunner.tsx).
 *
 * Who is asking is the signed-in person's staff row in that school, re-read
 * here (staffAsker, as for a question in the bar), and everything the run
 * reads, it reads under their own sign-in (lib/agent/due.ts). The work is
 * also handed to after(), so it finishes even if the person closes the tab
 * before the answer comes back. On a remembered device it first records
 * this sign-in for "Let Rahat work while I'm gone" (step 17b,
 * lib/agent/away-sign-in.ts), which never stops the runs.
 *
 * Beside the tasks, it prepares the person's replies to the questions that
 * wait for them (capability 3, R12; lib/agent/prepare.ts), so a reply is
 * ready on the conversation, and, for whoever admits children, the office's
 * answers to families' questions whose window closes within two school days
 * (lib/agent/prepare-answers.ts), ready on the Questions page; a failure
 * there is logged and never stops the tasks. `prepared` counts the replies
 * and the families. Answers `{ ok: true, ran, skipped, prepared }` once the runs end,
 * so the page can show what they made; refused with words: no school (400),
 * a signed-out person (401), someone not on this school's staff (403), and
 * the school not answering (502).
 */
export async function POST(req: Request) {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    body = {};
  }
  const school = typeof body.school === "string" ? body.school : "";
  if (school.length === 0 || school.length > 100) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);

  const found = await staffAsker(school);
  if (!found.ok) {
    if (found.refusal === "sign_in") return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
    if (found.refusal === "not_staff") return barJson({ ok: false, error: BAR_WORDS.notYours }, 403);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
  await noteRememberedDevice(found.db, (await cookies()).get(MARKER_COOKIE)?.value, new Date());
  const replies = prepareReplies(realPrepareDeps(found)).catch((error: unknown) => {
    console.error("[rahat] replies could not be prepared:", error instanceof Error ? error.message : "error");
    return { prepared: 0 };
  });
  const answers = prepareAnswers(realPrepareAnswersDeps(found)).catch((error: unknown) => {
    console.error("[rahat] answers could not be prepared:", error instanceof Error ? error.message : "error");
    return { prepared: 0 };
  });
  const work = Promise.all([runDue(realDueDeps(found)), replies, answers]);
  after(work.then(
    () => undefined,
    () => undefined,
  ));
  try {
    const [{ ran, skipped }, r, a] = await work;
    return barJson({ ok: true, ran, skipped, prepared: r.prepared + a.prepared }, 200);
  } catch (error) {
    console.error("[rahat] scheduled tasks could not be run:", error instanceof Error ? error.message : "error");
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}
