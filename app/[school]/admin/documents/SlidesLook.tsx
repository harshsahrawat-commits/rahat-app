"use client";

/**
 * School set-up › Documents › Presentations (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 3; the owner's answer to Q2 of 11
 * November 2026): the one choice the admin makes for the school's own slide
 * theme, the colour of its titles. Everything else in that theme is already
 * set above: the letterhead's name and logo and the documents' font. Two
 * slides beside the colours show the look as it is chosen, drawn by the slide
 * editor's own SlideView, so what the admin sees is what staff get. Below
 * them, the school's slide template, which the admin or the principal sets
 * from one of their own presentations (the slides plan, pull request 7): which
 * one it is, and Stop using it.
 */

import { useId, useMemo, useState } from "react";
import { clearSchoolSlidesTemplate, saveSlidesHeadingColour } from "@/app/actions/setup-documents";
import SlideView from "@/components/documents/slides/SlideView";
import { newSlide } from "@/lib/slides/layouts";
import { SCHOOL_HEADING, themeLook, type SchoolBrand } from "@/lib/slides/look";
import type { Slide } from "@/lib/slides/model";
import { textFromLines } from "@/lib/slides/text";
import { PrimaryButton, SecondaryButton } from "../ui/buttons";
import { FormMessage } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { documentsCopy } from "./copy";

const PREVIEW_W = 288;

/** The preview's two slides, their words filled in. */
function previewSlides(words: ReturnType<typeof documentsCopy>["slides"]): Slide[] {
  let n = 0;
  const id = () => `preview-${(n += 1)}`;
  const fill = (slide: Slide, title: string, rest: string[], points: boolean): Slide => ({
    ...slide,
    boxes: slide.boxes.map((box) => {
      if (box.kind !== "text") return box;
      const centred = slide.layout === "title" ? ("center" as const) : undefined;
      if (box.role === "title") return { ...box, text: textFromLines([title], { align: centred }) };
      return { ...box, text: textFromLines(rest, { points: points ? "bullet" : undefined, align: centred }) };
    }),
  });
  return [
    fill(newSlide("title", id), words.previewTitle, [words.previewSubtitle], false),
    fill(newSlide("title-points", id), words.previewPointsTitle, words.previewPoints, true),
  ];
}

export default function SlidesLook({
  school,
  saved,
  brand,
  font,
  template = null,
}: {
  school: string;
  /** The colour saved, or null for Rahat's navy. */
  saved: string | null;
  brand: SchoolBrand;
  /** The documents' font, as a CSS font list. */
  font: string;
  /** The school's slide template, by its id and title, or null for none. */
  template?: { documentId: string; title: string } | null;
}) {
  const copy = documentsCopy();
  const words = copy.slides;
  const ids = useId();
  const action = useSetupAction();
  const stopping = useSetupAction();
  const [colour, setColour] = useState(saved ?? SCHOOL_HEADING);
  const slides = useMemo(() => previewSlides(words), [words]);
  const look = themeLook("school", colour);
  const known = words.swatches.find((s) => s.colour === colour);

  function save() {
    // Rahat's navy is kept as no colour, so it follows Rahat's own if that ever changes.
    action.run(() => saveSlidesHeadingColour(school, { colour: colour === SCHOOL_HEADING ? null : colour }), { doneMessage: words.saved });
  }

  return (
    <section aria-labelledby={`${ids}-heading`} className="mt-16 border-t border-divider pt-10">
      <h2 id={`${ids}-heading`} className="font-heading font-semibold text-text text-[24px] leading-[1.2]">
        {words.heading}
      </h2>
      <p className="mt-3 max-w-[72ch] text-muted text-[16px] leading-[1.55]">{words.intro}</p>
      <div className="mt-6 flex flex-wrap items-start gap-10">
        <fieldset className="min-w-[18rem]">
          <legend className="text-text text-[16px] font-medium">{words.colour}</legend>
          <div className="mt-3 flex max-w-[22rem] flex-wrap gap-2">
            {words.swatches.map((s) => (
              <button
                key={s.colour}
                type="button"
                aria-pressed={colour === s.colour}
                aria-label={s.name}
                title={s.name}
                onClick={() => setColour(s.colour)}
                className={`size-11 cursor-pointer rounded-md border-2 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  colour === s.colour ? "border-text ring-2 ring-bg ring-inset" : "border-edge"
                }`}
                style={{ background: s.colour }}
              />
            ))}
          </div>
          <label className="mt-4 flex items-center gap-3 text-text text-[15px]">
            <input
              type="color"
              value={colour.toLowerCase()}
              onChange={(e) => setColour(e.target.value.toUpperCase())}
              className="h-11 w-14 cursor-pointer rounded-md border border-edge bg-bg p-1"
            />
            {words.other}
          </label>
          <p className="mt-4 text-text text-[15px]" aria-live="polite">
            {words.chosen(known ? known.name : words.otherName(colour))}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" busy={action.pending} onClick={save}>
              {action.pending ? copy.saving : copy.save}
            </PrimaryButton>
            <FormMessage error={action.error} done={action.done} />
          </div>
        </fieldset>
        <figure className="flex flex-wrap gap-4" aria-label={words.previewLabel}>
          {slides.map((slide) => (
            <span key={slide.id} className="block overflow-hidden rounded-sm border border-border shadow-sm">
              <SlideView slide={slide} look={look} width={PREVIEW_W} font={font} brand={brand} />
            </span>
          ))}
        </figure>
      </div>
      <div className="mt-10 max-w-[72ch]">
        <h3 id={`${ids}-template`} className="text-text text-[18px] font-semibold">
          {words.template}
        </h3>
        <p className="mt-2 text-muted text-[16px] leading-[1.55]">{template && !stopping.done ? words.templateIs(template.title) : words.templateNone}</p>
        {template && !stopping.done ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <SecondaryButton
              type="button"
              busy={stopping.pending}
              // delete-confirm-allow: stops using the deck as the template; the deck stays.
              onClick={() => stopping.run(() => clearSchoolSlidesTemplate(school, template.documentId), { doneMessage: words.templateStopped })}
            >
              {words.templateStop}
            </SecondaryButton>
            <FormMessage error={stopping.error} done={stopping.done} />
          </div>
        ) : stopping.done ? (
          <div className="mt-4">
            <FormMessage error={null} done={stopping.done} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
