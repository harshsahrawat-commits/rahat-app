/**
 * The answer when a file a person pressed on can't be opened. A worksheet's
 * name is a plain link that opens in a tab of its own, so a browser opening it
 * gets the words as a small page to read, never raw code. The phone apps and
 * Rahat's own requests ask for no page, and get the same words as JSON.
 *
 * Never cached: the same address may open the file a moment later.
 */

const escaped = (words: string) => words.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The page: Rahat's own paper and ink (app/globals.css), and the words. */
const page = (words: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rahat</title>
<style>body{margin:0;padding:48px 24px;background:#FBF1F1;color:#2A1518;font:18px/1.55 system-ui,sans-serif}p{margin:0 auto;max-width:36rem}</style>
</head>
<body><p>${escaped(words)}</p></body>
</html>
`;

export function refuseFile(req: Request, words: string, status: number, headers: Record<string, string> = {}): Response {
  const inBrowser = (req.headers.get("accept") ?? "").includes("text/html");
  return new Response(inBrowser ? page(words) : JSON.stringify({ ok: false, error: words }), {
    status,
    headers: { "Content-Type": inBrowser ? "text/html; charset=utf-8" : "application/json", "Cache-Control": "private, no-store", ...headers },
  });
}
