import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { readScheduledTasks } from "@/lib/agent/scheduled-read";
import { shownTask } from "@/lib/agent/scheduled-view";
import { readShelf, readSkillsWaiting } from "@/lib/agent/skills-read";
import { staffForAction } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * GET /api/rahat/scheduled?school=… — a member of staff's scheduled tasks
 * at the school in the address, for the scheduled tasks view of Your chats
 * (the Rahat bar, step 16): running ones by their next run, then stopped
 * ones, the latest first.
 *
 * Who is asking is the signed-in person's staff row in that school
 * (staffForAction); the tasks are read under their own sign-in, so only
 * their own come back (lib/agent/scheduled-read.ts), with the skills they
 * can use, to name the skill a task follows; for one they can't use,
 * Rahat's server says whether it only waits for its line of School rules
 * (readSkillsWaiting). Answers
 * `{ ok: true, tasks: [{ id, title, words, when, nextRun, lastRun, lastChatId, stoppedOn, skill, skillGone, skillWaits, oneDate }] }`;
 * refused with words: no school (400), a signed-out person (401), someone
 * not on this school's staff (403) and the school not answering (502).
 */
export async function GET(req: Request) {
  const school = new URL(req.url).searchParams.get("school") ?? "";
  if (school.length === 0 || school.length > 100) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);

  const found = await staffForAction(school);
  if (!found.ok) {
    if (found.refusal === "sign_in") return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
    if (found.refusal === "not_staff") return barJson({ ok: false, error: BAR_WORDS.notYours }, 403);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
  const { actor } = found;
  try {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    if (!user) return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
    const tasks = await readScheduledTasks(actor.supabase, actor.schoolId, user.id);
    const shelf = tasks.some((t) => t.skillId !== null) ? await readShelf(actor.supabase, actor.schoolId, user.id) : [];
    const skills = new Map(shelf.map((s) => [s.skillId, s.name] as const));
    const unread = tasks.flatMap((t) => (t.skillId !== null && !skills.has(t.skillId) ? [t.skillId] : []));
    const waiting = unread.length > 0 ? await readSkillsWaiting(createAdminClient(), actor.schoolId, unread) : new Set<string>();
    return barJson({ ok: true, tasks: tasks.map((t) => shownTask(t, skills, waiting)) }, 200);
  } catch (error) {
    console.error("[rahat] scheduled tasks could not be read:", error instanceof Error ? error.message : "error");
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}
