/**
 * Whether a request to one of Rahat's public routes says its body is JSON: the
 * media type exactly `application/json`, in any case, with or without
 * parameters such as `; charset=utf-8` (#353). A type that merely contains the
 * words, such as `application/x-www-form-urlencoded; x=application/json`, is
 * not, so the check means what it reads.
 */
export function isJsonRequest(headers: Headers): boolean {
  const mediaType = (headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  return mediaType === "application/json";
}
