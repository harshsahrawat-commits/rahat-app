"use client";

/**
 * Title and Author of Give a book, with Photo above them (docs/library.md,
 * part 11; the owner, 22 December 2026): the camera opens over the page, Take
 * sends one picture to be read, and what Rahat read fills the two boxes, where
 * the person at the library checks it and may change it before Give. Where
 * there is no camera, or the browser is not allowed to use it, a photo is
 * chosen instead, and both boxes can always be typed in.
 *
 * The camera is on only while the box is open. The photo is made smaller here
 * before it is sent, and neither the browser nor the server keeps it.
 */

import { Camera } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { TextField } from "@/app/[school]/admin/ui/fields";
import { prepareSlidePicture, SLIDE_PICTURE_TYPES } from "@/components/documents/slides/picture";
import Button from "@/components/ui/Button";
import { authorAfterPhoto, PHOTO_WORDS as P } from "@/lib/library/photo-words";
import type { BookPhotoRead, BookWords } from "@/lib/library/photo-reader";
import { LIBRARY_WORDS as W } from "@/lib/library/words";

export function BookPhoto({ school, title: firstTitle, author: firstAuthor }: { school: string; title: string; author: string }) {
  const [title, setTitle] = useState(firstTitle);
  const [author, setAuthor] = useState(firstAuthor);
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState("");
  /** What the last photo put in Author, so the next one can tell it from what was typed. */
  const authorRead = useRef("");

  function fill(book: BookWords) {
    const kept = authorAfterPhoto(author, authorRead.current, book.author, title, book.title);
    authorRead.current = book.author;
    setTitle(book.title);
    setAuthor(kept);
    setSaid(kept ? P.read : P.noAuthor);
    setOpen(false);
    requestAnimationFrame(() => document.getElementById("title")?.focus());
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setSaid("");
            setOpen(true);
          }}
          className="gap-2"
        >
          <Camera aria-hidden="true" className="size-5" />
          {P.photo}
        </Button>
        <p className="text-[15px] text-muted">{P.hint}</p>
        <p role="status" className={said ? "w-full text-[16px] text-text" : "sr-only"}>
          {said}
        </p>
      </div>
      <TextField id="title" name="title" label={W.bookTitle} hint={W.bookTitleHint} value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" maxLength={200} />
      <TextField id="author" name="author" label={W.author} value={author} onChange={(e) => setAuthor(e.target.value)} autoComplete="off" maxLength={200} />
      {open ? <PhotoDialog school={school} onRead={fill} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PhotoDialog({ school, onRead, onClose }: { school: string; onRead: (book: BookWords) => void; onClose: () => void }) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  /** False once the box is closed, so an answer that comes later fills nothing in. */
  const here = useRef(true);
  /** Set from the press itself, before the photo is ready to send, so a second press sends nothing. */
  const busy = useRef(false);
  /** Closing the box stops the reading, so nothing the person does next waits for it. */
  const stop = useRef<AbortController | null>(null);
  const [camera, setCamera] = useState<"opening" | "on" | "none">("opening");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    here.current = true;
    const stopping = new AbortController();
    stop.current = stopping;
    let stream: MediaStream | null = null;
    let closed = false;
    const off = () => stream?.getTracks().forEach((track) => track.stop());
    (async () => {
      try {
        // The back camera of a tablet or phone where there is one; a laptop's only camera otherwise.
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (closed || !video.current) return off();
        video.current.srcObject = stream;
        await video.current.play();
        if (!closed) setCamera("on");
      } catch {
        off();
        if (!closed) setCamera("none");
      }
    })();
    return () => {
      closed = true;
      here.current = false;
      stopping.abort();
      off();
    };
  }, []);

  /** Taking or choosing a photo: one at a time. */
  async function send(photo: () => Promise<Blob | null>) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setReading(true);
    const taken = await photo().catch(() => null);
    if (!here.current) return;
    await read(taken);
  }

  async function read(photo: Blob | null) {
    let problem: string = P.errors.couldnt;
    try {
      const small = photo ? await prepareSlidePicture(photo) : null;
      if (!here.current) return;
      if (small?.ok) {
        const form = new FormData();
        form.set("photo", new File([small.blob], "book", { type: small.type }));
        const answer = await fetch(`/api/library/photo?school=${encodeURIComponent(school)}`, { method: "POST", body: form, signal: stop.current?.signal });
        const got = (await answer.json()) as BookPhotoRead;
        if (!here.current) return;
        if (got.ok) return onRead({ title: got.title, author: got.author });
        problem = got.error;
      } else if (small) problem = P.errors.notAPhoto;
    } catch {
      // The connection dropped: said as any other failure.
    }
    if (!here.current) return;
    busy.current = false;
    setReading(false);
    setError(problem);
    void video.current?.play().catch(() => {});
  }

  async function picture(): Promise<Blob | null> {
    const from = video.current;
    if (!from?.videoWidth) return null;
    // The picture stands still while it is read.
    from.pause();
    const canvas = document.createElement("canvas");
    canvas.width = from.videoWidth;
    canvas.height = from.videoHeight;
    canvas.getContext("2d")?.drawImage(from, 0, 0);
    return new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92));
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onClose={onClose}
      className="m-auto w-[min(760px,calc(100vw-2rem))] rounded-md bg-bg p-6 text-text shadow-[0_12px_32px_rgba(42,21,24,0.14)] backdrop:bg-text/40"
    >
      <h2 id={heading} className="text-[22px] font-medium leading-[1.3]">
        {P.heading}
      </h2>
      <p className="mt-1 text-[16px] text-muted">{camera === "none" ? P.noCamera : P.hold}</p>
      <video ref={video} muted playsInline aria-hidden="true" className={camera === "none" ? "hidden" : "mt-4 aspect-video w-full rounded-md bg-text/10 object-contain"} />
      <p role="status" className="mt-3 min-h-[1.5rem] text-[16px]">
        {reading ? P.reading : camera === "opening" ? P.opening : ""}
      </p>
      {error ? (
        <p role="alert" className="text-[16px] text-error">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {camera === "none" ? null : (
          <Button type="button" busy={reading || camera !== "on"} onClick={() => void send(picture)}>
            {P.take}
          </Button>
        )}
        <Button type="button" variant="secondary" busy={reading} onClick={() => file.current?.click()}>
          {P.choose}
        </Button>
        <input
          ref={file}
          type="file"
          hidden
          aria-label={P.choose}
          accept={SLIDE_PICTURE_TYPES.join(",")}
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            // Emptied, so the same photo can be chosen again.
            e.target.value = "";
            if (chosen) void send(async () => chosen);
          }}
        />
        <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>
          {P.close}
        </Button>
        <span className="text-[15px] text-muted">{P.notKept}</span>
      </div>
    </dialog>
  );
}
