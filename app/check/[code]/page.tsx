import type { Metadata } from "next";
import { checkIssuedDocument } from "@/lib/documents/check";
import { formatCheckCode, normalizeCheckCode } from "@/lib/documents/issue";
import CheckView from "../CheckView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Check a school document — Rahat",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * app.userahat.com/check/<code> (the documents' core, pull request 10, part
 * a): what the QR along the bottom of an issued document opens. It answers
 * with the school, the kind, the number, the date and whether the document
 * is still valid, and nothing about the child (lib/documents/check.ts). No
 * sign-in: a bank or another school checks it as it is.
 */
export default async function CheckCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let typed: string;
  try {
    typed = decodeURIComponent(code);
  } catch {
    typed = "";
  }
  const answer = await checkIssuedDocument(typed);
  const normal = normalizeCheckCode(typed);
  return <CheckView answer={answer} typed={normal ? formatCheckCode(normal) : undefined} />;
}
