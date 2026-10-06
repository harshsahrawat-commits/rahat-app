import WelcomeGuide from "../../WelcomeGuide";

/**
 * The school's welcome guide, for a parent (docs/admissions.md, step 11). A
 * thin server shell, for the reason app/parent/page.tsx gives: every fact
 * about the family arrives in the browser, through GET /api/parent/guide.
 * Behind the family gate, so a parent who hasn't said yes yet is sent to the
 * question first.
 */
export default function GuidePage() {
  return <WelcomeGuide />;
}
