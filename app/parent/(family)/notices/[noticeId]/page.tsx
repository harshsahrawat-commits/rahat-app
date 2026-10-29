import ParentNotice from "../../../ParentNotice";

export const metadata = { title: "Notice — Rahat" };

/**
 * One notice the school sent the family. A thin server shell, for the reason
 * app/parent/page.tsx gives: every fact about the family arrives in the
 * browser, through GET /api/parent/notices/[noticeId], the endpoint Android
 * and iOS will use.
 *
 * The id in the address is handed on untouched. Whether it names a notice
 * sent to the caller's family is the endpoint's answer to give, not this
 * file's.
 */
export default async function NoticePage({ params }: { params: Promise<{ noticeId: string }> }) {
  const { noticeId } = await params;
  return <ParentNotice noticeId={noticeId} />;
}
