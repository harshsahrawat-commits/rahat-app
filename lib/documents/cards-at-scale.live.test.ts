import { describe, expect, it, vi } from "vitest";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { nextgenStatus } from "@/scripts/nextgen/stack.mjs";
import { connectLocal } from "@/scripts/school-import/db.mjs";
import type { Database } from "@/lib/supabase/database.types";
import { issueReportCard } from "./card-issuing";
import { joinPdfs } from "./print/join";

// Issuing files with the secret key on the server (lib/supabase/admin.ts); here, on this machine, the test is that server.
vi.mock("server-only", () => ({}));

/**
 * A whole term's report cards at a full school's size (the documents plan's
 * check "Issuing: a term's 2,625 report cards: rendered in parallel in under
 * five minutes; fingerprints recorded", docs/documents-plan.md; the testing
 * phase of docs/documents.md, section 10). `npm run cards:scale`, on the Mac,
 * with NextGen's own stack running (docs/operations.md, "NextGen's own local
 * stack"). Never production: it reaches only a stack on this machine, through
 * a connection that refuses any database that is not.
 *
 * What it does, in order:
 *   1. Signs in as the school's issuer (the principal) by a code Auth makes
 *      on this stack, so the database decides what they may issue, as on the
 *      Report cards page.
 *   2. Finds the term (CARDS_TERM, by name, in the current session) and
 *      every child placed in a Section on the term's last day, or today if
 *      the term is still running. A child whose card for the term is already
 *      issued is left alone, so a second run issues only what is left.
 *   3. Issues each card through issueReportCard(), the code the principal's
 *      Issue button runs, CARDS_AT_ONCE at a time, and times the whole term.
 *   4. Checks every card it issued: one standing card per child for the
 *      term, numbered, with its PDF filed and its fingerprint recorded.
 *   5. Times "Download all" for the three largest Sections: their issued
 *      PDFs fetched and joined into one, as the browser does.
 *   6. Prints the counts and times, and fails when the term took five
 *      minutes or more, or any card failed.
 *
 * Issued documents are write-once, so the term it issues stays issued on
 * that stack. On NextGen use a term the videos do not show being issued
 * (Term 1: a school on 22 December has issued it long ago).
 *
 * Counts, names of Sections and times only; no key or address with a
 * password is printed.
 */

const SKIP = process.env.SKIP_CARDS_AT_SCALE !== "0";
const STACK = resolve(process.env.CARDS_STACK ?? join(homedir(), "Desktop", "Rahat-NextGen", "stack"));
const SCHOOL = process.env.CARDS_SCHOOL ?? "nextgen";
const ISSUER = (process.env.CARDS_ISSUER ?? "principal@nextgen.test").toLowerCase();
const TERM = process.env.CARDS_TERM ?? "";
const AT_ONCE = Math.max(1, Number(process.env.CARDS_AT_ONCE ?? 8) || 8);
const LIMIT_MS = 5 * 60_000;

