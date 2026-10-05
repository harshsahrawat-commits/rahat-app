"use client";

/** Opens the browser's print window for the poster page; the page's print style leaves only the poster. */

import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";

export default function PrintButton({ children }: { children: string }) {
  return (
    <PrimaryButton type="button" onClick={() => window.print()}>
      {children}
    </PrimaryButton>
  );
}
