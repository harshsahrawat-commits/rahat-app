import FamilyMemory from "../../FamilyMemory";

export const metadata = { title: "My memory — Rahat" };

/**
 * My memory, the parent's own notes (the memory plan, pull request 5). A thin
 * server shell, for the reason app/parent/page.tsx gives: every fact about
 * the family arrives in the browser, through the parent endpoints. Behind the
 * family gate, so a parent who hasn't said yes yet is sent to the question
 * first.
 */
export default function MemoryPage() {
  return <FamilyMemory />;
}
