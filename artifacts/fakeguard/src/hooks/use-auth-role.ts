import { useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";

export type AppRole = "user" | "admin";

export type AuthRoleStatus =
  | "clerk_loading"
  | "signed_out"
  | "role_loading"
  | "role_error"
  | "authenticated";

export interface MeResponse {
  userId: string;
  role: AppRole;
  permissions: string[];
}

export function useAuthRole() {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();

  const query = useQuery<MeResponse>({
    queryKey: ["auth-me", userId ?? "guest"],
    enabled: Boolean(isLoaded && isSignedIn && userId),
    staleTime: 30_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      if (!token) {
        throw new Error("missing_token");
      }
      const res = await fetch("/api/me", {
        credentials: "include",
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (!res.ok) {
        throw new Error(`role_http_${res.status}`);
      }
      return res.json();
    },
  });

  let status: AuthRoleStatus = "authenticated";
  if (!isLoaded) status = "clerk_loading";
  else if (!isSignedIn) status = "signed_out";
  else if (query.isLoading) status = "role_loading";
  else if (query.isError || !query.data) status = "role_error";

  const role: AppRole | null =
    status === "authenticated" ? (query.data?.role ?? null) : null;

  return {
    status,
    isLoaded,
    isSignedIn: Boolean(isSignedIn),
    userId: isSignedIn ? (query.data?.userId ?? userId ?? null) : null,
    role,
    permissions: status === "authenticated" ? (query.data?.permissions ?? []) : [],
    isAdmin: role === "admin",
    isLoading: !isLoaded || (Boolean(isSignedIn) && query.isLoading),
    isError: query.isError,
  };
}
