import type { NextFunction, Request, Response } from "express";
import { getAuth } from "@clerk/express";

export interface AuthenticatedRequest extends Request {
  userId: string;
}

/**
 * Verifies Clerk authentication and attaches the server-derived userId.
 * Never trusts client-supplied user IDs.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = getAuth(req);
  if (!auth?.userId) {
    return res.status(401).json({
      code: "AUTHENTICATION_REQUIRED",
      message: "Authentication is required.",
    });
  }
  (req as AuthenticatedRequest).userId = auth.userId;
  return next();
}
