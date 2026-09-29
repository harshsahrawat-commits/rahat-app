import type { Metadata } from "next";
import { PROSE } from "@/lib/page-frame";
import { DEFAULT_KIND_KEYS } from "@/lib/permissions/catalogue";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { staffCopy } from "./copy";
import DesignationsManager, { type DesignationView } from "./DesignationsManager";
import KindsManager, { type KindView } from "./KindsManager";
import { readAllStaff } from "./read";
import StaffManager, { type StaffView } from "./StaffManager";

// Staff (docs/staff-kinds.md; docs/school-architecture.md, part 7): on the
// left everyone who works at the school, on the right the school's own kinds
// of account and then its designations. Changes are made by the client
// components; this server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school))
      ? ADMIN_COPY.titles.forArea(staffCopy(DEFAULT_TERMS).title)
      : ADMIN_COPY.titles.notFound,
  };
}

/**
 * Rahat's default kinds first, in the catalogue's order (Admin, Principal,
 * Teacher…), which is the order a school thinks of them in; then the school's
 * own kinds by name. A built-in key the catalogue no longer lists sits between
 * the two.
 */
function kindRank(builtInKey: string | null): number {
  if (builtInKey === null) return DEFAULT_KIND_KEYS.length + 1;
  const i = DEFAULT_KIND_KEYS.indexOf(builtInKey);
  return i === -1 ? DEFAULT_KIND_KEYS.length : i;
}

export default async function StaffPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = staffCopy(terms);
  const supabase = await createClient();

  // Plain queries, no embeds: staff points at staff_kinds and
  // staff_designations by (id, school_id) pairs, and the page joins the three
  // lists itself, which also gives the holder counts in one pass.
  const [staffRows, kindsRes, designationsRes] = await Promise.all([
    readAllStaff(supabase, found.id),
    supabase
      .from("staff_kinds")
      .select("id, name, description, codes, built_in_key, no_sign_in, status, version")
      .eq("school_id", found.id),
    supabase
      .from("staff_designations")
      .select("id, name, archived_at")
      .eq("school_id", found.id)
      .order("sort_order")
      .order("name"),
  ]);
  const kindRows = (readData(kindsRes) ?? []).sort((a, b) => {
    const ra = kindRank(a.built_in_key);
    const rb = kindRank(b.built_in_key);
    return ra !== rb ? ra - rb : a.name.localeCompare(b.name);
  });
  const designationRows = readData(designationsRes) ?? [];

  const holders = new Map<string, number>();
  for (const s of staffRows) {
    if (s.kind_id) holders.set(s.kind_id, (holders.get(s.kind_id) ?? 0) + 1);
  }

  const kinds: KindView[] = kindRows.map((k) => ({
    id: k.id,
    name: k.name,
    description: k.description,
    codes: k.codes,
    builtInKey: k.built_in_key,
    isAdmin: k.built_in_key === "admin",
    noSignIn: k.no_sign_in,
    active: k.status === "active",
    retired: k.status === "retired",
    version: k.version,
    holders: holders.get(k.id) ?? 0,
  }));
  const designations: DesignationView[] = designationRows.map((d) => ({
    id: d.id,
    name: d.name,
    archived: d.archived_at !== null,
  }));

  const kindName = new Map(kinds.map((k) => [k.id, k.name] as const));
  const designationName = new Map(designations.map((d) => [d.id, d.name] as const));
  const staff: StaffView[] = staffRows.map((s) => ({
    id: s.id,
    name: s.full_name ?? s.email ?? "",
    signIn: s.user_id !== null,
    kindId: s.kind_id,
    kindName: s.kind_id ? (kindName.get(s.kind_id) ?? null) : null,
    designationId: s.designation_id,
    designationName: s.designation_id ? (designationName.get(s.designation_id) ?? null) : null,
    joinedOn: s.joined_on,
    leftOn: s.left_on,
  }));

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[17px] sm:text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>

      {/* The staff list takes the wider column: its rows and its add form are
          the broadest things on the page. The kinds and designations stack on
          the right; each kind's list of what it can do reads best measured. */}
      <div className="mt-10 xl:grid xl:grid-cols-[minmax(0,3fr)_minmax(22rem,2fr)] xl:gap-12 2xl:gap-16">
        <StaffManager school={found.slug} terms={terms} staff={staff} kinds={kinds} designations={designations} />
        <div className="mt-12 flex min-w-0 flex-col gap-12 xl:mt-0">
          <KindsManager school={found.slug} terms={terms} kinds={kinds} />
          <DesignationsManager school={found.slug} terms={terms} designations={designations} />
        </div>
      </div>
    </div>
  );
}
