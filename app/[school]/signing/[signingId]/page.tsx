/**
 * One document being signed (the signing tail's S2; docs/documents.md,
 * section 4, "Signing"): the PDF as it stands, with each signature
 * given so far appended, and beside it who signs in what order and where
 * each stands. The signer whose turn it is signs here with their typed name
 * and a six-digit code Rahat emails them, with their photo of their
 * handwritten signature placed when they keep one; the issuer completes it
 * by a tap where their own signature doesn't, or withdraws it.
 *
 * The database decides who may see it (signing_page(): its sender, its
 * signers, and whoever may read the issue); anyone else finds "not found",
 * whether or not it exists. Waiting for you links here.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readSigning } from "@/lib/documents/signing/signing";
import { readData } from "@/lib/supabase/read-guard";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER } from "@/lib/page-frame";
import SigningScreen from "./SigningScreen";

export const metadata: Metadata = { title: "Signing — Rahat" };

// Signing runs as a request to this page and prints the stamp (and, when it
// completes, the certificate) with headless Chromium, once more if the first
// try fails, so it keeps Vercel's default of five minutes, as the Calendar page states it.
export const maxDuration = 300;

export default async function SigningPage({ params }: { params: Promise<{ school: string; signingId: string }> }) {
  const { school, signingId } = await params;
  if (!isUuid(signingId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) notFound();

  const [view, image] = await Promise.all([
    readSigning(actor.supabase, signingId.toLowerCase()),
    actor.supabase.rpc("my_signature_image", { p_school_id: actor.schoolId }),
  ]);
  if (!view || view.schoolId !== actor.schoolId) notFound();
  const hasImage = (readData(image) ?? []).length > 0;

  return (
    <section className={`${PAGE_GUTTER} py-8 md:py-10`}>
      <SigningScreen key={view.id} school={school} me={user.id} email={user.email ?? null} view={view} hasImage={hasImage} />
    </section>
  );
}
