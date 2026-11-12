"use client";

/**
 * "Your signature" under a parent's My details (the signing tail's S6): a
 * photo of their handwritten signature, kept for each school their children
 * are at, which Rahat places on a form they sign on a notice when they choose
 * it, with the time printed under it; without one, their typed name stands
 * in. It works as staff's does (app/[school]/me/SignaturePhoto.tsx), through
 * the parent endpoints instead of server actions, like every parent page: a
 * one-time upload address from the server, the photo sent there with a plain
 * PUT (so the page holds no Supabase client), and the server checks and keeps
 * it (lib/documents/signing/family-photo.ts). A newer photo replaces it from
 * then on; the older ones stay on record with the signatures they were placed
 * on.
 */

import { useEffect, useId, useState } from "react";
import { uploadTypeOf } from "@/lib/documents/rules";
import { SIGNATURE_PHOTO_ACCEPT, signaturePhotoProblem } from "@/lib/documents/signing/photo";
import { FAMILY_SIGNATURE_PHOTO_WORDS as fw, SIGNATURE_PHOTO_WORDS as w } from "@/lib/documents/words";
import { PROSE } from "@/lib/page-frame";
import { PARENT_COPY } from "../copy";
import {
  askPhotoLink,
  fetchSignaturePhotos,
  keepSignaturePhoto,
  sendFileBytes,
  UNREACHABLE,
  type SignaturePhotoAt,
} from "../parent-api";
import type { Loaded } from "../parent-view";

export default function SignaturePhotos() {
  const [read, setRead] = useState<Loaded<SignaturePhotoAt[]> | null>(null);

  async function load() {
    setRead(await fetchSignaturePhotos());
  }

  useEffect(() => {
    let live = true;
    void fetchSignaturePhotos().then((result) => {
      if (live) setRead(result);
    });
    return () => {
      live = false;
    };
  }, []);

  if (read === null) {
    return (
      <p role="status" aria-live="polite" className="mt-12 text-muted text-[18px]">
        {PARENT_COPY.loading}
      </p>
    );
  }
  if (!read.ok) {
    return (
      <section className="mt-12">
        <h2 className="font-heading font-semibold text-text text-[22px] leading-tight">{w.heading}</h2>
        {/* The endpoint's own words, unrewritten. */}
        <p className="mt-2 text-muted text-[15px] leading-[1.5]">{read.error}</p>
      </section>
    );
  }
  if (read.value.length === 0) {
    return (
      <section className="mt-12">
        <h2 className="font-heading font-semibold text-text text-[22px] leading-tight">{w.heading}</h2>
        <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{fw.noSchool}</p>
      </section>
    );
  }
  return (
    <>
      {read.value.map((s) => (
        <PhotoAt key={s.schoolId} at={s} named={read.value.length > 1} onSaved={load} />
      ))}
    </>
  );
}

function PhotoAt({ at, named, onSaved }: { at: SignaturePhotoAt; named: boolean; onSaved: () => Promise<void> }) {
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
      const link = await askPhotoLink({ schoolId: at.schoolId, type: type!, size: file.size });
      if (!link.ok) return setError(link.error);
      const sent = await sendFileBytes(link.value.url, file, type!);
      if (!sent.ok) return setError(sent.error);
      const saved = await keepSignaturePhoto({ schoolId: at.schoolId, fileId: link.value.fileId, type: type! });
      if (!saved.ok) return setError(saved.error);
      // Read again, so the new photo shows.
      await onSaved();
      setNews(w.saved);
    } catch {
      setError(UNREACHABLE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="mt-12">
      <h2 id={`${id}-heading`} className="font-heading font-semibold text-text text-[22px] leading-tight">
        {named ? fw.atSchool(at.schoolName) : w.heading}
      </h2>
      <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{fw.hint}</p>
      {at.url ? (
        <div className="mt-4 flex flex-col gap-2">
          <p className="text-[15px] text-text">{w.current}</p>
          {/* The parent's own photo, from the school's private file store through a ten-minute link. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={at.url} alt={w.alt} className="max-h-28 w-auto max-w-[22rem] rounded-md border border-border bg-white object-contain p-2" />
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
          {busy ? w.saving : at.url ? w.replace : w.choose}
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
