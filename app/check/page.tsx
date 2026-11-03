import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { normalizeCheckCode } from "@/lib/documents/issue";
import CheckView from "./CheckView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Check a school document — Rahat",
  robots: { index: false, follow: false },
};

/**
 * app.userahat.com/check (the documents' core, pull request 10, part a): the
 * box where anyone types the code printed along the bottom of an issued
 * document. A code typed here goes on to /check/<code>, the address its QR
 * opens, so both answer in one place. No sign-in.
 */
export default async function CheckPage({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const { code } = await searchParams;
  const typed = typeof code === "string" ? code : undefined;
  if (typed !== undefined) {
    const normal = normalizeCheckCode(typed);
    if (normal) redirect(`/check/${normal}`);
    return <CheckView answer={{ state: "not_a_code" }} typed={typed.slice(0, 64)} />;
  }
  return <CheckView answer={null} />;
}
