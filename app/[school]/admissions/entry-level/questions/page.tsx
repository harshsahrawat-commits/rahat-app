import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import type { ShownCard } from "@/lib/agent/cards";
import { receivedAt } from "@/lib/admissions/applications";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import AnswerForm from "./AnswerForm";
import { questionsCopy } from "./copy";
import PreparedAnswer from "./PreparedAnswer";
import { readPreparedAnswers } from "./prepared";

export const metadata = { title: "Questions from parents — Rahat" };

/**
 * Families' questions about their entry-level points (docs/admissions.md,
 * step 18), asked from their application's own page in the scheme's windows
 * (Delhi's circular of 22 November 2025, paragraph 18). Whoever holds "admit
 * children" answers each, once; Rahat emails the answer and keeps question
 * and answer as the school's register. The admin sees (the owner, 8 October
 * 2026). Everyone else on staff is told who the page is for (#228).
 *
 * A mistake a question finds is put right in Checking claims and counts from
 * the second list; the first list stays as it went up (the owner, 8 October
 * 2026). Everything is read through the person's own client.
 *
 * Two school days before a window closes, Rahat drafts the answers still
 * owed for whoever admits children and arrives first (capability 3, R12;
 * lib/admissions/prepared-answers.ts): each shows under its question as
 * "Rahat prepared an answer", the card with Approve, Edit and Decline, above
 * the answer box, which stays for an answer of their own.
 */
export default async function QuestionsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!isAdminRole(actor.role) && !can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admissions_only" }, who)} />;
  }

  const { supabase, schoolId } = actor;
  const [settings, questionRows] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase
      .from("admission_questions")
      .select("id, application_id, round, question, asked_at, answer, answered_at, answered_by, answer_emailed")
      .eq("school_id", schoolId)
      .order("asked_at", { ascending: true }),
  ]);
  const terms = termsFor(settings);
  const copy = questionsCopy(terms);
  const decides = can(actor, "pupils.admit");
  const rows = readData(questionRows) ?? [];
  const appIds = [...new Set(rows.map((q) => q.application_id))];
  const staffIds = [...new Set(rows.map((q) => q.answered_by).filter((s): s is string => s !== null))];
  const [appRows, staffRows] = await Promise.all([
    appIds.length
      ? supabase.from("admission_applications").select("id, reference, first_name, last_name, class_levels!inner(name)").in("id", appIds)
      : Promise.resolve({ data: [], error: null }),
    staffIds.length ? supabase.from("staff").select("id, full_name").in("id", staffIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const apps = new Map((readData(appRows) ?? []).map((a) => [a.id, a]));
  const staffName = (id: string | null) => (id ? ((readData(staffRows) ?? []).find((s) => s.id === id)?.full_name ?? null) : null);
  const open = rows.filter((q) => q.answered_at === null);
  const prepared = decides ? await readPreparedAnswers(supabase, schoolId, open.map((q) => q.id)) : new Map<string, ShownCard>();
  // The latest answers first: the register is long by the second window.
  const answered = rows.filter((q) => q.answered_at !== null).sort((a, b) => (b.answered_at ?? "").localeCompare(a.answered_at ?? ""));

  const card = (q: (typeof rows)[number]) => {
    const a = apps.get(q.application_id);
    const name = a ? [a.first_name, a.last_name].filter(Boolean).join(" ") : "";
    const klass = a ? (a.class_levels as unknown as { name: string }).name : "";
    return (
      <li key={q.id} className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="text-[18px] font-medium text-text">
            {name} <span className="font-normal text-muted">· {klass}</span>
          </p>
          <Link href={`/${school}/admissions/${q.application_id}`} className="text-[15px] text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
            {copy.card.open}
          </Link>
        </div>
        <p className="text-[15px] text-muted">
          <span className="tabular-nums">{a?.reference}</span> · {copy.card.round[q.round as "first" | "second"]} · {copy.card.asked(receivedAt(q.asked_at))}
        </p>
        <p className={`whitespace-pre-wrap text-[18px] leading-[1.5] text-text ${PROSE}`}>{q.question}</p>
        {q.answered_at && q.answer ? (
          <div className="flex flex-col gap-1 border-l-2 border-edge pl-4">
            <p className={`whitespace-pre-wrap text-[18px] leading-[1.5] text-text ${PROSE}`}>{q.answer}</p>
            <p className="text-[15px] text-muted">
              {copy.card.answeredBy(receivedAt(q.answered_at), staffName(q.answered_by))}{" "}
              {q.answer_emailed === true ? copy.card.emailed : q.answer_emailed === false ? copy.card.notEmailed : null}
            </p>
          </div>
        ) : decides ? (
          <>
            {prepared.has(q.id) ? <PreparedAnswer school={school} questionId={q.id} card={prepared.get(q.id)!} /> : null}
            <AnswerForm school={school} questionId={q.id} terms={terms} />
          </>
        ) : null}
      </li>
    );
  };

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link href={`/${school}/admissions/entry-level`} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {copy.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <p className={`mt-3 text-[15px] leading-[1.5] text-muted ${PROSE}`}>
        {copy.correcting}{" "}
        <Link href={`/${school}/admissions/entry-level/claims`} className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
          {copy.checkClaims}
        </Link>
      </p>
      {!decides ? <p className="mt-3 text-[15px] text-muted">{copy.adminNote}</p> : null}

      {rows.length === 0 ? (
        <p className="mt-8 text-[18px] text-text">{copy.none}</p>
      ) : (
        <div className="mt-8 grid gap-10 xl:grid-cols-2">
          <section className="flex flex-col gap-4" aria-labelledby="open-heading">
            <h2 id="open-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
              {copy.toAnswer(open.length)}
            </h2>
            {open.length === 0 ? <p className="text-[18px] text-muted">{copy.noneOpen}</p> : <ul className="flex flex-col gap-4">{open.map(card)}</ul>}
          </section>
          <section className="flex flex-col gap-4" aria-labelledby="answered-heading">
            <h2 id="answered-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
              {copy.answered(answered.length)}
            </h2>
            {answered.length > 0 ? <ul className="flex flex-col gap-4">{answered.map(card)}</ul> : null}
          </section>
        </div>
      )}
    </section>
  );
}
