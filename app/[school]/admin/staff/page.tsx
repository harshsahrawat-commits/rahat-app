import type { Metadata } from "next";
import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { DEFAULT_TERMS } from "@/lib/terms";
import { todayInIndia } from "../subjects/logic";
import { staffCopy } from "./copy";
import { requireAdminSchool } from "../guard";
import { partMetadata, partWords } from "./part-page";
import { readStaffSetUp } from "./setup-read";
import { staffTiles } from "./tiles";

// Staff (docs/staff-kinds.md; docs/school-architecture.md, part 7): a tile for
// each part, numbers only, each opening its own short page (Harsh, 13 December
// 2026, answer a; nothing was taken away): Add person (kind, then post title,
// then what they do, #225), Your staff (everyone, each with a line of what
// they do and a link to their own page), Kinds of account, Post titles, Class
// teachers of each Section of the current session, and Other responsibilities.
// Nothing here changes by itself from what the admin opened (audit F-254,
// lib/habits/adapts.ts). This server page only reads.
export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  return partMetadata(params, staffCopy(DEFAULT_TERMS).title);
}

type Tile = { label: string; href: string; count: string | null; line: string; detail: string | null };

export default async function StaffPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms, copy } = await partWords(found);
  const d = await readStaffSetUp(found, terms, undefined);
  const n = staffTiles(d, todayInIndia());
  const w = copy.tiles;
  const base = `/${found.slug}/admin/staff`;

  const tiles: Tile[] = [
    { label: copy.add.heading, href: `${base}/add`, count: null, line: w.add.line, detail: null },
    n.staff.onStaff === 0
      ? { label: copy.list.heading, href: `${base}/people`, count: null, line: w.staff.none, detail: null }
      : {
          label: copy.list.heading,
          href: `${base}/people`,
          count: String(n.staff.onStaff),
          line: w.staff.line(n.staff.onStaff),
          detail: n.staff.leaving > 0 ? w.staff.leaving(n.staff.leaving) : null,
        },
    { label: copy.kinds.heading, href: `${base}/kinds`, count: String(n.kinds), line: w.kinds.line(n.kinds), detail: null },
    { label: copy.designations.heading, href: `${base}/titles`, count: String(n.titles), line: w.titles.line(n.titles), detail: null },
    n.classTeachers === null
      ? { label: copy.classTeachers.heading, href: `${base}/class-teachers`, count: null, line: w.classTeachers.noSession, detail: null }
      : n.classTeachers.all === 0
        ? { label: copy.classTeachers.heading, href: `${base}/class-teachers`, count: null, line: w.classTeachers.noSections(n.classTeachers.session), detail: null }
        : {
            label: copy.classTeachers.heading,
            href: `${base}/class-teachers`,
            count: w.classTeachers.count(n.classTeachers.have, n.classTeachers.all),
            line: w.classTeachers.line(n.classTeachers.session),
            detail: null,
          },
    n.responsibilities === 0
      ? { label: copy.responsibilities.heading, href: `${base}/responsibilities`, count: null, line: w.responsibilities.none, detail: null }
      : {
          label: copy.responsibilities.heading,
          href: `${base}/responsibilities`,
          count: String(n.responsibilities),
          line: w.responsibilities.line(n.responsibilities),
          detail: null,
        },
  ];

  return (
    <div className="@container">
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      {/* Three a row from 52rem of content, as the home page's tiles: six sit 3 + 3 on a 1440 px laptop. */}
      <ul className="mt-10 grid grid-cols-1 gap-4 @min-[36rem]:grid-cols-2 @min-[52rem]:grid-cols-3">
        {tiles.map((t) => (
          <li key={t.href} className="flex flex-col rounded-md border border-border bg-surface px-5 py-4">
            <h2 className="text-[15px] font-medium text-muted">{t.label}</h2>
            {t.count ? <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{t.count}</p> : null}
            <p className={t.count ? "text-[18px] leading-[1.4] text-text" : "mt-1 text-[18px] leading-[1.4] text-text"}>{t.line}</p>
            {t.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{t.detail}</p> : null}
            <Link
              href={t.href}
              aria-label={w.openAria(t.label)}
              className="mt-auto inline-flex min-h-[44px] items-center self-start pt-2 text-[15px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
            >
              {w.open}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
