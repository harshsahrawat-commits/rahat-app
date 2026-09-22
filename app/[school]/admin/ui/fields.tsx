/**
 * The form fields of the admin's School set-up pages, in one place so every
 * page labels, hints and reports errors the same way.
 *
 * Every field has a visible label, with its hint below it in its own element
 * (never inside the label, where it would become part of the field's name).
 * The error and the hint are tied to the input with aria-describedby, error
 * first, and an error also sets aria-invalid, so a screen reader hears why a
 * value was refused when it lands on the field.
 *
 * READABLE ON THE BRAND'S PINK. Error text uses the darker wine
 * (primary-hover, 5.2:1 on the page and 4.7:1 on a card) and field outlines
 * a darker border (muted at 75%, 3:1), because the everyday wine and border
 * colours fall below the WCAG AA line at these sizes. Fields inside a card
 * are filled with the page colour so their edge stays visible.
 *
 * While a form is saving, its fields are read-only rather than disabled: a
 * disabled control drops the keyboard focus to the top of the page.
 *
 * No hooks here: these render the same on the server and the client.
 */

import type { ComponentProps, ReactNode } from "react";

const CONTROL =
  "bg-bg text-text placeholder:text-muted border rounded-md px-3 py-2 text-[16px] min-h-[44px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 read-only:opacity-80 transition-colors";

const BORDER = "border-muted/75";
const BORDER_INVALID = "border-primary";

/** The widths controls are given, so a wide page spends its width on columns
 * and not on a 1,500px box for "2026-27". */
export const WIDTH = {
  name: "w-full sm:max-w-[22rem]",
  short: "w-full sm:max-w-[10rem]",
  date: "w-full sm:w-[11.5rem]",
  number: "w-24",
  wide: "w-full sm:max-w-[36rem]",
} as const;

function describedBy(id: string, hint?: ReactNode, error?: string | null, extra?: string): string | undefined {
  const ids = [error ? `${id}-error` : null, hint ? `${id}-hint` : null, extra ?? null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

type FieldFrameProps = {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  /** Shown after the label, muted: "Optional". */
  optional?: string;
  /** Extra text under the field, such as a date in words. */
  after?: ReactNode;
  children: ReactNode;
  className?: string;
};

/** A label, the control, its hint, anything after it, then its error. */
export function FieldFrame({ id, label, hint, error, optional, after, children, className = "" }: FieldFrameProps) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[15px] font-medium text-text">
        {label}
        {optional ? <span className="ml-2 text-[13px] font-normal text-muted">{optional}</span> : null}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-[13px] leading-[1.5] text-muted">
          {hint}
        </p>
      ) : null}
      {children}
      {after}
      {error ? (
        <p id={`${id}-error`} className="text-[14px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type TextFieldProps = Omit<ComponentProps<"input">, "id"> & {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  optional?: string;
  /** Text shown under the field and read with it (id `${id}-after`). */
  after?: ReactNode;
  /** Shown beside the box, such as "%"; hidden from screen readers, so say it in the label or hint. */
  suffix?: string;
  frameClassName?: string;
  width?: string;
};

/** A text, date or number input with its label, hint and error. */
export function TextField({
  id,
  label,
  hint,
  error,
  optional,
  after,
  suffix,
  frameClassName,
  width = WIDTH.name,
  className = "",
  ...rest
}: TextFieldProps) {
  const input = (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, hint, error, after ? `${id}-after` : undefined)}
      className={`${CONTROL} ${width} ${error ? BORDER_INVALID : BORDER} ${className}`}
      {...rest}
    />
  );
  return (
    <FieldFrame
      id={id}
      label={label}
      hint={hint}
      error={error}
      optional={optional}
      className={frameClassName}
      after={
        after ? (
          <p id={`${id}-after`} className="text-[13px] text-muted">
            {after}
          </p>
        ) : null
      }
    >
      {suffix ? (
        <span className="flex items-center gap-2">
          {input}
          <span aria-hidden="true" className="text-[16px] text-muted">
            {suffix}
          </span>
        </span>
      ) : (
        input
      )}
    </FieldFrame>
  );
}

