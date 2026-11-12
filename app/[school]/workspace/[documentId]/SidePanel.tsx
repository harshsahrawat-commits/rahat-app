"use client";

/**
 * The one panel beside a document's page (the owner's answer 2a, 2 November
 * 2026), switching between Comments and Versions.
 *
 * Comments: each open comment with the words it is about (tinted on the
 * page), its replies, Reply and Resolve; a comment is written on the words
 * selected in the page, or on the whole document. Resolved ones fold away
 * under a count. The author resolves their own comment; anyone who may edit
 * the document resolves any (the database decides, resolve_comment).
 *
 * Versions: every saved version, newest first, by whom and when, the named
 * ones by their name; "Look at it" shows one beside nothing else, and the
 * page offers to bring it back. Naming the version on screen saves it with
 * that name.
 */

import { useEffect, useId, useState } from "react";
import { commentOnWorkspaceDocument, resolveWorkspaceComment, workspaceVersions } from "@/app/actions/documents";
import Button from "@/components/ui/Button";
import type { DocumentComment, VersionEntry } from "@/lib/documents/reads";
import { COMMENT_MAX, VERSION_NAME_MAX } from "@/lib/documents/rules";
import { WORKSPACE_WORDS as w, whenInWords } from "@/lib/documents/words";
import { savedByWords } from "@/lib/documents/workspace-view";

type Panel = "comments" | "versions";

const TEXT_FIELD =
  "w-full rounded-md border border-edge bg-bg px-3 py-2 text-[15px] leading-[1.5] text-text placeholder:text-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const QUIET_BUTTON =
  "inline-flex min-h-[44px] items-center rounded-md px-3 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer disabled:opacity-70";

export type SidePanelProps = {
  school: string;
  documentId: string;
  me: string;
  comments: DocumentComment[];
  /** Whether the person may write comments (not on a deleted document). */
  canComment: boolean;
  /** Whether the person may resolve anyone's comment (they may edit). */
  canResolveAny: boolean;
  /** The words selected in the page, for a new comment. */
  selection: () => { block?: string; quote: string } | null;
  /** Versions belong to Rahat documents, not to uploaded files. */
  versions: VersionEntry[] | null;
  onScreen: number;
  lookingAt: number | null;
  editing: boolean;
  onLook: (version: VersionEntry) => void;
  /** Saves the version on screen with this name; answers whether it saved. */
  nameVersion: (name: string) => Promise<boolean>;
  /** A Rahat sheet, whose comment is about the cells selected, or a presentation, whose comment is about the slide in view; a document's is about words. */
  kind?: "document" | "sheet" | "slides";
};

export default function SidePanel(props: SidePanelProps) {
  const ids = useId();
  const [panel, setPanel] = useState<Panel>("comments");
  const open = props.comments.filter((c) => c.parentId === null && !c.resolved).length;
  const tabs: Panel[] = props.versions ? ["comments", "versions"] : ["comments"];

  return (
    <aside aria-label={w.panelLabel} className="flex min-w-0 flex-col gap-4 rounded-md border border-border bg-surface p-4">
      <div role="tablist" aria-label={w.panelLabel} className="flex gap-1 rounded-md bg-bg p-1">
        {tabs.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            id={`${ids}-${p}-tab`}
            aria-selected={panel === p}
            aria-controls={`${ids}-${p}`}
            onClick={() => setPanel(p)}
            className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md text-[15px] font-medium focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
              panel === p ? "bg-text text-bg" : "text-text hover:bg-text/[0.06]"
            }`}
          >
            {p === "comments" ? w.comments : w.versions}
            {p === "comments" && open > 0 ? <span className={panel === p ? "text-bg/80" : "text-muted"}>{open}</span> : null}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${ids}-${panel}`} aria-labelledby={`${ids}-${panel}-tab`} className="flex min-w-0 flex-col gap-4">
        {panel === "comments" || !props.versions ? <Comments {...props} /> : <Versions {...props} versions={props.versions} />}
      </div>
    </aside>
  );
}

// ─── Comments ───────────────────────────────────────────────────────────────

