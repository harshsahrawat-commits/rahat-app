/**
 * Worked examples of whether what a family typed names one of the school's
 * certificates, shared by two tests so the office's page (certificateNamed()
 * in lib/documents/certificate-requests.ts) and the database
 * (certificate_request_asks_family(), migration 20261225060000) are checked
 * against the same names and cannot drift apart:
 * lib/documents/certificate-requests.test.ts runs them through the page, and
 * supabase/rls.integration.test.ts through Postgres.
 */
export const CERTIFICATE_NAME_CASES: readonly { schools: string; asked: string; same: boolean }[] = [
  { schools: "Bonafide certificate", asked: "Bonafide certificate", same: true },
  { schools: "Bonafide certificate", asked: "  bonafide   CERTIFICATE ", same: true },
  { schools: "Swimming  certificate", asked: "Swimming certificate", same: true },
  { schools: "Bonafide certificate", asked: "Bonafide\tcertificate", same: true },
  // A no-break space, as text pasted from Word or a phone often carries: JavaScript's \s takes it.
  { schools: "Bonafide certificate", asked: "Bonafide\u00a0certificate", same: true },
  { schools: "Bonafide certificate", asked: "\u00a0Bonafide \u00a0certificate\u00a0", same: true },
  { schools: "Bonafide certificate", asked: "Bonafide\u202fcertificate", same: true },
  { schools: "Bonafide certificate", asked: "\ufeffBonafide certificate", same: true },
  { schools: "Bonafide\u00a0certificate", asked: "Bonafide certificate", same: true },
  { schools: "\u2003Bonafide\u3000certificate", asked: "bonafide certificate", same: true },
  { schools: "Bonafide certificate", asked: "Bonafidecertificate", same: false },
  { schools: "Bonafide certificate", asked: "Bonafide certificates", same: false },
  { schools: "Bonafide certificate", asked: "Bonafide certificate for the custody hearing", same: false },
  { schools: "Bonafide certificate", asked: "Bonafide-certificate", same: false },
];
