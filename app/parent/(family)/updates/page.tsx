import FamilyUpdates from "../../FamilyUpdates";

export const metadata = { title: "New updates in Rahat — Rahat" };

/**
 * New updates in Rahat on the parent side (Harsh's answer F-285;
 * docs/adapting-plan.md, section 5.8, row F3). A thin server shell, for the
 * reason app/parent/page.tsx gives: every fact about the family arrives in
 * the browser, through the parent endpoints. Behind the family gate, so a
 * parent who hasn't said yes yet is sent to the question first.
 */
export default function UpdatesPage() {
  return <FamilyUpdates />;
}
