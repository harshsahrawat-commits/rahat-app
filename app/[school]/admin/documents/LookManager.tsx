"use client";

/**
 * School set-up › Documents: the school's look, on the left, and an A4 page
 * beside it that shows the result as the admin types (the documents' core,
 * pull request 7; mock-up of 2 November 2026).
 *
 *   - The letterhead: one of three layouts (lib/documents/look.ts), the name
 *     as it prints, up to three lines under it, and the logos. A logo is sent
 *     as soon as it is chosen, made ready on the server and shown at once;
 *     it is kept only when the admin presses Save. "Read paper"
 *     (LetterheadRead.tsx, pull request 8) fills all of it, and the font,
 *     from a page of the school's own paper, kept the same way.
 *   - The font, on four cards, each card set in its own font.
 *   - The number prefix, with the first report card's number as it will be.
 *     Once the school has issued anything the prefix is read-only, as the
 *     database holds it.
 *
 * One Save keeps everything (app/actions/setup-documents.ts). The preview
 * draws the letterhead with the same markup and style as the editor's page
 * and the PDF (letterheadHtml(), LETTERHEAD_CSS), on the editor's own page
 * (components/documents/editor/editor.css), so what the admin sees is what
 * the school's documents carry.
 */

import "@/components/documents/editor/editor.css";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { saveDocumentLook, uploadDocumentLogo } from "@/app/actions/setup-documents";
import { DOCUMENT_FONTS, fontStack, type DocumentFont } from "@/lib/documents/fonts";
import {
  cleanLine,
  LETTERHEAD_CSS,
  LETTERHEAD_LIMITS,
  LETTERHEAD_PRESETS,
  letterheadHtml,
  letterheadView,
  normalisePrefix,
  sampleNumber,
  type LetterheadPreset,
  type LetterheadView,
} from "@/lib/documents/look";
import type { SetupField } from "@/lib/school/setup-result";
import { PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { documentsCopy, type DocumentsCopy } from "./copy";
import LetterheadRead, { type LetterheadFound } from "./LetterheadRead";

type Logo = { fileId: string; src: string } | null;
type Which = "logo" | "boardLogo";

export type SavedLook = {
  preset: LetterheadPreset;
  name: string;
  lines: string[];
  logo: Logo;
  boardLogo: Logo;
  font: DocumentFont;
  prefix: string;
};

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const CARD = "flex min-w-0 flex-col gap-5 rounded-md border border-border bg-surface p-5 sm:p-6";
const NOTE = "text-[15px] leading-[1.5] text-muted";
/** An A4 page's width on screen: 210 mm at 96 dots to the inch. */
const A4_WIDTH_PX = (210 / 25.4) * 96;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

export default function LookManager({
  school,
  saved,
  schoolName,
  sessionName,
  prefixFixed,
}: {
  school: string;
  saved: SavedLook;
  /** The school's name in Settings, printed when the letterhead's own name is left empty. */
  schoolName: string;
  /** The current session's name, which the issue numbers carry; null before one is chosen. */
  sessionName: string | null;
  /** Whether the school has issued anything, which fixes the prefix. */
  prefixFixed: boolean;
}) {
  const copy = documentsCopy();
  const words = copy.letterhead;
  const [preset, setPreset] = useState<LetterheadPreset>(saved.preset);
  const [name, setName] = useState(saved.name);
  const [lines, setLines] = useState<string[]>(Array.from({ length: LETTERHEAD_LIMITS.lines }, (_, i) => saved.lines[i] ?? ""));
  const [logo, setLogo] = useState<Logo>(saved.logo);
  const [boardLogo, setBoardLogo] = useState<Logo>(saved.boardLogo);
  const [font, setFont] = useState<DocumentFont>(saved.font);
  const [prefix, setPrefix] = useState(saved.prefix);
  const [invalid, setInvalid] = useState<SetupField | null>(null);
  // The logos as last saved, so "Uploaded. Press Save to keep it." goes once they are kept.
  const [kept, setKept] = useState({ logo: saved.logo?.fileId ?? null, boardLogo: saved.boardLogo?.fileId ?? null });
  // A logo still on its way: Save waits for it, or it would keep the logo before.
  const [uploading, setUploading] = useState({ logo: false, boardLogo: false });
  const waitingForLogo = uploading.logo || uploading.boardLogo;
  const action = useSetupAction();
  const formError = useId();

  const view = letterheadView(
    { preset, name: cleanLine(name) || null, lines: lines.map(cleanLine).filter(Boolean), boardLogoFileId: boardLogo?.fileId ?? null },
    { schoolName, logo: logo?.src ?? null, boardLogo: boardLogo?.src ?? null },
  );
  // A refusal about one field is shown under that field; any other beside Save.
  const inline = invalid === "name" || invalid === "lines" || invalid === "prefix" || invalid === "logo" || (invalid === "boardLogo" && preset === "two_logos");
  const shownPrefix = normalisePrefix(prefix);
  const firstNumber = shownPrefix && sessionName ? sampleNumber(shownPrefix, "RC", sessionName) : null;

  /** What Rahat read from the school's paper, put in the form; a logo it found no box for leaves the one on screen. */
  function fillFromPaper(found: LetterheadFound) {
    setPreset(found.preset);
    // An empty name prints the name in Settings, so the same name is left empty and follows a later change there.
    setName(cleanLine(found.name) === cleanLine(schoolName) ? "" : found.name);
    setLines(Array.from({ length: LETTERHEAD_LIMITS.lines }, (_, i) => found.lines[i] ?? ""));
    if (found.logo) setLogo(found.logo);
    if (found.boardLogo) setBoardLogo(found.boardLogo);
    setFont(found.font);
    setInvalid(null);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending || waitingForLogo) return;
    action.run(
      async () => {
        const result = await saveDocumentLook(school, {
          preset,
          name,
          lines,
          logoFileId: logo?.fileId ?? null,
          boardLogoFileId: boardLogo?.fileId ?? null,
          font,
          prefix,
        });
        setInvalid(result.ok ? null : (result.field ?? null));
        if (result.ok) setKept({ logo: logo?.fileId ?? null, boardLogo: boardLogo?.fileId ?? null });
        return result;
      },
      { doneMessage: copy.saved },
    );
  }

  return (
    // The form and the preview split by the room School set-up's page has (its layout is the container), not
    // by the window's width, so with Rahat's panel open the preview moves below the form (#674).
    <form onSubmit={submit} noValidate className="mt-10 grid gap-8 @min-[44rem]:grid-cols-[minmax(0,1fr)_minmax(320px,400px)] @min-[64rem]:grid-cols-[minmax(0,1fr)_minmax(420px,560px)]">
      <div className="flex min-w-0 flex-col gap-4">
        <section aria-labelledby="letterhead" className={CARD}>
          <div>
            <h2 id="letterhead" className={H2}>
              {words.heading}
            </h2>
            <p className={`mt-2 ${NOTE}`}>{words.note}</p>
          </div>
          <LetterheadRead school={school} onRead={fillFromPaper} />
          <ChoiceGroup
            name="preset"
            legend={words.layout}
            layout="column"
            value={preset}
            readOnly={action.pending}
            onChange={(v) => setPreset(v as LetterheadPreset)}
            options={LETTERHEAD_PRESETS.map((p) => ({ value: p, label: words.presets[p].label, description: words.presets[p].description }))}
          />
          <TextField
            id="letterhead-name"
            label={words.name}
            hint={words.nameHint(schoolName)}
            value={name}
            maxLength={LETTERHEAD_LIMITS.name}
            width={WIDTH.wide}
            readOnly={action.pending}
            error={invalid === "name" ? action.error : null}
            onChange={(e) => setName(e.target.value)}
          />
          <fieldset className="flex min-w-0 flex-col gap-3" aria-describedby="letterhead-lines-hint">
            <legend className="text-[15px] font-medium text-text">{words.lines}</legend>
            <p id="letterhead-lines-hint" className={NOTE}>
              {words.linesHint}
            </p>
            {lines.map((line, i) => (
              <TextField
                key={i}
                id={`letterhead-line-${i + 1}`}
                label={words.lineLabel(i + 1)}
                hint={words.lineHint(i + 1)}
                value={line}
                maxLength={LETTERHEAD_LIMITS.line}
                width={WIDTH.wide}
                readOnly={action.pending}
                error={invalid === "lines" && i === 0 ? action.error : null}
                onChange={(e) => setLines((all) => all.map((l, j) => (j === i ? e.target.value : l)))}
              />
            ))}
          </fieldset>
          <div className="grid gap-5 @min-[64rem]:grid-cols-2">
            <LogoField
              school={school}
              which="logo"
              label={words.logo}
              hint={words.logoHint}
              logo={logo}
              kept={kept.logo}
              onChange={setLogo}
              onBusy={(busy) => setUploading((u) => ({ ...u, logo: busy }))}
              copy={copy}
              saveError={invalid === "logo" ? action.error : null}
            />
            {preset === "two_logos" ? (
              <LogoField
                school={school}
                which="boardLogo"
                label={words.boardLogo}
                hint={words.boardLogoNote}
                logo={boardLogo}
                kept={kept.boardLogo}
                onChange={setBoardLogo}
                onBusy={(busy) => setUploading((u) => ({ ...u, boardLogo: busy }))}
                copy={copy}
                saveError={invalid === "boardLogo" ? action.error : null}
              />
            ) : null}
          </div>
        </section>

        <section aria-labelledby="font" className={CARD}>
          <div>
            <h2 id="font" className={H2}>
              {copy.font.heading}
            </h2>
            <p className={`mt-2 ${NOTE}`}>{copy.font.note}</p>
          </div>
          <ChoiceGroup
            name="font"
            legend={copy.font.heading}
            legendHidden
            layout="column"
            value={font}
            readOnly={action.pending}
            onChange={(v) => setFont(v as DocumentFont)}
            options={(Object.keys(DOCUMENT_FONTS) as DocumentFont[]).map((f) => ({
              value: f,
              label: (
                <span className="text-[19px]" style={{ fontFamily: fontStack(f) }}>
                  {copy.font.sample}
                </span>
              ),
              description: `${DOCUMENT_FONTS[f].name} · ${copy.font.looksLike(DOCUMENT_FONTS[f].looksLike)}`,
            }))}
          />
        </section>

        <section aria-labelledby="prefix" className={CARD}>
          <h2 id="prefix" className={H2}>
            {copy.prefix.heading}
          </h2>
          <TextField
            id="prefix-field"
            label={copy.prefix.label}
            hint={copy.prefix.hint}
            value={prefix}
            maxLength={10}
            autoCapitalize="characters"
            spellCheck={false}
            width={WIDTH.short}
            readOnly={action.pending || prefixFixed}
            error={invalid === "prefix" ? action.error : null}
            after={
              prefixFixed ? copy.prefix.fixed : firstNumber ? copy.prefix.example(firstNumber) : shownPrefix ? copy.prefix.noSession : copy.prefix.notSet
            }
            onChange={(e) => setPrefix(normalisePrefix(e.target.value))}
          />
          <p className={NOTE}>{copy.prefix.kinds}</p>
        </section>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <PrimaryButton type="submit" busy={action.pending || waitingForLogo} aria-describedby={action.error && !inline ? formError : undefined}>
            {action.pending ? copy.saving : copy.save}
          </PrimaryButton>
          <FormMessage id={formError} error={inline ? null : action.error} done={action.done} />
        </div>
      </div>

      <Preview view={view} font={font} copy={copy} number={shownPrefix && sessionName ? sampleNumber(shownPrefix, "CR", sessionName) : null} />
    </form>
  );
}

