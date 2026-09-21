import ChildDashboard from "../../../ChildDashboard";

/**
 * One child's page. A thin server shell, for the reason app/parent/page.tsx
 * gives: every fact about the family arrives in the browser, through the same
 * /api/parent/* endpoints Android will use.
 *
 * The id in the address is handed on untouched. Whether it names one of the
 * caller's own children is the endpoints' answer to give, not this file's.
 */
export default async function ChildPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = await params;
  return <ChildDashboard studentId={studentId} />;
}
