"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { guardBusy } from "./busy";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  fullWidth?: boolean;
  size?: "default" | "large";
  /** Primary is the one filled button of a step; secondary is outlined. */
  variant?: "primary" | "secondary";
  /**
   * Saving: the button ignores presses and says so, but keeps the keyboard
   * focus (issue #121). A disabled button that has the focus sends it to the
   * top of the page, so a busy button is marked aria-disabled instead.
   */
  busy?: boolean;
};

const VARIANT = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  // The darker edge (muted at 75%, 3:1 on the page colour) that fields use too
  // (issue #120): the everyday border colour is too faint to see as an edge.
  secondary: "bg-bg text-text border border-muted/75 hover:border-muted",
} as const;

export default function Button({
  children,
  fullWidth = false,
  size = "default",
  variant = "primary",
  busy = false,
  className = "",
  onClick,
  ...rest
}: ButtonProps) {
  const sizing =
    size === "large"
      ? "px-6 py-4 text-[17px]"
      : "px-5 py-3 text-[15px]";

  const width = fullWidth ? "w-full" : "";

  return (
    <button
      aria-disabled={busy || undefined}
      onClick={guardBusy(busy, onClick)}
      className={`inline-flex items-center justify-center font-medium rounded-md transition-[background-color,border-color,opacity] duration-150 disabled:opacity-70 disabled:cursor-not-allowed aria-disabled:opacity-70 aria-disabled:cursor-not-allowed cursor-pointer min-h-[44px] ${VARIANT[variant]} ${sizing} ${width} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
