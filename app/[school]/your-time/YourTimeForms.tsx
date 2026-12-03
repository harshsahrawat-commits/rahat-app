"use client";

/**
 * The forms of "Your time at the school" (the leaving plan, Part 9): writing
 * to the office, writing again on a question, and downloading one of the
 * leaver's own uploaded files or Rahat files. Each calls its server action
 * (app/actions/your-time.ts), where the database holds every rule; a refusal
 * is shown in the page's words beside the form.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { askOfficeAfterLeaving, leaverFileLink, replyAfterLeaving } from "@/app/actions/your-time";
import { YOUR_TIME_WORDS as words } from "@/lib/leaving/your-time-words";
import { REQUEST_LIMITS } from "@/lib/requests/compose";
import { nameFromHeader } from "@/lib/documents/print/downloads";
import { PrimaryButton, SecondaryButton } from "../admin/ui/buttons";
import { FormMessage, TextAreaField, TextField, WIDTH } from "../admin/ui/fields";

export function AskOfficeForm({ school }: { school: string }) {
  const router = useRouter();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<{ text: string; field?: "title" | "body" } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setDone(null);
    start(async () => {
      const result = await askOfficeAfterLeaving(school, { requestKey: key, title, body });
      if (!result.ok) {
        setError({ text: result.error, field: result.field });
        return;
      }
      setDone(words.sent(result.value.recipientName));
      setTitle("");
      setBody("");
      setKey(crypto.randomUUID());
      router.refresh();
    });
  }

  return (
    <form noValidate onSubmit={send} className="mt-4 flex flex-col gap-4">
      <TextField
        id="your-time-title"
        label={words.titleLabel}
        value={title}
        maxLength={REQUEST_LIMITS.title}
        onChange={(e) => setTitle(e.target.value)}
        readOnly={pending}
        error={error?.field === "title" ? error.text : null}
        width={WIDTH.wide}
      />
      <TextAreaField
        id="your-time-body"
        label={words.bodyLabel}
        value={body}
        rows={5}
        maxLength={REQUEST_LIMITS.body}
        onChange={(e) => setBody(e.target.value)}
        readOnly={pending}
        error={error?.field === "body" ? error.text : null}
      />
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? words.sending : words.send}
        </PrimaryButton>
        <FormMessage error={error && !error.field ? error.text : null} done={done} />
      </div>
    </form>
  );
}

export function ReplyForm({ school, requestId }: { school: string; requestId: string }) {
  const router = useRouter();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState("");
  const [error, setError] = useState<{ text: string; field?: "title" | "body" } | null>(null);
  const [pending, start] = useTransition();

  function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    start(async () => {
      const result = await replyAfterLeaving(school, { requestId, messageKey: key, body });
      if (!result.ok) {
        setError({ text: result.error, field: result.field });
        return;
      }
      setBody("");
      setKey(crypto.randomUUID());
      router.refresh();
    });
  }

  return (
    <form noValidate onSubmit={send} className="mt-6 flex flex-col gap-4">
      <TextAreaField
        id="your-time-reply"
        label={words.replyLabel}
        value={body}
        rows={4}
        maxLength={REQUEST_LIMITS.body}
        onChange={(e) => setBody(e.target.value)}
        readOnly={pending}
        error={error?.field === "body" ? error.text : null}
      />
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? words.sending : words.reply}
        </PrimaryButton>
        <FormMessage error={error && !error.field ? error.text : null} />
      </div>
    </form>
  );
}

/** Downloads one of the leaver's own uploaded files through a short signed link. */
export function FileDownload({ school, fileId, label }: { school: string; fileId: string; label: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function open() {
    if (pending) return;
    setProblem(null);
    start(async () => {
      const link = await leaverFileLink(school, fileId);
      if (!link.ok) {
        setProblem(link.error);
        return;
      }
      window.location.assign(link.value);
    });
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <SecondaryButton type="button" busy={pending} onClick={open}>
        {label}
      </SecondaryButton>
      {problem ? (
        <span role="alert" className="text-[15px] text-error">
          {problem}
        </span>
      ) : null}
    </span>
  );
}

/**
 * A Rahat document, sheet or presentation of the leaver's, downloaded from
 * app/api/documents/[documentId]/download, or their issued relieving letter
 * from app/api/issued/[issueId]/pdf, as My pay's Download as PDF does:
 * fetched and saved under the route's name, so a refusal (too many downloads,
 * a presentation with every slide hidden) is shown beside the button in the
 * route's words, instead of a page of raw text with no way back.
 */
export function RahatFileDownload({ href, label }: { href: string; label: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(href, { credentials: "same-origin" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
        setProblem(typeof body?.error === "string" ? body.error : words.fileFailed);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = nameFromHeader(res.headers.get("Content-Disposition")) ?? "Download";
      document.body.appendChild(link);
      link.click();
      link.remove();
      // The browser has taken the file by now; the address is let go a little later for slow ones.
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setProblem(words.fileFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <SecondaryButton type="button" busy={busy} onClick={() => void download()}>
        {label}
      </SecondaryButton>
      {problem ? (
        <span role="alert" className="text-[15px] text-error">
          {problem}
        </span>
      ) : null}
    </span>
  );
}
