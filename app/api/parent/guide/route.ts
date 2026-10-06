import { NextResponse } from "next/server";
import { GUIDE_BUCKET } from "@/lib/school/welcome-guide-rules";
import { LINK_SECONDS } from "@/lib/school/welcome-guide";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Opened once after a parent confirms a child, and from the menu now and then.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

type GuideRow = {
  student_id: string;
  student_name: string;
  school_id: string;
  school_name: string;
  class_label: string | null;
  class_name: string | null;
  class_teacher: string | null;
  timings: string | null;
  first_day: string | null;
  uniform: string | null;
  contacts: string | null;
  guide_updated_at: string | null;
  book_list: unknown;
  book_list_uploaded_at: string | null;
};

type Page = { n: number; path: string; type: string };

/**
 * GET /api/parent/guide — the school's welcome guide, for a parent
 * (docs/admissions.md, step 11): per school where they have confirmed a child,
 * the four parts the school's admin wrote, and per child their Section, their
 * Class teacher and the newest book list of their Class, as links that work
 * for ten minutes.
 *
 * WHOSE. Everything comes from `parent_welcome_guides()` (migration
 * 20261006160000), which is self-scoped to the caller's OWN confirmed
 * children, as `parent_children_display()` is, and takes no argument to probe
 * with. A parent who has not said yes yet gets an empty list.
 *
 * THE FILES stay in the private bucket `school-guides`. The function hands this
 * route their paths only after the parent's own read has found them, and the
 * route signs them with the secret key, as the admin's page does; the paths
 * themselves never leave the server. A link that couldn't be made is null, and
 * the screen says so.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(retryAfterSec),
    });
  }

  const { data, error } = await session.supabase.rpc("parent_welcome_guides");
  if (error) {
    limiter.forget(session.user.id);
    console.error("[parent/guide] read failed:", error);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  const rows = (data ?? []) as GuideRow[];

  const pagesOf = (row: GuideRow): Page[] =>
    Array.isArray(row.book_list)
      ? (row.book_list as Partial<Page>[]).filter((p): p is Page => typeof p?.path === "string" && typeof p?.n === "number")
      : [];
  const links = await signLinks(rows.flatMap((row) => pagesOf(row).map((p) => p.path)));

  const schools = new Map<string, ReturnType<typeof schoolOf>>();
  const ordered = [...rows].sort(
    (a, b) => a.school_name.localeCompare(b.school_name) || a.student_name.localeCompare(b.student_name),
  );
  for (const row of ordered) {
    const school = schools.get(row.school_id) ?? schoolOf(row);
    const pages = pagesOf(row);
    school.children.push({
      id: row.student_id,
      fullName: row.student_name,
      classLabel: row.class_label,
      className: row.class_name,
      classTeacher: row.class_teacher,
      bookList:
        pages.length > 0
          ? {
              uploadedAt: row.book_list_uploaded_at,
              pages: pages.map((p) => ({ n: p.n, type: p.type, url: links.get(p.path) ?? null })),
            }
          : null,
    });
    schools.set(row.school_id, school);
  }

  return json({ ok: true, linkMinutes: LINK_SECONDS / 60, schools: [...schools.values()] });
}

function schoolOf(row: GuideRow) {
  return {
    schoolId: row.school_id,
    schoolName: row.school_name,
    // Null until the school's admin first saves its guide.
    guide:
      row.guide_updated_at === null
        ? null
        : {
            timings: row.timings ?? "",
            firstDay: row.first_day ?? "",
            uniform: row.uniform ?? "",
            contacts: row.contacts ?? "",
            updatedAt: row.guide_updated_at,
          },
    children: [] as {
      id: string;
      fullName: string;
      classLabel: string | null;
      className: string | null;
      classTeacher: string | null;
      bookList: { uploadedAt: string | null; pages: { n: number; type: string; url: string | null }[] } | null;
    }[],
  };
}

/** Links to the book lists' pages, made only now that the parent's own read found them. */
async function signLinks(paths: string[]): Promise<Map<string, string>> {
  const links = new Map<string, string>();
  if (paths.length === 0) return links;
  try {
    const { data, error } = await createAdminClient().storage.from(GUIDE_BUCKET).createSignedUrls(paths, LINK_SECONDS);
    if (error) throw error;
    for (const l of data ?? []) if (l.path && l.signedUrl) links.set(l.path, l.signedUrl);
  } catch (e) {
    console.error("[parent/guide] couldn't make book list links:", e);
  }
  return links;
}

/** Every parent response is private and uncacheable — one family's register. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
