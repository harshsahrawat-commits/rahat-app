/**
 * Out-of-line attestations for the customer-facing "AI" guard
 * (`lib/brand-ai-lint.ts`).
 *
 * Each entry is a *normalized* source line (whitespace-collapsed, trimmed — see
 * `normalizeAllowlistLine`) carrying an "AI" mention that a human has weighed
 * against what Rahat actually ships and stands behind. The rule is that every
 * customer-facing "AI" must be deliberate, not that it must be absent: copy may
 * say "AI" wherever the infrastructure genuinely backs the claim.
 *
 * Prefer the inline `brand-ai-allow` marker — it keeps the attestation next to
 * the copy it vouches for. Use this file only when the line can't carry a
 * comment (e.g. inside a multi-line template) or when the same string recurs.
 * Either way, every entry needs a trailing comment naming the infrastructure
 * that makes the claim true. An entry added to silence CI, rather than because
 * the claim holds, defeats the whole guard.
 */

export const ALLOWLIST: ReadonlySet<string> = new Set<string>([
  // (intentionally empty — every attested "AI" in the tree today uses the
  //  inline marker; add normalized lines here only when one can't be used)
]);
