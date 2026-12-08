import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedRequest } from "./require-auth";
import { resolveTrustedRole } from "../lib/auth/roles.ts";

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const userId = (req as AuthenticatedRequest).userId;
  if (!userId) {
    return res.status(401).json({
      code: "AUTHENTICATION_REQUIRED",
      message: "Authentication is required.",
    });
  }

  try {
    const role = await resolveTrustedRole(userId, { failClosedOnError: true });
    if (role !== "admin") {
      return res.status(403).json({
        code: "FORBIDDEN",
        message: "Administrator privileges are required.",
      });
    }
    return next();
  } catch {
    return res.status(403).json({
      code: "FORBIDDEN",
      message: "Administrator privileges could not be verified.",
    });
  }
}
