import FamilyNotices from "../../FamilyNotices";

export const metadata = { title: "Notices — Rahat" };

/**
 * The family's notices from the last year (#448). A thin server shell, for
 * the reason app/parent/page.tsx gives: every fact about the family arrives
 * in the browser, through GET /api/parent/notices. Behind the family gate, so
 * a parent who hasn't said yes yet is sent to the question first.
 */
export default function NoticesPage() {
  return <FamilyNotices />;
}
