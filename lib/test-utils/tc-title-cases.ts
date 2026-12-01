/**
 * Worked examples of whether a certificate's name makes it a transfer
 * certificate, shared by two tests so the app's rule
 * (looksLikeTransferCertificate() in lib/admissions/leaving.ts) and the
 * database's (transfer_is_tc_title(), migration 20261202120000) are checked
 * against the same names and cannot drift apart:
 * lib/admissions/leaving.test.ts runs them through the app, and
 * supabase/rls.integration.test.ts through Postgres.
 */
export const TC_TITLE_CASES: readonly { name: string; tc: boolean }[] = [
  { name: "Transfer certificate", tc: true },
  { name: "TRANSFER CERTIFICATE (Annexure-I)", tc: true },
  { name: "School Leaving Certificate", tc: true },
  { name: "T.C.", tc: true },
  { name: "TC 2026-27", tc: true },
  { name: "Bonafide certificate", tc: false },
  { name: "Character certificate", tc: false },
  { name: "Etc. certificate", tc: false },
  { name: "Sports day form", tc: false },
  // A letter outside A to Z beside the word: JavaScript's \b sees a word edge there.
  { name: "éTC", tc: true },
  { name: "Ötransfer", tc: true },
  { name: "TCS", tc: false },
  // A no-break space, as text pasted from Word often carries: JavaScript's \s takes it.
  { name: "T\u00a0C", tc: true },
  { name: "T\u202fC", tc: true },
  { name: "T\tC", tc: true },
  { name: "Transfers list", tc: false },
];
