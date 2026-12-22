/**
 * The limits of a piece of homework, as the database keeps them (migration
 * 20261223110000_homework.sql): the longest it can be, and how many classes
 * one press can set it for; and the one address the browser and the server
 * both name.
 */

export const HOMEWORK_MAX = 2000;
export const HOMEWORK_CLASSES_MAX = 20;

/** How many days back a piece still shows once its day has passed, to staff and families alike (homework_for_child()). */
export const HOMEWORK_PAST_DAYS = 30;

/** How many worksheets and photos one piece holds (homework_keep_files()). Their kinds and size are a family upload's (lib/documents/signing/family-file-rules.ts). */
export const HOMEWORK_FILES_MAX = 5;

/** Where a member of staff opens a photo or PDF a family handed in (app/api/homework/handed-in). */
export const staffHandedInFile = (fileId: string) => `/api/homework/handed-in/${fileId}`;
