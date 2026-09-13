/**
 * Read-failure guards for Server Component data fetches.
 *
 * The product pages must distinguish three states for every read, never
 * collapsing them (state.md gotcha #18 / "Loading and failure states"):
 *   - loading  → handled by app/[school]/loading.tsx (Suspense fallback)
 *   - failed   → a genuine query error; should surface a "couldn't load" state
 *   - empty    → the query succeeded with no rows; show the empty state
 *
 * Before this, pages did `const list = result.data ?? []`, which folds a
 * FAILED read into EMPTY — so a transient DB outage rendered as "No students
 * yet." on a class that has a full roster. For a product whose whole promise
 * is "trust the record", that false-empty is a trust bug.
 *
 * `readData` throws on a real error so the nearest error boundary
 * (app/[school]/error.tsx) renders the calm "couldn't load" state instead. A
 * successful-but-empty read returns `[]` (list) or `null` (maybeSingle)
 * unchanged, so genuine empty states and not-found handling are untouched.
 */

function toReadError(error: unknown): Error {
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : "unknown error";
  return new Error(`Supabase read failed: ${message}`);
}

/**
 * Return the query's data, or throw on a genuine error. Pass the awaited
 * PostgREST result. For a list select the return is the array (PostgREST
 * yields `[]`, never `null`, for an empty table when there's no error); for
 * `.maybeSingle()` it is the row or `null` (which callers still handle, e.g.
 * `if (!row) notFound()`).
 */
export function readData<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw toReadError(result.error);
  return result.data;
}

/**
 * Return an exact-count head query's count, or throw on a genuine error.
 * Returns 0 when the query succeeded but counted nothing.
 */
export function readCount(result: {
  count: number | null;
  error: unknown;
}): number {
  if (result.error) throw toReadError(result.error);
  return result.count ?? 0;
}
