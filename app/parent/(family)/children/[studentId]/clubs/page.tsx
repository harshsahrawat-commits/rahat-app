import ClubChoices from "../../../../ClubChoices";

/**
 * Choosing one child's clubs while the school asks. A thin server shell, like
 * the child's own page beside it: whether the address names one of the
 * caller's own children is the endpoints' answer to give, not this file's.
 */
export default async function ClubChoicesPage({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await params;
  return <ClubChoices studentId={studentId} />;
}
