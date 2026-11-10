import FamilyMessages from "../../FamilyMessages";

export const metadata = { title: "Messages — Rahat" };

/**
 * The family's conversations with the school (requests, capability 3, R5). A
 * thin server shell, for the reason app/parent/page.tsx gives: every fact
 * about the family arrives in the browser, through GET /api/parent/requests,
 * the endpoint Android and iOS will use. Behind the family gate, so a parent
 * who hasn't said yes yet is sent to the question first.
 */
export default function MessagesPage() {
  return <FamilyMessages />;
}
