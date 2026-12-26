"use client";

/**
 * "Your signature" under My details (the signing tail's S2): a photo of the
 * person's handwritten signature, which Rahat places on a document they sign
 * in Rahat when they choose it, with the time printed under it; without one,
 * their typed name stands in. The photo goes straight from the browser to
 * the person's own folder through a one-time link, and Rahat's server checks
 * and keeps it (app/actions/signing.ts). A newer photo replaces it from then
 * on; the older ones stay on record with the signatures they were placed on.
 */

import { useId, useState } from "react";
import { saveSignaturePhoto, signaturePhotoLink } from "@/app/actions/signing";
import { fileAs, uploadTypeOf, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { SIGNATURE_PHOTO_ACCEPT, signaturePhotoProblem } from "@/lib/documents/signing/photo";
import { COULDNT_REACH, SIGNATURE_PHOTO_WORDS as w } from "@/lib/documents/words";
import { createClient } from "@/lib/supabase/client";
import { PROSE } from "@/lib/page-frame";

export default function SignaturePhoto({ school, url }: { school: string; url: string | null }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);

  async function keep(file: File) {
    // The browser's word for the type, or the file's ending where browsers differ.
    const type = uploadTypeOf(file);
    const problem = signaturePhotoProblem(type, file.size);
    if (problem) {
      setError(w.errors[problem]);
      setNews(null);
      return;
    }
    setBusy(true);
    setError(null);
    setNews(null);
    try {
      const link = await signaturePhotoLink(school, { type: type!, size: file.size });
      if (!link.ok) {
        setError(link.error);
        return;
      }
      const sent = await createClient().storage.from(WORKSPACE_BUCKET).uploadToSignedUrl(link.path, link.token, fileAs(file, type!), { contentType: type! });
      if (sent.error) {
        setError(w.errors.failed);
        return;
      }
      const saved = await saveSignaturePhoto(school, { fileId: link.fileId, type: type! });
      if (!saved.ok) {
        setError(saved.error);
        return;
      }
      // The refreshed page shows the new photo.
      setNews(w.saved);
    } catch {
      setError(COULDNT_REACH);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="mt-12">
      <h2 id={`${id}-heading`} className="font-heading font-semibold text-text text-[22px] leading-tight">
        {w.heading}
      </h2>
      <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{w.hint}</p>
      {url ? (
        <div className="mt-4 flex flex-col gap-2">
          <p className="text-[15px] text-text">{w.current}</p>
          {/* The person's own photo, from the school's private file store through a ten-minute link. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={w.alt} className="max-h-28 w-auto max-w-[22rem] rounded-md border border-border bg-white object-contain p-2" />
        </div>
      ) : (
        <p className="mt-4 text-[15px] text-text">{w.none}</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label
          htmlFor={`${id}-file`}
          aria-disabled={busy || undefined}
          className="inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-edge bg-sheet px-4 text-[16px] font-medium text-text hover:bg-text/[0.04] focus-within:outline-2 focus-within:outline-primary focus-within:outline-offset-2 aria-disabled:cursor-default aria-disabled:opacity-70"
        >
          {busy ? w.saving : url ? w.replace : w.choose}
          <input
            id={`${id}-file`}
            type="file"
            accept={SIGNATURE_PHOTO_ACCEPT}
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void keep(file);
            }}
          />
        </label>
      </div>
      {news ? (
        <p role="status" className="mt-3 text-[15px] text-text">
          {news}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
