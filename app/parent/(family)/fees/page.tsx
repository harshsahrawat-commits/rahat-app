import FamilyFees from "../../FamilyFees";

export const metadata = { title: "Fees — Rahat" };

/**
 * The family's Fees page (docs/fees.md, part 6). A thin server shell, for the
 * reason app/parent/page.tsx gives: every fact about the family arrives in the
 * browser, through GET /api/parent/children/[studentId]/fees. Behind the
 * family gate, so a parent who hasn't said yes yet is sent to the question first.
 */
export default function FeesPage() {
  return <FamilyFees />;
}