function Comments({ school, documentId, me, comments, canComment, canResolveAny, selection, kind = "document" }: SidePanelProps) {
  const ids = useId();
  const [text, setText] = useState("");
  const [anchor, setAnchor] = useState<{ block?: string; quote: string } | null>(null);
  // The selection the person chose not to comment on ("the whole document instead"), so focusing the field again does not pick it back up.
  const [setAside, setSetAside] = useState<{ block?: string; quote: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const roots = comments.filter((c) => c.parentId === null);
  const repliesTo = (id: string) => comments.filter((c) => c.parentId === id);
  const open = roots.filter((c) => !c.resolved);
  const resolved = roots.filter((c) => c.resolved);

  async function send(key: string, body: string, input: { anchor?: { block?: string; quote: string }; parentId?: string }) {
    setBusy(key);
    setError(null);
    const made = await commentOnWorkspaceDocument(school, { documentId, body, anchor: input.anchor ?? {}, parentId: input.parentId ?? null });
    setBusy(null);
    if (!made.ok) setError(made.error);
    return made.ok;
  }

  async function resolve(id: string) {
    setBusy(id);
    setError(null);
    const done = await resolveWorkspaceComment(school, { commentId: id });
    setBusy(null);
    if (!done.ok) setError(done.error);
  }

  return (
    <>
      {error ? (
        <p role="alert" className="rounded-md bg-error px-3 py-2 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}
      {open.length === 0 ? <p className="text-[15px] text-muted">{resolved.length > 0 ? w.noOpenComments : w.noComments}</p> : null}
      {open.map((c) => (
        <Thread
          key={c.id}
          root={c}
          replies={repliesTo(c.id)}
          canReply={canComment}
          canResolve={canComment && (canResolveAny || c.authorId === me)}
          busy={busy}
          onReply={(body) => send(`reply-${c.id}`, body, { parentId: c.id })}
          onResolve={() => resolve(c.id)}
        />
      ))}
      {resolved.length > 0 ? (
        <details className="rounded-md border border-border bg-bg px-3 py-2">
          <summary className="min-h-[44px] cursor-pointer content-center text-[15px] font-medium text-text">{w.resolved(resolved.length)}</summary>
          <div className="mt-2 flex flex-col gap-3 pb-1">
            {resolved.map((c) => (
              <Thread key={c.id} root={c} replies={repliesTo(c.id)} canReply={false} canResolve={false} busy={busy} />
            ))}
          </div>
        </details>
      ) : null}

      {canComment ? (
        <form
          className="flex flex-col gap-2 border-t border-border pt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await send("new", text, { anchor: anchor ?? undefined })) {
              setText("");
              setAnchor(null);
              setSetAside(null);
            }
          }}
        >
          <label htmlFor={`${ids}-new`} className="text-[15px] font-medium text-text">
            {w.addComment}
          </label>
          {anchor ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-primary-tint px-3 py-1.5">
              <span className="min-w-0 text-[15px] text-text">{w.onWords(shorten(anchor.quote))}</span>
              <button
                type="button"
                className={QUIET_BUTTON}
                onClick={() => {
                  setSetAside(anchor);
                  setAnchor(null);
                }}
              >
                {kind === "sheet" ? w.wholeSheet : kind === "slides" ? w.wholePresentation : w.wholeDocument}
              </button>
            </div>
          ) : null}
          <textarea
            id={`${ids}-new`}
            rows={3}
            maxLength={COMMENT_MAX}
            value={text}
            placeholder={kind === "sheet" ? w.commentHintSheet : kind === "slides" ? w.commentHintSlides : w.commentHint}
            // The words selected in the page stay selected when the field takes the focus. Words no
            // longer selected are not kept, and words set aside for the whole document stay set aside.
            onFocus={() => {
              const picked = selection();
              setAnchor(picked && !sameWords(picked, setAside) ? picked : null);
            }}
            onChange={(e) => setText(e.target.value)}
            className={TEXT_FIELD}
          />
          <div>
            <Button type="submit" busy={busy === "new"} disabled={text.trim() === ""}>
              {w.comment}
            </Button>
          </div>
        </form>
      ) : null}
    </>
  );
}

const sameWords = (a: { block?: string; quote: string }, b: { block?: string; quote: string } | null) =>
  b !== null && a.quote === b.quote && a.block === b.block;

const shorten = (quote: string) => (quote.length > 80 ? `${quote.slice(0, 79).trimEnd()}…` : quote);

