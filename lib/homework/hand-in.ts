/**
 * A family hands a child's finished homework in through Rahat, where the
 * school takes it online too (the owner, 22 December 2026; docs/homework.md).
 * Aarav's mother photographs his page: each photo goes straight from her phone
 * to where files come up, with a one-time link, Rahat's server reads the
 * stored bytes back, takes out the place it was taken, keeps the rest in her
 * own upload folder and has it recorded as hers, as it does for a file a
 * notice asks for (lib/documents/signing/family-files.ts), and "Hand in" gives
 * the whole list to the piece at once (hand_in_homework(), migration
 * 20261224180000).
 *
 * Every read and write that decides who may do what runs as the parent; the
 * secret key only makes the upload link and reads the bytes back.
 *
 * Server only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { familyFileProblem, isFamilyFileType, type FamilyFileType } from "@/lib/documents/signing/family-file-rules";
import { familyUploadLink, recordFamilyFile } from "@/lib/documents/signing/family-files";
import { isUuid } from "@/lib/school/sessions";
import type { Database } from "@/lib/supabase/database.types";
import { HAND_IN_WORDS } from "./hand-in-words";
import { HOMEWORK_FILES_MAX } from "./rules";

type Db = SupabaseClient<Database>;
/** Why not, in words; `moved` when the piece holds other files now than the page showed, so the page reads it again. */
type Refused = { ok: false; error: string; moved?: true };
/** Whose piece it is: the signed-in parent, their child, and the homework. */
type Piece = { studentId: string; homeworkId: string; userId: string };

const words = HAND_IN_WORDS.errors;

/** The child's school, when the piece is on his page and his family can hand it in now; else why not, in words. */
async function openPiece(db: Db, piece: Piece, couldnt: string): Promise<{ ok: true; schoolId: string } | Refused> {
  const [pieces, children] = await Promise.all([
    db.rpc("parent_child_handed_in", { stu: piece.studentId }),
    db.rpc("parent_children_display"),
  ]);
  const error = pieces.error ?? children.error;
  if (error) {
    console.error("[hand-in] reading the child's homework failed:", error);
    return { ok: false, error: couldnt };
  }
  const row = (pieces.data ?? []).find((p) => p.homework_id === piece.homeworkId);
  const child = (children.data ?? []).find((c) => c.student_id === piece.studentId);
  if (!row || !child) return { ok: false, error: words.notHere };
  return row.can_hand_in ? { ok: true, schoolId: child.school_id } : { ok: false, error: words.onPaper };
}

/** A one-time link to send one photo or PDF. */
export async function handInFileLink(
  db: Db,
  piece: Piece,
  file: { type: unknown; size: unknown },
  couldnt: string,
): Promise<{ ok: true; fileId: string; url: string } | Refused> {
  const problem = familyFileProblem(file.type, file.size);
  if (problem) return { ok: false, error: problem === "size" && file.size === 0 ? words.empty : words[problem] };
  const at = await openPiece(db, piece, couldnt);
  if (!at.ok) return at;
  return (await familyUploadLink(at.schoolId, piece.userId, file.type as FamilyFileType)) ?? { ok: false, error: couldnt };
}

/** Checks one file that arrived and records it as the parent's; it goes to the teacher only with handIn(). */
export async function keepHandInFile(
  db: Db,
  piece: Piece,
  file: { fileId: unknown; type: unknown; name: unknown },
  couldnt: string,
): Promise<{ ok: true; fileId: string; name: string } | Refused> {
  if (!isUuid(file.fileId)) return { ok: false, error: couldnt };
  if (!isFamilyFileType(file.type)) return { ok: false, error: words.type };
  const at = await openPiece(db, piece, couldnt);
  if (!at.ok) return at;
  const fileId = file.fileId.toLowerCase();
  const kept = await recordFamilyFile(db, { schoolId: at.schoolId, userId: piece.userId, fileId, type: file.type, name: file.name });
  if (kept.ok) return { ok: true, fileId, name: kept.name };
  return { ok: false, error: kept.why === "couldnt" ? couldnt : kept.why === "notYours" ? words.notHere : words[kept.why] };
}

/**
 * Hands the piece in with these files, the whole list in its order; handing in
 * again puts them in place of the ones before. `shown` is what the page showed
 * as handed in: when a second parent has changed that since, nothing is
 * replaced and the answer says so.
 */
export async function handIn(db: Db, piece: Piece, fileIds: unknown, shown: unknown, couldnt: string): Promise<{ ok: true } | Refused> {
  if (!Array.isArray(fileIds) || fileIds.length === 0) return { ok: false, error: words.none };
  if (fileIds.length > HOMEWORK_FILES_MAX) return { ok: false, error: words.tooMany };
  if (!fileIds.every(isUuid)) return { ok: false, error: words.files };
  const { error } = await db.rpc("hand_in_homework", {
    p_homework: piece.homeworkId,
    p_student: piece.studentId,
    p_files: fileIds.map((id) => id.toLowerCase()),
    p_shown: Array.isArray(shown) ? shown.filter(isUuid).map((id) => id.toLowerCase()) : [],
  });
  if (!error) return { ok: true };
  switch (error.hint) {
    case "homework_not_family":
      return { ok: false, error: words.notHere };
    case "homework_in_class_only":
      return { ok: false, error: words.onPaper };
    case "homework_hand_in_files":
      return { ok: false, error: words.files };
    case "homework_hand_in_moved":
      return { ok: false, error: words.moved, moved: true };
    default:
      console.error("[hand-in] handing the homework in failed:", error);
      return { ok: false, error: couldnt };
  }
}
