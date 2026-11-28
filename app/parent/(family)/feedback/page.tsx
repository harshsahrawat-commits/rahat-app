import FamilyFeedback from "../../FamilyFeedback";

export const metadata = { title: "Feedback and ideas — Rahat" };

/**
 * Feedback and ideas, what a parent tells the Rahat team (docs/adapting-plan.md,
 * section 5.8, pull request F1). A thin server shell, for the reason
 * app/parent/page.tsx gives: every fact about the family arrives in the
 * browser, through the parent endpoints. Behind the family gate, so a parent
 * who hasn't said yes yet is sent to the question first.
 */
export default function FeedbackPage() {
  return <FamilyFeedback />;
}
