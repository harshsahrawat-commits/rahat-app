import FamilyLibrary from "../../FamilyLibrary";

export const metadata = { title: "Library — Rahat" };

/**
 * The family's Library page (docs/library.md, part 10). A thin server shell,
 * for the reason app/parent/page.tsx gives: every fact about the family
 * arrives in the browser, through GET /api/parent/children/[studentId]/books.
 */
export default function LibraryPage() {
  return <FamilyLibrary />;
}