function Thread({
  root,
  replies,
  canReply,
  canResolve,
  busy,
  onReply,
  onResolve,
}: {
  root: DocumentComment;
  replies: DocumentComment[];
  canReply: boolean;
  canResolve: boolean;
  busy: string | null;
  onReply?: (body: string) => Promise<boolean>;
  onResolve?: () => void;
}) {
  const ids = useId();
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  return (
    <article className="flex flex-col gap-2 rounded-md border border-border bg-bg p-3" data-comment={root.id}>
      <Said comment={root} />
      {root.anchor.quote ? <p className="text-[15px] italic text-muted">{w.onWords(shorten(root.anchor.quote))}</p> : null}
      <p className="whitespace-pre-wrap text-[15px] leading-[1.5] text-text">{root.body}</p>
      {replies.length > 0 ? (
        <div className="ml-3 flex flex-col gap-2 border-l-2 border-border pl-3">
          {replies.map((r) => (
            <div key={r.id} className="flex flex-col gap-1">
              <Said comment={r} />
              <p className="whitespace-pre-wrap text-[15px] leading-[1.5] text-text">{r.body}</p>
            </div>
          ))}
        </div>
      ) : null}
      {replying && onReply ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onReply(text)) {
              setText("");
              setReplying(false);
            }
          }}
        >
          <label htmlFor={`${ids}-reply`} className="sr-only">
            {w.replyLabel}
          </label>
          <textarea
            id={`${ids}-reply`}
            rows={2}
            maxLength={COMMENT_MAX}
            value={text}
            autoFocus
            onChange={(e) => setText(e.target.value)}
            className={TEXT_FIELD}
          />
          <div className="flex gap-2">
            <Button type="submit" busy={busy === `reply-${root.id}`} disabled={text.trim() === ""}>
              {w.sendReply}
            </Button>
            <button type="button" className={QUIET_BUTTON} onClick={() => setReplying(false)}>
              {w.cancel}
            </button>
          </div>
        </form>
      ) : canReply || canResolve ? (
        <div className="flex flex-wrap gap-1">
          {canReply ? (
            <button type="button" className={QUIET_BUTTON} onClick={() => setReplying(true)}>
              {w.reply}
            </button>
          ) : null}
          {canResolve ? (
            <button type="button" className={QUIET_BUTTON} disabled={busy === root.id} onClick={onResolve}>
              {w.resolve}
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function Said({ comment }: { comment: DocumentComment }) {
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[15px]">
      <span className="font-medium text-text">{comment.authorName}</span>
      <span className="text-muted">{whenInWords(comment.createdAt)}</span>
    </p>
  );
}

// ─── Versions ───────────────────────────────────────────────────────────────

function Versions({
  school,
  documentId,
  versions,
  onScreen,
  lookingAt,
  editing,
  onLook,
  nameVersion,
  kind = "document",
}: SidePanelProps & { versions: VersionEntry[] }) {
  const ids = useId();
  const [list, setList] = useState(versions);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Saving as you type adds versions while the page is open: read them again
  // each time the panel opens and after the newest changes.
  useEffect(() => {
    let current = true;
    void workspaceVersions(school, { documentId }).then((read) => {
      if (!current) return;
      if (read.ok) setList(read.value);
      else setError(read.error);
    });
    return () => {
      current = false;
    };
  }, [school, documentId, onScreen]);

  return (
    <>
      <p className="text-[15px] leading-[1.5] text-muted">{kind === "sheet" ? w.versionsIntroSheet : kind === "slides" ? w.versionsIntroSlides : w.versionsIntro}</p>
      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const saved = await nameVersion(name.trim());
            setBusy(false);
            if (saved) setName("");
          }}
        >
          <label htmlFor={`${ids}-name`} className="text-[15px] font-medium text-text">
            {w.nameVersionLabel}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={`${ids}-name`}
              value={name}
              maxLength={VERSION_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              className={`min-h-[44px] min-w-0 flex-1 ${TEXT_FIELD}`}
            />
            <Button type="submit" busy={busy} disabled={name.trim() === ""}>
              {w.nameVersion}
            </Button>
          </div>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-md bg-error px-3 py-2 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}
      <ol className="flex max-h-[60vh] flex-col divide-y divide-border overflow-y-auto rounded-md border border-border bg-bg">
        {list.map((v) => {
          const when = savedByWords(v.savedAt, v.savedByName);
          return (
            <li key={v.versionNo} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className={`text-[15px] leading-[1.4] text-text ${v.name ? "font-medium" : ""}`}>{v.name ?? when}</p>
                {v.name ? <p className="text-[15px] leading-[1.4] text-muted">{when}</p> : null}
              </div>
              {v.versionNo === onScreen ? (
                <span className="rounded-md border border-edge px-2 py-0.5 text-[15px] font-medium text-muted">{w.onScreen}</span>
              ) : v.versionNo === lookingAt ? (
                <span className="rounded-md bg-primary-tint px-2 py-0.5 text-[15px] font-medium text-text">{w.lookingNow}</span>
              ) : (
                <button type="button" className={QUIET_BUTTON} onClick={() => onLook(v)} aria-label={`${w.lookAtIt}: ${v.name ?? when}`}>
                  {w.lookAtIt}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
