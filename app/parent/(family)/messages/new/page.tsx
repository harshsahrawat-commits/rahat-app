import ParentNewMessage from "../../../ParentNewMessage";

export const metadata = { title: "New message — Rahat" };

/**
 * A parent's new message to the school about one of their children
 * (requests, capability 3, R5), opened from Messages or from "Ask Ritu
 * Sharma" and "Ask the office" on a child's page, which name the child
 * (?child=) and the person (?to=), or from "Not what you asked?" under a
 * teacher's answer Rahat gave again, which also brings the question
 * (?words=) and the kept answer (?kept=). A thin server shell: who the parent may
 * write to arrives in the browser through GET /api/parent/requests/people,
 * and Send goes through POST /api/parent/requests, which check both again.
 */
export default async function NewMessagePage({
  searchParams,
}: {
  searchParams: Promise<{ child?: string | string[]; to?: string | string[]; words?: string | string[]; kept?: string | string[] }>;
}) {
  const { child, to, words, kept } = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);
  return <ParentNewMessage childId={one(child)} to={one(to)} words={one(words)} kept={one(kept)} />;
}
