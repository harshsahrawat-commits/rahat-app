import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { todayInIndia } from "@/lib/attendance/register";
import { readAttachableTemplates } from "@/lib/documents/notice-templates";
import { readAttachableForms } from "@/lib/documents/signing/notice-forms";
import { jevKey } from "@/lib/jev/system-one";
import { addDays, schoolDayIn } from "@/lib/calendar/days";
import { closedWhy } from "@/lib/calendar/words";
import { noticesCopy, reachesParents } from "@/lib/notices/compose";
import type { ClosedDay } from "@/lib/notices/due-closed";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { refusalWords } from "@/lib/school/refusal";
import { isUuid } from "@/lib/school/sessions";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { speechIsOn } from "@/lib/speech/sarvam";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { schoolCalendars } from "../../calendar-reads";
import { readAudienceKinds, readNotice } from "../read";
import NoticeForm, { type NoticeDraft } from "./NoticeForm";

export const metadata = { title: "Write a notice — Rahat" };

/**
 * "Write a notice" (docs/build-plan.md, decision 6; the owner's answers of 29
 * October 2026): who it is for, chosen from the groups Rahat records that the
 * person may write to, with how many it reaches today; a title and the text;
 * an optional deadline, with "About how many days does this take?" once
 * there is one; and Urgent. A notice is never edited after it is sent:
 * "Withdraw & edit" on a notice's page withdraws it and opens this form filled in
 * again (?from=<the withdrawn notice>). A notice to parents can carry one of
 * the school's issued documents, which each family signs once or twice, or
 * only reads (the signing tail's S4c); a notice to staff can carry one of the
 * sender's Workspace templates, which each person fills in and submits (S5).
 * A correction chooses either again while it is still offered. A notice to
 * parents also takes PDFs and photos of the sender's own (Harsh, 22 December
 * 2026), which a correction brings along.
 *
 * For whoever may write a notice to anyone; everyone else is told who the
 * page is for (#228). The school is the one in the address (#34).
 */
export default async function WriteNoticePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { school } = await params;
  const { from } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  const [kinds, settings] = await Promise.all([readAudienceKinds(actor), readSchoolSettings(actor.supabase, actor.schoolId)]);
  if (kinds.length === 0) {
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "notice_senders_only" }, who)} />;
  }

  const terms = termsFor(settings);
  const copy = noticesCopy(terms);
  const today = todayInIndia();
  const [draft, forms, templates, calendars] = await Promise.all([
    typeof from === "string" && isUuid(from) && user ? correcting(actor, from, user.id, today) : null,
    // Only someone who may write to parents is offered a form to attach, and to staff a template.
    kinds.some((k) => reachesParents(k.audience)) ? readAttachableForms(actor.supabase, actor.schoolId) : [],
    kinds.some((k) => !reachesParents(k.audience)) && user ? readAttachableTemplates(actor.supabase, { schoolId: actor.schoolId, userId: user.id }) : [],
    // The deadline's hint only: a calendar that cannot be read must not stop a notice being written.
    schoolCalendars(actor.schoolId).catch((e) => {
      console.error("[notices/new] school calendar unreadable:", e);
      return null;
    }),
  ]);
  // A Section's Class, for a notice to one Section; and the Classes the audiences offer, so each can be asked the calendar.
  const sectionIds = kinds.filter((k) => k.audience === "section").flatMap((k) => k.options.map((o) => o.id));
  const sectionRows = sectionIds.length === 0 ? [] : (readData(await actor.supabase.from("sections").select("id, class_level_id").eq("school_id", actor.schoolId).in("id", sectionIds)) ?? []);
  const classOfSection: Record<string, string> = Object.fromEntries(sectionRows.map((r) => [r.id, r.class_level_id]));
  const classLevelIds = [...new Set([...kinds.filter((k) => k.audience === "classes").flatMap((k) => k.options.map((o) => o.id)), ...Object.values(classOfSection)])];
  // The days from today to a year ahead on which the school, or one of those Classes, is closed, so the deadline field can name one (#985).
  const closedUntil = addDays(today, 400);
  const closed: ClosedDay[] = [];
  for (let d = today; calendars && d <= closedUntil; d = addDays(d, 1)) {
    const why = closedWhy(schoolDayIn(calendars, d, null));
    const classes: Record<string, string> = {};
    for (const id of classLevelIds) {
      const w = closedWhy(schoolDayIn(calendars, d, id));
      if (w) classes[id] = w;
    }
    if (why || Object.keys(classes).length > 0) closed.push({ day: d, why: why ?? null, classes });
  }

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link
        href={`/${school}/notices`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.form.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.form.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{draft ? copy.form.correcting : copy.form.intro}</p>
      <NoticeForm
        school={school}
        schoolId={actor.schoolId}
        kinds={kinds}
        terms={terms}
        today={today}
        draft={draft}
        rahatReads={jevKey() !== null}
        forms={forms}
        templates={templates}
        voiceOn={speechIsOn()}
        closed={closed}
        closedUntil={closedUntil}
        classOfSection={classOfSection}
      />
    </section>
  );
}

/**
 * The form filled in from a notice the person withdrew, to be corrected and
 * sent again: its audience when it is still one they may write to, its words,
 * and its deadline unless that has passed. Anything else is left empty.
 */
async function correcting(actor: NonNullable<Awaited<ReturnType<typeof staffForPage>>>, id: string, userId: string, today: string): Promise<NoticeDraft | null> {
  const n = await readNotice(actor, id, userId);
  if (!n || !n.mine || !n.withdrawnAt) return null;
  let child: NoticeDraft["child"] = null;
  if (n.audience === "child" && n.targets[0]) {
    const row = readData(
      await actor.supabase.from("students").select("id, full_name").eq("school_id", actor.schoolId).eq("id", n.targets[0]).maybeSingle(),
    );
    child = row ? { id: row.id, name: row.full_name } : null;
  }
  const due = n.dueOn && n.dueOn >= today ? n.dueOn : "";
  // The form it carried and the file it asked for, if any: its sender reads the attachment (notices_i_sent).
  const attachment = readData(
    await actor.supabase
      .from("notice_attachments")
      .select("issue_id, families_sign, template_document_id, asks_file")
      .eq("notice_id", n.id)
      .maybeSingle(),
  );
  // The files she added go with the corrected notice too, unless she takes one off.
  const added = readData(
    await actor.supabase.from("notice_added_files").select("file_id, name").eq("notice_id", n.id).order("position", { ascending: true }),
  );
  const carry =
    attachment?.issue_id || attachment?.asks_file
      ? {
          issueId: attachment.issue_id,
          familiesSign: attachment.families_sign === 1 || attachment.families_sign === 2 ? (attachment.families_sign as 1 | 2) : null,
          asksFile: attachment.asks_file,
        }
      : null;
  return {
    audience: n.audience,
    targets: n.targets,
    child,
    title: n.title,
    body: n.body,
    dueOn: due,
    leadDays: due && n.leadDays ? String(n.leadDays) : "",
    urgent: n.urgent,
    asksReply: n.asksReply,
    carry,
    templateId: attachment?.template_document_id ?? null,
    files: (added ?? []).map((f) => ({ fileId: f.file_id, name: f.name })),
  };
}
