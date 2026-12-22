/** Rahat's server's own steps for printing a fee issue (lib/fees/receipts.ts): the service-role client, the school's look, the printer and the file store. */

import { fileServerPdf, printIssue } from "@/lib/documents/issuing";
import { readDocumentLook } from "@/lib/documents/look-read";
import { createAdminClient } from "@/lib/supabase/admin";
import type { FeePrintDeps } from "./receipts";

export function feePrintDeps(): FeePrintDeps {
  const admin = createAdminClient();
  return { admin, look: (schoolId) => readDocumentLook(admin, schoolId), print: printIssue, file: fileServerPdf };
}
