import { redactSecrets } from "../project/secrets.js";

export function textResult(text: string, structuredContent: Record<string, unknown> = {}) {
  return {
    content: [{ type: "text" as const, text: redactSecrets(text) }],
    structuredContent,
  };
}

export function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: "text" as const, text: redactSecrets(message) }],
    structuredContent: { error: redactSecrets(message) },
  };
}
