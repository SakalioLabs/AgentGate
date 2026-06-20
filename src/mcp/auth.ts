import type { Request, Response, NextFunction } from "express";
import { tokenMatches } from "../project/secrets.js";

export function authMiddleware(expectedToken: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const bearer = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice("Bearer ".length)
      : undefined;
    const query = typeof req.query.agentgate_token === "string"
      ? req.query.agentgate_token
      : typeof req.query.token === "string"
        ? req.query.token
        : undefined;
    if (tokenMatches(expectedToken, bearer) || tokenMatches(expectedToken, query)) {
      next();
      return;
    }
    res.status(401).send("Unauthorized");
  };
}
