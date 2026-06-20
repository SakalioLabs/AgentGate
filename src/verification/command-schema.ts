import { z } from "zod";
import { assertSafeCommand } from "../policy/command-policy.js";

export const VerificationCommandSchema = z
  .array(z.string().min(1))
  .min(1)
  .transform((value) => value as [string, ...string[]])
  .superRefine((value, ctx) => {
    try {
      assertSafeCommand(value);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

export const VerificationCommandsSchema = z.array(VerificationCommandSchema);
