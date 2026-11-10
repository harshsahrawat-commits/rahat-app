import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isId } from "@/lib/requests/compose";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import { readRequestPeople } from "@/lib/requests/read";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import NewMessageForm from "./NewMessageForm";

export const metadata = { title: "New message — Rahat" };

const words = MESSAGES_WORDS.compose;

/**
 * New message, for every member of staff (requests, capability 3, R4; the
 * owner's answer 20 of 9 November 2026: "'New message' picks from the people
 * they may write to"). The picker is the address book the database answers
 * for the person (request_people(), migration 20261110150000): the office and
 * every colleague on Rahat; and, about a child (?child=), that child's
 * parents when the child is within the person's reach for notices and a
 * parent is on Rahat, and the child's Class teacher and subject teachers
 * first. Nobody is offered a leaver, a child or themselves, and sending
 * checks the choice again.
 *
 * The child is found on the form (GET /api/notices/children, the children
 * within the person's reach for notices), or arrives in the address from a
 * child's page; one of another school, or not a child's id, is left out.
 * The school is the one in the address (#34).
 */
export default async function NewMessagePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ child?: string | string[] }>;
}) {
  const { school } = await params;
  const { child } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const asked = typeof child === "string" && isId(child) ? child.toLowerCase() : null;
  const about = asked
    ? readData(
        await actor.supabase
          .from("students")
          .select("id, full_name")
          .eq("school_id", actor.schoolId)
          .eq("id", asked)
          .is("archived_at", null)
          .maybeSingle(),
      )
    : null;
  const people = await readRequestPeople(actor.supabase, actor.schoolId, "staff", about?.id ?? null);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <a href={`/${school}/messages`} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {words.back}
      </a>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro}</p>
      <NewMessageForm
        school={school}
        schoolId={actor.schoolId}
        people={people}
        about={about ? { id: about.id, name: about.full_name } : null}
        today={todayInIndia()}
      />
    </section>
  );
}
