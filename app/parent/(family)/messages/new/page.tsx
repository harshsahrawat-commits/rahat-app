import ParentNewMessage from "../../../ParentNewMessage";

export const metadata = { title: "New message — Rahat" };

/**
 * A parent's new message to the school about one of their children
 * (requests, capability 3, R5), opened from Messages or from "Ask Ritu
 * Sharma" and "Ask the office" on a child's page, which name the child
 * (?child=) and the person (?to=). A thin server shell: who the parent may
 * write to arrives in the browser through GET /api/parent/requests/people,
 * and Send goes through POST /api/parent/requests, which check both again.
 */
export default async function NewMessagePage({ searchParams }: { searchParams: Promise<{ child?: string | string[]; to?: string | string[] }> }) {
  const { child, to } = await searchParams;
  return <ParentNewMessage childId={typeof child === "string" ? child : null} to={typeof to === "string" ? to : null} />;
}
