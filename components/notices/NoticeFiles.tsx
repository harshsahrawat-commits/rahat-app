/**
 * The PDFs and photos that came with a notice, under its words: for the
 * family, on their page, and for its sender, the admin and the principal, on
 * theirs (the owner, 22 December 2026). `at` gives the address a file opens
 * at, which differs between the two. Each opens in a tab of its own, so the
 * notice stays where it was. Nothing for a notice with none.
 */

import { NOTICE_ADDED_FILES_WORDS } from "@/lib/documents/words";
import type { NoticeFile } from "@/lib/notices/added-files";
import { PROSE } from "@/lib/page-frame";

const LINK =
  "inline-flex min-h-[44px] max-w-full items-center rounded text-[16px] text-primary underline underline-offset-4 decoration-primary/40 [overflow-wrap:anywhere] hover:decoration-primary focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function NoticeFiles({ files, at }: { files: readonly NoticeFile[]; at: (fileId: string) => string }) {
  if (files.length === 0) return null;
  return (
    <section aria-labelledby="notice-added-files" className={`mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-2 ${PROSE}`}>
      <h2 id="notice-added-files" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
        {NOTICE_ADDED_FILES_WORDS.label}
      </h2>
      <ul>
        {files.map((f) => (
          <li key={f.id} className="min-w-0">
            <a href={at(f.id)} target="_blank" rel="noreferrer" className={LINK}>
              {f.name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
