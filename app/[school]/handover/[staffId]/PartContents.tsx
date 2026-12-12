/**
 * What one part of a leaver's handover holds (L16c of docs/leaving-plan.md,
 * Part 10): each item's heading and lines, a line that opens somewhere as a
 * link. The words come from lib/leaving/handover-contents.ts, which the PDF
 * shares, so the page and the PDF say the same.
 */

import Link from "next/link";
import type { HoldItem } from "@/lib/leaving/handover-contents";

export default function PartContents({ items }: { items: readonly HoldItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-5 space-y-4 border-t border-border pt-4">
      {items.map((item) => (
        <section key={item.key} aria-label={item.heading}>
          <h3 className="text-[15px] font-semibold text-text">{item.heading}</h3>
          {item.lines.length === 0 ? (
            <p className="mt-1 text-[15px] text-muted">{item.empty}</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {item.lines.map((line, i) => (
                <li key={`${item.key}-${i}`} className="text-[15px] leading-[1.5] text-text">
                  {line.href ? (
                    // A book list's page opens its file in a new tab; every other line opens a page of Rahat's.
                    <Link
                      href={line.href}
                      {...(line.href.startsWith("/") ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                      className="text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                    >
                      {line.text}
                    </Link>
                  ) : (
                    line.text
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