type TextAreaFieldProps = Omit<ComponentProps<"textarea">, "id"> & {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  frameClassName?: string;
  width?: string;
};

export function TextAreaField({
  id,
  label,
  hint,
  error,
  frameClassName,
  width = WIDTH.wide,
  className = "",
  ...rest
}: TextAreaFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} className={frameClassName}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={`${CONTROL} ${width} py-2.5 leading-[1.5] ${error ? BORDER_INVALID : BORDER} ${className}`}
        {...rest}
      />
    </FieldFrame>
  );
}

type SelectFieldProps = Omit<ComponentProps<"select">, "id"> & {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  frameClassName?: string;
  width?: string;
  children: ReactNode;
};

export function SelectField({
  id,
  label,
  hint,
  error,
  frameClassName,
  width = WIDTH.name,
  className = "",
  children,
  ...rest
}: SelectFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} className={frameClassName}>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={`${CONTROL} ${width} pr-8 ${error ? BORDER_INVALID : BORDER} ${className}`}
        {...rest}
      >
        {children}
      </select>
    </FieldFrame>
  );
}

export type ChoiceOption = { value: string; label: ReactNode; description?: ReactNode };

type ChoiceGroupProps = {
  /** Unique on the page: the radios' name and the base of the ids. */
  name: string;
  legend: ReactNode;
  /** Hide the legend visually (it is still read), as when a row's name is already on screen. */
  legendHidden?: boolean;
  hint?: ReactNode;
  options: readonly ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  /** "row": side by side from the sm breakpoint; "compact": always three across. */
  layout?: "row" | "column" | "compact";
  children?: ReactNode;
};

/**
 * A set of radio buttons shown as boxes. The radio dot stays visible and the
 * chosen box is filled dark, so the choice reads without colour and in the
 * forced-colours mode Windows offers. The real radios stay in the page for
 * keyboards and screen readers.
 */
export function ChoiceGroup({
  name,
  legend,
  legendHidden,
  hint,
  options,
  value,
  onChange,
  readOnly,
  layout = "row",
  children,
}: ChoiceGroupProps) {
  const grid =
    layout === "compact"
      ? "grid-cols-3 gap-1.5"
      : layout === "row"
        ? "gap-2 sm:grid-flow-col sm:auto-cols-fr"
        : "gap-2";
  return (
    <fieldset aria-describedby={hint ? `${name}-hint` : undefined} className="min-w-0">
      <legend className={legendHidden ? "sr-only" : "text-[15px] font-medium text-text"}>{legend}</legend>
      {hint ? (
        <p id={`${name}-hint`} className="mt-1 text-[13px] leading-[1.5] text-muted">
          {hint}
        </p>
      ) : null}
      <div className={`${legendHidden && !hint ? "" : "mt-2"} grid ${grid}`}>
        {options.map((o) => {
          const checked = o.value === value;
          return (
            <label
              key={o.value}
              className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2.5 min-h-[44px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2 ${
                checked ? "border-text bg-text text-bg" : `${BORDER} bg-bg text-text hover:border-muted`
              } ${layout === "compact" ? "text-[14px] leading-tight" : ""}`}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                onChange={() => {
                  if (!readOnly) onChange(o.value);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              />
              <span className="min-w-0">
                <span className="block text-[15px]">{o.label}</span>
                {o.description ? (
                  <span className={`mt-0.5 block text-[13px] leading-[1.45] ${checked ? "text-bg/85" : "text-muted"}`}>
                    {o.description}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
      {children}
    </fieldset>
  );
}

/**
 * A form's outcome, next to its button. The status line is always in the
 * page, empty until a save works, because a screen reader only announces a
 * live region that was already there when its words changed. An error uses
 * role="alert" on its own.
 */
export function FormMessage({ error, done, id }: { error?: string | null; done?: string | null; id?: string }) {
  return (
    <>
      {error ? (
        <p id={id} role="alert" className="text-[14px] text-primary-hover">
          {error}
        </p>
      ) : null}
      <p role="status" className={error || !done ? "sr-only" : "text-[14px] text-muted"}>
        {error ? "" : (done ?? "")}
      </p>
    </>
  );
}
