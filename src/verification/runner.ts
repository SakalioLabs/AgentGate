import { spawn } from "node:child_process";
import { commandToDisplay } from "../policy/command-policy.js";
import { assertSafeCommand } from "../policy/command-policy.js";
import { truncateOutput } from "./output-limit.js";

export type VerificationResult = {
  command: string[];
  display: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  truncated: boolean;
  ok: boolean;
};

export async function runVerificationCommand(
  root: string,
  argv: readonly string[],
  options: { timeoutMs: number; maxOutputBytes: number },
): Promise<VerificationResult> {
  assertSafeCommand(argv);
  const started = Date.now();
  let stdout = "";
  let stderr = "";
  let timedOut = false;

  return new Promise((resolve) => {
    const child = spawn(argv[0]!, argv.slice(1), { cwd: root, shell: false, windowsHide: true });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, options.timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
      if (Buffer.byteLength(stdout) > options.maxOutputBytes * 2) child.kill("SIGTERM");
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
      if (Buffer.byteLength(stderr) > options.maxOutputBytes * 2) child.kill("SIGTERM");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      const limited = truncateOutput(String(error), options.maxOutputBytes);
      resolve({
        command: [...argv],
        display: commandToDisplay(argv),
        exitCode: -1,
        signal: null,
        stdout: "",
        stderr: limited.text,
        durationMs: Date.now() - started,
        timedOut,
        truncated: limited.truncated,
        ok: false,
      });
    });
    child.on("close", (exitCode, signal) => {
      clearTimeout(timer);
      const out = truncateOutput(stdout, options.maxOutputBytes);
      const err = truncateOutput(stderr, options.maxOutputBytes);
      resolve({
        command: [...argv],
        display: commandToDisplay(argv),
        exitCode,
        signal,
        stdout: out.text,
        stderr: err.text,
        durationMs: Date.now() - started,
        timedOut,
        truncated: out.truncated || err.truncated,
        ok: exitCode === 0 && !timedOut,
      });
    });
  });
}

export async function runVerificationPlan(
  root: string,
  commands: readonly (readonly string[])[],
  options: { timeoutMs: number; maxOutputBytes: number },
): Promise<VerificationResult[]> {
  const results: VerificationResult[] = [];
  for (const command of commands) {
    results.push(await runVerificationCommand(root, command, options));
  }
  return results;
}
