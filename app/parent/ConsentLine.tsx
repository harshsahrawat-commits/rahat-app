import { pieces, type ConsentFill } from "@/lib/parent/consent";

/** One line of the consent page with the names filled in: plain words, bold ones and links (lib/parent/consent.ts). */
export default function ConsentLine({ line, names }: { line: string; names: ConsentFill }) {
  return (
    <>
      {pieces(line, names).map((p, i) =>
        p.kind === "link" ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 decoration-muted hover:decoration-text">
            {p.text}
          </a>
        ) : p.kind === "bold" ? (
          <strong key={i} className="font-semibold text-text">
            {p.text}
          </strong>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}
