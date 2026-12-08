// The Mac's runner asks GitHub, before every job, whether the repository is
// private, and refuses the job otherwise (refuse-when-public.sh). These tests
// run the real script with a stand-in curl that answers as GitHub would.
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = path.join(__dirname, "refuse-when-public.sh");
const COMPOSE = readFileSync(path.join(__dirname, "compose.yaml"), "utf8");

// Runs the script with a curl that prints `body` and then `status` on a line
// of its own, as the script's --write-out asks, and returns whether the job
// would go ahead and what the script said.
function runWithGitHubAnswering(status: string, body = ""): { jobRuns: boolean; output: string } {
  const folder = mkdtempSync(path.join(tmpdir(), "refuse-when-public-"));
  const curl = path.join(folder, "curl");
  writeFileSync(curl, `#!/usr/bin/env bash\nprintf '%s\\n%s' '${body}' '${status}'\n`);
  chmodSync(curl, 0o755);
  const env = { ...process.env, PATH: `${folder}:${process.env.PATH ?? ""}` };
  try {
    const output = execFileSync("bash", ["-e", SCRIPT], { env, encoding: "utf8" });
    return { jobRuns: true, output };
  } catch (error) {
    const failed = error as { stdout?: string };
    return { jobRuns: false, output: failed.stdout ?? "" };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("The Mac takes a job only while the repository is private", () => {
  it("takes the job when GitHub says the repository cannot be seen without signing in (private)", () => {
    const result = runWithGitHubAnswering("404", '{"message":"Not Found"}');
    expect(result.jobRuns).toBe(true);
    expect(result.output).toContain("The repository is private, so the Mac takes this job");
  });

  it("takes the job when a machine that signs in is told the repository is private", () => {
    expect(runWithGitHubAnswering("200", '{"full_name":"harshsahrawat-commits/rahat-app","private":true}').jobRuns).toBe(true);
  });

  it("refuses the job when anyone can see the repository (public)", () => {
    const result = runWithGitHubAnswering("200", '{"full_name":"harshsahrawat-commits/rahat-app","private":false}');
    expect(result.jobRuns).toBe(false);
    expect(result.output).toContain("The repository is public, so the Mac refuses this job");
  });

  it("refuses the job when a 404 comes from something other than GitHub, such as a network's own error page", () => {
    expect(runWithGitHubAnswering("404", "<html>Page not found</html>").jobRuns).toBe(false);
  });

  it("refuses the job when GitHub limits the asking, and says to wait for the hour to end", () => {
    const result = runWithGitHubAnswering("403", '{"message":"API rate limit exceeded"}');
    expect(result.jobRuns).toBe(false);
    expect(result.output).toContain("Run it again once the hour is up");
  });

  it("refuses the job when it cannot tell, such as when the network is down", () => {
    expect(runWithGitHubAnswering("000").jobRuns).toBe(false);
    expect(runWithGitHubAnswering("").jobRuns).toBe(false);
    expect(runWithGitHubAnswering("200", "not the details").jobRuns).toBe(false);
    expect(runWithGitHubAnswering("200", '{"private":"false"}').jobRuns).toBe(false);
  });

  it("is set to run before every job on the Mac's runner", () => {
    expect(COMPOSE).toContain("ACTIONS_RUNNER_HOOK_JOB_STARTED: /opt/rahat-ci/refuse-when-public.sh");
    expect(COMPOSE).toContain("./refuse-when-public.sh:/opt/rahat-ci/refuse-when-public.sh:ro");
  });
});
