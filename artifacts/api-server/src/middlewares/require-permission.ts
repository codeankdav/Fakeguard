import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedRequest } from "./require-auth";
import { resolveTrustedRole } from "../lib/auth/roles.ts";
import { hasPermission, type AppPermission } from "../lib/auth/permissions.ts";

export function requirePermission(permission: AppPermission) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const userId = (req as AuthenticatedRequest).userId;
    if (!userId) {
      return res.status(401).json({
        code: "AUTHENTICATION_REQUIRED",
        message: "Authentication is required.",
      });
    }

    try {
      const role = await resolveTrustedRole(userId, { failClosedOnError: true });
      if (!hasPermission(role, permission)) {
        return res.status(403).json({
          code: "FORBIDDEN",
          message: "Insufficient permissions.",
        });
      }
      return next();
    } catch {
      return res.status(403).json({
        code: "FORBIDDEN",
        message: "Permissions could not be verified.",
      });
    }
  };
}
