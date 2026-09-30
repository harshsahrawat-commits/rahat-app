/**
 * "TGT · Teacher · Sign-in ready": short facts in one line, a dot for the eye
 * and a comma for a screen reader. No hooks: it renders on the server too.
 */
export default function Parts({ parts }: { parts: readonly string[] }) {
  return (
    <>
      {parts.map((part, j) => (
        <span key={j}>
          {j > 0 ? (
            <>
              <span aria-hidden="true" className="text-muted">
                {" · "}
              </span>
              <span className="sr-only">, </span>
            </>
          ) : null}
          {part}
        </span>
      ))}
    </>
  );
}
