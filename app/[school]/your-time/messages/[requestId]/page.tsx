import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { questionStatus, YOUR_TIME_WORDS as words } from "@/lib/leaving/your-time-words";
import { isId } from "@/lib/requests/compose";
import { readConversation, staffMe } from "@/lib/requests/read";
import { leaverForPage } from "@/lib/school/leaver-actor";
import { ReplyForm } from "../../YourTimeForms";

// One of the leaver's questions to the office, on "Your time at the school"
// (the leaving plan, Part 9, check 8): its messages in order, and a box to
// write again while it is open. Read through the leaver's own client:
// requests_i_see() shows them only their questions to the office with no
// child or Section in them (leaver_office_requests(), 20261202230000), so any
// other address is not found. The office's side is named as the office.

export const metadata: Metadata = { title: "Your message to the office — Rahat" };

const TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function YourTimeConversationPage({ params }: { params: Promise<{ school: string; requestId: string }> }) {
  const { school, requestId } = await params;
  if (!isId(requestId)) notFound();
  const actor = await leaverForPage(school);
  if (!actor) notFound();

  const conversation = await readConversation(actor.supabase, requestId, await staffMe(actor.supabase, actor.staffId));
  if (!conversation || conversation.request.schoolId !== actor.schoolId) notFound();
  const { request, messages } = conversation;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/your-time`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.backToYourTime}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{request.title}</h1>
      <p className="mt-2 text-[16px] text-muted">{questionStatus(request.state, messages.filter((m) => m.side !== "rahat").at(-1)?.side)}</p>
      <ol className={`mt-6 flex flex-col gap-4 ${PROSE}`}>
        {messages.map((m) => (
          <li key={m.id} className={`rounded-xl border border-border p-4 ${m.side === "asker" ? "bg-surface" : "bg-primary-tint"}`}>
            <p className="text-[14px] text-muted">
              {m.side === "asker" ? words.you : m.side === "rahat" ? "Rahat" : words.office} · {TIME.format(new Date(m.sentAt))}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-[17px] leading-[1.5] text-text">{m.body}</p>
          </li>
        ))}
      </ol>
      {request.state === "open" ? <ReplyForm school={school} requestId={request.id} /> : null}
    </div>
  );
}
