import ParentConversation from "../../../ParentConversation";

export const metadata = { title: "Conversation — Rahat" };

/**
 * One of the family's conversations with the school (requests, capability 3,
 * R5). A thin server shell, for the reason app/parent/page.tsx gives:
 * everything arrives in the browser, through GET and POST
 * /api/parent/requests/[requestId]. `?sent=1` just after sending, so the page
 * says whom it went to.
 *
 * The id in the address is handed on untouched. Whether it names a
 * conversation of the caller's family is the endpoint's answer to give, not
 * this file's.
 */
export default async function ConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ requestId: string }>;
  searchParams: Promise<{ sent?: string | string[] }>;
}) {
  const { requestId } = await params;
  const { sent } = await searchParams;
  return <ParentConversation requestId={requestId} justSent={sent === "1"} />;
}