const say = (what: string) => console.log(`[cards at scale ${new Date().toISOString().slice(11, 19)}] ${what}`);
const indiaToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** The stack's address and keys: given by the caller (a stack started elsewhere on this machine), else NextGen's own. */
function stack(): { api: string; publishable: string; secret: string; db: string } {
  if (process.env.CARDS_API_URL && process.env.CARDS_PUBLISHABLE_KEY && process.env.CARDS_SECRET_KEY && process.env.CARDS_DB_URL) {
    const host = new URL(process.env.CARDS_API_URL).hostname;
    if (!["127.0.0.1", "localhost"].includes(host)) throw new Error("CARDS_API_URL is not a stack on this machine");
    return { api: process.env.CARDS_API_URL, publishable: process.env.CARDS_PUBLISHABLE_KEY, secret: process.env.CARDS_SECRET_KEY, db: process.env.CARDS_DB_URL };
  }
  const s = nextgenStatus(STACK) as Record<string, string>;
  return { api: s.API_URL, publishable: s.PUBLISHABLE_KEY, secret: s.SECRET_KEY, db: s.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54422/postgres" };
}

/** Runs `work` over `items`, `n` at a time, in order of starting. */
async function pool<T>(items: readonly T[], n: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

const percentile = (ms: number[], p: number) => [...ms].sort((a, b) => a - b)[Math.min(ms.length - 1, Math.floor((p / 100) * ms.length))] ?? 0;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

describe.skipIf(SKIP)("a term's report cards at a full school's size (local only)", () => {
  it("issues every child's card for the term in under five minutes, each numbered, filed and fingerprinted", { timeout: 60 * 60_000 }, async () => {
    if (!TERM) throw new Error("say which term with CARDS_TERM, by its name in the current session (for example CARDS_TERM='Term 1')");
    const s = stack();
    // issueReportCard() prints and files with the secret key, read from the environment as the app reads it.
    process.env.NEXT_PUBLIC_SUPABASE_URL = s.api;
    process.env.SUPABASE_SECRET_KEY = s.secret;
    const pg = await connectLocal(s.db);
    try {
      const today = indiaToday();
      const school = (await pg.query<{ id: string; current_session_id: string | null }>("select id, current_session_id from public.schools where slug = $1", [SCHOOL])).rows[0];
      if (!school?.current_session_id) throw new Error(`there is no school at /${SCHOOL} with a current session on this stack`);
      const term = (
        await pg.query<{ id: string; ends_on: string }>(
          "select id, ends_on::text from public.session_terms where school_id = $1 and session_id = $2 and name = $3",
          [school.id, school.current_session_id, TERM],
        )
      ).rows[0];
      if (!term) throw new Error(`the current session has no term called ${TERM}`);
      const onDay = term.ends_on < today ? term.ends_on : today;
      const prefix = (await pg.query<{ number_prefix: string | null }>("select number_prefix from public.document_settings where school_id = $1", [school.id])).rows[0]?.number_prefix;
      if (!prefix) throw new Error(`/${SCHOOL} has no number prefix yet: the admin sets one in School set-up, Documents, before anything is issued`);

      // 1. The issuer, signed in by a code Auth makes on this stack.
      const admin = createClient<Database>(s.api, s.secret, { auth: { persistSession: false, autoRefreshToken: false } });
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email: ISSUER });
      if (link.error || !link.data.properties?.email_otp) throw new Error(`could not make a sign-in code for ${ISSUER}: ${link.error?.message ?? "no code"}`);
      // The session refreshes itself: a slow run outlasts the stack's 15-minute token.
      const db: SupabaseClient<Database> = createClient<Database>(s.api, s.publishable, { auth: { persistSession: false, autoRefreshToken: true } });
      const signed = await db.auth.verifyOtp({ email: ISSUER, token: link.data.properties.email_otp, type: "email" });
      if (signed.error || !signed.data.user) throw new Error(`could not sign in as ${ISSUER}: ${signed.error?.message ?? "no user"}`);
      const userId = signed.data.user.id;

      // 2. Every child placed in a Section on that day, and whether the term's card is issued already.
      const children = (
        await pg.query<{ student_id: string; section_id: string; section: string; issued: boolean }>(
          `select distinct on (e.student_id) e.student_id, e.section_id, coalesce(cl.short_name, cl.name) || '-' || se.name as section,
                  exists (select 1 from public.issued_documents d
                           where d.school_id = e.school_id and d.kind = 'report_card' and d.student_id = e.student_id
                             and d.term_id = $2 and d.pdf_file_id is not null) as issued
             from public.enrollments e
             join public.sections se on se.id = e.section_id and se.school_id = e.school_id
             join public.class_levels cl on cl.id = se.class_level_id and cl.school_id = se.school_id
            where e.school_id = $1 and e.section_id is not null
              and e.valid_from <= $3 and (e.valid_to is null or e.valid_to >= $3)
            order by e.student_id, e.valid_from desc, e.valid_to desc nulls first`,
          [school.id, term.id, onDay],
        )
      ).rows.sort((a, b) => a.section.localeCompare(b.section));
      const todo = children.filter((c) => !c.issued);
      const sections = new Set(children.map((c) => c.section_id)).size;
      say(`${children.length} children in ${sections} Sections on ${onDay}; ${children.length - todo.length} cards issued before; ${todo.length} to issue, ${AT_ONCE} at a time`);

      // 3. Issued as the Issue button does, AT_ONCE at a time.
      const times: number[] = [];
      const failed: { section: string; error: string }[] = [];
      const started = Date.now();
      let done = 0;
      await pool(todo, AT_ONCE, async (c) => {
        const t = Date.now();
        const r = await issueReportCard(db, { schoolId: school.id, userId, sectionId: c.section_id, studentId: c.student_id, termId: term.id, today }, "Couldn't reach Rahat");
        times.push(Date.now() - t);
        if (!r.ok) failed.push({ section: c.section, error: r.error });
        if (++done % 250 === 0) say(`${done} of ${todo.length} after ${seconds(Date.now() - started)}`);
      });
      const took = Date.now() - started;
      say(`issued ${todo.length - failed.length} of ${todo.length} in ${seconds(took)}; each card took ${seconds(percentile(times, 50))} at the median, ${seconds(percentile(times, 95))} at the 95th percentile`);
      const reasons = new Map<string, number>();
      for (const f of failed) reasons.set(f.error, (reasons.get(f.error) ?? 0) + 1);
      for (const [error, n] of reasons) say(`${n} failed: ${error}`);

      // 4. One standing card per child, numbered, filed and fingerprinted.
      const check = (
        await pg.query<{ standing: number; children: number; numbers: number; fingerprinted: number }>(
          `select count(*)::int as standing, count(distinct d.student_id)::int as children, count(distinct d.number)::int as numbers,
                  count(*) filter (where f.sha256 ~ '^[0-9a-f]{64}$')::int as fingerprinted
             from public.issued_documents d
             left join public.files f on f.id = d.pdf_file_id
            where d.school_id = $1 and d.kind = 'report_card' and d.term_id = $2 and d.pdf_file_id is not null
              and d.student_id = any($3::uuid[])
              and not exists (select 1 from public.issued_documents r where r.school_id = d.school_id and r.replaces_id = d.id)`,
          [school.id, term.id, children.map((c) => c.student_id)],
        )
      ).rows[0];
      say(`standing cards for the term: ${check.standing} for ${check.children} children, ${check.numbers} distinct numbers, ${check.fingerprinted} fingerprinted`);

      // 5. "Download all" for the three largest Sections: fetched and joined as the browser does.
      const largest = (
        await pg.query<{ section_id: string; section: string }>(
          `select d_sec.section_id, d_sec.section from (
             select e.section_id, coalesce(cl.short_name, cl.name) || '-' || se.name as section, count(*) as n
               from public.enrollments e
               join public.sections se on se.id = e.section_id
               join public.class_levels cl on cl.id = se.class_level_id
              where e.school_id = $1 and e.valid_from <= $2 and (e.valid_to is null or e.valid_to >= $2)
              group by 1, 2 order by n desc limit 3) d_sec`,
          [school.id, onDay],
        )
      ).rows;
      for (const sec of largest) {
        const t = Date.now();
        const paths = (
          await pg.query<{ path: string; roll_no: number | null }>(
            `select distinct on (d.student_id) f.storage_path as path, e.roll_no from public.issued_documents d join public.files f on f.id = d.pdf_file_id
               join public.enrollments e on e.student_id = d.student_id and e.school_id = d.school_id and e.section_id = $3
                and e.valid_from <= $4 and (e.valid_to is null or e.valid_to >= $4)
              where d.school_id = $1 and d.kind = 'report_card' and d.term_id = $2
                and not exists (select 1 from public.issued_documents r where r.school_id = d.school_id and r.replaces_id = d.id)
                and d.pdf_file_id is not null
              order by d.student_id, e.valid_from desc`,
            [school.id, term.id, sec.section_id, onDay],
          )
        ).rows
          .sort((a, b) => (a.roll_no ?? Infinity) - (b.roll_no ?? Infinity))
          .map((r) => r.path);
        const files = await Promise.all(
          paths.map(async (p) => {
            const got = await admin.storage.from("workspace-files").download(p);
            if (got.error) throw new Error(`a card of ${sec.section} could not be read: ${got.error.message}`);
            return got.data.arrayBuffer();
          }),
        );
        const joined = await joinPdfs(files, `Report cards for ${sec.section}, ${TERM}`);
        say(`Download all, ${sec.section}: ${paths.length} cards joined into ${(joined.byteLength / 1_048_576).toFixed(1)} MB in ${seconds(Date.now() - t)}`);
      }

      // 6. The verdict.
      expect(failed, "every card issues").toEqual([]);
      expect(check.children, "one standing card for every child").toBe(children.length);
      expect(check.standing).toBe(check.children);
      expect(check.numbers).toBe(check.standing);
      expect(check.fingerprinted).toBe(check.standing);
      // Five minutes is a promise about a whole term: a run that found cards already issued timed only part of it.
      expect(todo.length, "a whole term timed: no card of this term was issued before the run, so pick a term nothing has issued").toBe(children.length);
      expect(took, "the term's cards in under five minutes").toBeLessThan(LIMIT_MS);
    } finally {
      await pg.end();
    }
  });
});