// ─── one logo ───────────────────────────────────────────────────────────────

function LogoField({
  school,
  which,
  label,
  hint,
  logo,
  kept,
  onChange,
  onBusy,
  copy,
  saveError,
}: {
  school: string;
  which: Which;
  label: string;
  hint: string;
  logo: Logo;
  /** The logo's file as last saved; the upload's note shows only until the logo on screen is kept. */
  kept: string | null;
  onChange: (logo: Logo) => void;
  /** Told when an upload starts and ends, so Save waits for it. */
  onBusy: (busy: boolean) => void;
  copy: DocumentsCopy;
  saveError: string | null;
}) {
  const words = copy.letterhead;
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const id = `logo-${which}`;

  function choose(file: File | undefined) {
    if (!file) return;
    setNote(null);
    if (!LOGO_TYPES.includes(file.type)) return setError(copy.errors.logoType);
    if (file.size > LOGO_MAX_BYTES) return setError(copy.errors.logoSize);
    setError(null);
    onBusy(true);
    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("logo", file);
        const result = await uploadDocumentLogo(school, form);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        onChange({ fileId: result.fileId, src: result.src });
        setNote(words.uploaded);
      } finally {
        // Told with the new logo, in the same redraw, so Save never sends the old one.
        onBusy(false);
      }
    });
  }

  const shown = error ?? saveError;
  const waiting = note !== null && !shown && logo !== null && logo.fileId !== kept;
  return (
    <div className="flex min-w-0 flex-col gap-2" role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`}>
      <p id={`${id}-label`} className="text-[15px] font-medium text-text">
        {label}
      </p>
      <p id={`${id}-hint`} className={NOTE}>
        {hint}
      </p>
      <div className="flex min-h-[96px] items-center justify-center rounded-md border border-dashed border-edge bg-bg p-3">
        {logo ? (
          // A picture the server made from the admin's upload, held inside the page.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo.src} alt={label} className="max-h-[88px] max-w-full object-contain" />
        ) : (
          <span className={NOTE}>{words.noLogo}</span>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={LOGO_TYPES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <SecondaryButton type="button" busy={pending} onClick={() => input.current?.click()}>
          {pending ? words.uploading : logo ? words.change : words.choose}
        </SecondaryButton>
        {logo && !pending ? (
          // delete-confirm-allow: takes the logo off the form; nothing changes until Save, and the file stays.
          <TextButton
            type="button"
            onClick={() => {
              onChange(null);
              setNote(null);
            }}
          >
            {words.remove}
          </TextButton>
        ) : null}
      </div>
      {shown ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {shown}
        </p>
      ) : null}
      <p role="status" className={waiting ? NOTE : "sr-only"}>
        {waiting ? note : ""}
      </p>
    </div>
  );
}

// ─── the page beside the form ───────────────────────────────────────────────

function Preview({ view, font, copy, number }: { view: LetterheadView; font: DocumentFont; copy: DocumentsCopy; number: string | null }) {
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.5);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setZoom(Math.min(1, Math.max(0.3, el.clientWidth / A4_WIDTH_PX)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const words = copy.preview;

  return (
    <section aria-labelledby="preview" className="min-w-0 @min-[44rem]:sticky @min-[44rem]:top-12 @min-[44rem]:self-start">
      <h2 id="preview" className={H2}>
        {words.heading}
      </h2>
      <style>{LETTERHEAD_CSS}</style>
      <div ref={frame} className="mt-4 w-full overflow-hidden" role="img" aria-label={words.label}>
        <div className="rahat-page" style={{ fontFamily: fontStack(font), zoom }} aria-hidden="true">
          <div className="rahat-page-content">
            {/* letterheadHtml() escapes every word, and its logos are pictures held inside the page. */}
            <div dangerouslySetInnerHTML={{ __html: letterheadHtml(view) }} />
            <p style={{ textAlign: "right" }}>{words.date}</p>
            <h1 style={{ textAlign: "center" }}>{words.title}</h1>
            <p>{words.text}</p>
            {number ? <p style={{ marginTop: "2em", fontSize: "9pt" }}>{words.number(number)}</p> : null}
          </div>
        </div>
      </div>
    </section>
  );
}
