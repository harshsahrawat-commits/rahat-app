// The Mac's runner takes work only while the repository is private
// (docs/operations.md, "Public by day"): visibility.sh asks GitHub,
// run-while-private.sh keeps the runner offline while the answer is public,
// and refuse-when-public.sh ends any job that reaches the Mac anyway. These
// tests run the real scripts with stand-ins for GitHub (a curl that answers as
// GitHub would), for the job's worker and for the runner itself, so running
// them inside a real job never touches that job.
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";

const HERE = __dirname;
const COMPOSE = readFileSync(path.join(HERE, "compose.yaml"), "utf8");
const START = readFileSync(path.join(HERE, "start.sh"), "utf8");

function withFolder<T>(work: (folder: string) => T): T {
  const folder = mkdtempSync(path.join(tmpdir(), "rahat-mac-guard-"));
  try {
    return work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function writeScript(file: string, body: string): void {
  writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(file, 0o755);
}

// A curl that prints `body` and then `status` on a line of its own, as the
// scripts' --write-out asks.
function standInCurl(folder: string, status: string, body: string): NodeJS.ProcessEnv {
  writeScript(path.join(folder, "curl"), `printf '%s\\n%s' '${body}' '${status}'`);
  return { ...process.env, PATH: `${folder}:${process.env.PATH ?? ""}` };
}

function visibilityWhenGitHubAnswers(status: string, body = ""): string {
  return withFolder((folder) =>
    execFileSync("bash", [path.join(HERE, "visibility.sh")], { env: standInCurl(folder, status, body), encoding: "utf8" }).trim(),
  );
}

const PRIVATE = ["404", '{"message":"Not Found"}'] as const;
const PUBLIC = ["200", '{"full_name":"harshsahrawat-commits/rahat-app","private":false}'] as const;

describe("How the Mac tells whether the repository is private", () => {
  it("counts GitHub's own 404 to a stranger as private", () => {
    expect(visibilityWhenGitHubAnswers(...PRIVATE)).toBe("private");
  });

  it("counts details saying private, as a machine that signs in sees them, as private", () => {
    expect(visibilityWhenGitHubAnswers("200", '{"full_name":"harshsahrawat-commits/rahat-app","private":true}')).toBe("private");
  });

  it("counts details anyone can read, saying not private, as public", () => {
    expect(visibilityWhenGitHubAnswers(...PUBLIC)).toBe("public");
  });

  it("cannot tell from a 404 page that is not GitHub's, a rate limit, no network or a garbled answer", () => {
    expect(visibilityWhenGitHubAnswers("404", "<html>Page not found</html>")).toBe("unknown");
    expect(visibilityWhenGitHubAnswers("403", '{"message":"API rate limit exceeded"}')).toBe("unknown");
    expect(visibilityWhenGitHubAnswers("000")).toBe("unknown");
    expect(visibilityWhenGitHubAnswers("")).toBe("unknown");
    expect(visibilityWhenGitHubAnswers("200", '{"private":"false"}')).toBe("unknown");
  });
});

// Runs the job-start guard beside a stand-in worker process, and reports
// whether the job went ahead and whether its worker was ended.
async function startJob(github: readonly [string, string], event: object = { ref: "refs/heads/main" }) {
  const folder = mkdtempSync(path.join(tmpdir(), "rahat-mac-guard-"));
  try {
    const env = standInCurl(folder, github[0], github[1]);
    const eventFile = path.join(folder, "event.json");
    writeFileSync(eventFile, JSON.stringify(event));
    const workerName = `stand-in-job-worker-${process.pid}-${Math.random().toString(36).slice(2)}`;
    const worker = spawn("bash", ["-c", `exec -a ${workerName} sleep 60`], { stdio: "ignore" });
    let jobRuns = true;
    let output = "";
    try {
      output = execFileSync("bash", ["-e", path.join(HERE, "refuse-when-public.sh")], {
        env: { ...env, GITHUB_EVENT_PATH: eventFile, RAHAT_JOB_PROCESS: workerName },
        encoding: "utf8",
      });
    } catch (error) {
      jobRuns = false;
      output = (error as { stdout?: string }).stdout ?? "";
    }
    // The stand-in worker has ended if it exits within a second.
    const workerEnded = await new Promise<boolean>((resolve) => {
      if (worker.exitCode !== null || worker.signalCode !== null) return resolve(true);
      const timer = setTimeout(() => resolve(false), 1_000);
      worker.once("exit", () => {
        clearTimeout(timer);
        resolve(true);
      });
    });
    if (!workerEnded) worker.kill("SIGKILL");
    return { jobRuns, output, workerEnded };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("The Mac ends any job that reaches it while the repository is public", () => {
  it("lets the job run while the repository is private", async () => {
    const result = await startJob(PRIVATE);
    expect(result.jobRuns).toBe(true);
    expect(result.workerEnded).toBe(false);
    expect(result.output).toContain("The repository is private, so the Mac takes this job");
  });

  it("ends the job's worker, not only its first step, while the repository is public", async () => {
    const result = await startJob(PUBLIC);
    expect(result.jobRuns).toBe(false);
    expect(result.workerEnded).toBe(true);
    expect(result.output).toContain("The repository is public, so the Mac refuses this job");
  });

  it("ends the job when it cannot tell whether the repository is private", async () => {
    const result = await startJob(["403", '{"message":"API rate limit exceeded"}']);
    expect(result.jobRuns).toBe(false);
    expect(result.workerEnded).toBe(true);
  });

  it("ends a job from a stranger's copy of the repository even while it is private", async () => {
    const result = await startJob(PRIVATE, { pull_request: { head: { repo: { full_name: "stranger/rahat-app" } } } });
    expect(result.jobRuns).toBe(false);
    expect(result.workerEnded).toBe(true);
    expect(result.output).toContain("stranger/rahat-app");
  });

  it("lets a pull request from Rahat's own repository run while it is private", async () => {
    const result = await startJob(PRIVATE, { pull_request: { head: { repo: { full_name: "harshsahrawat-commits/rahat-app" } } } });
    expect(result.jobRuns).toBe(true);
  });
});

// Runs the runner's keeper with a stand-in visibility that gives `answers` in
// turn (then repeats the last), and a stand-in runner that notes when it
// starts and when it is stopped. Returns what the stand-in runner noted.
async function keepRunnerWhile(answers: string[]): Promise<{ started: boolean; stopped: boolean }> {
  const folder = mkdtempSync(path.join(tmpdir(), "rahat-mac-keeper-"));
  try {
    const answersFile = path.join(folder, "answers");
    writeFileSync(answersFile, answers.join("\n") + "\n");
    writeScript(
      path.join(folder, "visibility"),
      `f='${answersFile}'; first=$(head -n 1 "$f"); [ "$(wc -l < "$f")" -gt 1 ] && sed -i 1d "$f"; echo "$first"`,
    );
    writeScript(
      path.join(folder, "runner"),
      `trap 'touch "${folder}/stopped"; exit 0' TERM; touch "${folder}/started"; while true; do sleep 0.1; done`,
    );
    const keeper = spawn("bash", [path.join(HERE, "run-while-private.sh"), path.join(folder, "runner")], {
      env: { ...process.env, RAHAT_VISIBILITY: path.join(folder, "visibility"), RAHAT_VISIBILITY_EVERY: "0.2" },
      stdio: "ignore",
    });
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    const noted = { started: existsSync(path.join(folder, "started")), stopped: existsSync(path.join(folder, "stopped")) };
    keeper.kill("SIGTERM");
    await new Promise((resolve) => keeper.once("exit", resolve));
    return noted;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("The Mac's runner is online only while the repository is private", () => {
  it("never starts the runner while the repository is public", async () => {
    expect(await keepRunnerWhile(["public"])).toEqual({ started: false, stopped: false });
  }, testLimit(15_000));

  it("starts the runner once the repository is private", async () => {
    expect(await keepRunnerWhile(["public", "private"])).toEqual({ started: true, stopped: false });
  }, testLimit(15_000));

  it("stops the runner when the repository turns public", async () => {
    expect(await keepRunnerWhile(["private", "private", "public"])).toEqual({ started: true, stopped: true });
  }, testLimit(15_000));

  it("leaves a running check alone when it cannot tell for a moment", async () => {
    expect(await keepRunnerWhile(["private", "unknown"])).toEqual({ started: true, stopped: false });
  }, testLimit(15_000));

  it("does not start the runner when it cannot tell", async () => {
    expect(await keepRunnerWhile(["unknown"])).toEqual({ started: false, stopped: false });
  }, testLimit(15_000));
});

describe("Both guards are wired into the Mac's runner", () => {
  it("runs the job-start guard before every job", () => {
    expect(COMPOSE).toContain("ACTIONS_RUNNER_HOOK_JOB_STARTED: /opt/rahat-ci/refuse-when-public.sh");
  });

  it("gives the container the guard's three scripts, read-only", () => {
    for (const script of ["visibility.sh", "refuse-when-public.sh", "run-while-private.sh"]) {
      expect(COMPOSE).toContain(`./${script}:/opt/rahat-ci/${script}:ro`);
    }
  });

  it("starts the runner through the keeper, so it is online only while the repository is private", () => {
    expect(START).toMatch(/exec \/opt\/rahat-ci\/run-while-private\.sh \.\/run\.sh\s*$/);
  });
});
