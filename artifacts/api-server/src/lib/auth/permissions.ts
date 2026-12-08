import type { AppRole } from "./roles";

export const APP_PERMISSIONS = [
  "article:create",
  "article:read-own",
  "article:delete-own",
  "admin:metrics",
  "admin:audit",
] as const;

export type AppPermission = (typeof APP_PERMISSIONS)[number];

const USER_PERMISSIONS: readonly AppPermission[] = [
  "article:create",
  "article:read-own",
  "article:delete-own",
];

const ADMIN_PERMISSIONS: readonly AppPermission[] = [
  ...USER_PERMISSIONS,
  "admin:metrics",
  "admin:audit",
];

export function getPermissionsForRole(role: AppRole): AppPermission[] {
  if (role === "admin") return [...ADMIN_PERMISSIONS];
  return [...USER_PERMISSIONS];
}

export function hasPermission(role: AppRole, permission: AppPermission): boolean {
  return getPermissionsForRole(role).includes(permission);
}
