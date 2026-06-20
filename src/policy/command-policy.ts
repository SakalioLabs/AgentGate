import { AgentGateError } from "../domain/errors.js";

const DANGEROUS_PATTERNS: RegExp[] = [
  /^git\s+push\b/i,
  /^git\s+(merge|rebase|reset)\b/i,
  /^git\s+clean\s+-/i,
  /\b--force\b/i,
  /^(npm|pnpm|yarn|bun)\s+publish\b/i,
  /^docker\s+push\b/i,
  /^(vercel|netlify|firebase)\s+deploy\b/i,
  /^kubectl\s+apply\b/i,
  /^terraform\s+apply\b/i,
  /\brm\s+-rf\b/i,
];

const ALLOWED_ROOT_COMMANDS = new Set([
  "npm",
  "pnpm",
  "yarn",
  "bun",
  "pytest",
  "go",
  "cargo",
  "dotnet",
  "mvn",
  "gradle",
  "node",
  "tsc",
]);

export function commandToDisplay(argv: readonly string[]): string {
  return argv.map((part) => (/\s/.test(part) ? JSON.stringify(part) : part)).join(" ");
}

export function assertSafeCommand(argv: readonly string[]): void {
  if (argv.length === 0 || !argv[0]) {
    throw new AgentGateError("empty_command", "Verification command must be a non-empty argv array.");
  }
  const display = commandToDisplay(argv);
  assertNoDangerousCommandText(display);
  const command = argv[0].toLowerCase();
  if (command === "git") return;
  if (!ALLOWED_ROOT_COMMANDS.has(command)) {
    throw new AgentGateError("command_not_allowed", `Command is not allowed by default policy: ${command}`);
  }
}

export function assertSafeCommandText(commandText: string): void {
  const command = commandText.trim();
  if (!command) throw new AgentGateError("empty_command", "Tool command must be non-empty.");
  assertNoDangerousCommandText(command);
}

function assertNoDangerousCommandText(display: string): void {
  for (const pattern of DANGEROUS_PATTERNS) {
    if (pattern.test(display)) {
      throw new AgentGateError("dangerous_command", `Blocked dangerous command: ${display}`);
    }
  }
}
