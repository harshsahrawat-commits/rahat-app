// Route-level loading fallback for the whole /app product subtree. Shown while
// a Server Component awaits its data (slow connection, cold serverless) so the
// teacher sees a calm indicator instead of a frozen blank page. One of the
// three read states — loading / failed / empty (lib/supabase/read-guard.ts).
// Nested routes without their own loading.tsx inherit this one.
export default function Loading() {
  return (
    <section className="px-6 md:px-10 py-10 md:py-14" aria-busy="true">
      <div className="max-w-[1080px] mx-auto">
        <p className="text-muted text-[15px]">One moment…</p>
        <div className="mt-8 space-y-3" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-12 rounded-md bg-surface border border-border animate-pulse"
            />
          ))}
        </div>
      </div>
    </section>
  );
}
