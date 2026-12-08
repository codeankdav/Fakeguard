import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/require-auth";
import { resolveTrustedRole } from "../lib/auth/roles";
import { getPermissionsForRole } from "../lib/auth/permissions";

const router = Router();

router.get("/", requireAuth, async (req, res) => {
  const userId = (req as AuthenticatedRequest).userId;
  const role = await resolveTrustedRole(userId);
  const permissions = getPermissionsForRole(role);

  res.setHeader("Cache-Control", "private, no-store");
  return res.json({
    userId,
    role,
    permissions,
  });
});

export default router;
