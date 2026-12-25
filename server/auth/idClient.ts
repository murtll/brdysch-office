import type { Theme } from "../../shared/types";
import { config } from "../lib/config";
import { ApiError } from "../lib/errors";

export interface IdUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  theme: Theme;
  createdAt: number;
}

export async function resolveIdSession(
  cookieHeader: string | undefined,
): Promise<{ user: IdUser; setCookie?: string } | null> {
  if (!cookieHeader) return null;
  const res = await fetch(`${config.idServiceUrl}/internal/session`, {
    method: "GET",
    headers: { cookie: cookieHeader },
  });
  if (res.status === 401) return null;
  if (!res.ok) {
    throw new ApiError("internal_error", `brdysch-id session check failed (${res.status})`);
  }
  return (await res.json()) as { user: IdUser; setCookie?: string };
}

export async function logoutIdSession(cookieHeader: string | undefined): Promise<string | null> {
  const res = await fetch(`${config.idServiceUrl}/internal/logout`, {
    method: "POST",
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { setCookie?: string };
  return body.setCookie ?? null;
}

export async function updateIdTheme(userId: string, theme: Theme): Promise<IdUser> {
  const res = await fetch(`${config.idServiceUrl}/internal/users/${encodeURIComponent(userId)}/theme`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ theme }),
  });
  if (res.status === 404) throw new ApiError("not_found");
  if (!res.ok) throw new ApiError("internal_error", "Could not update theme");
  const body = (await res.json()) as { user: IdUser };
  return body.user;
}
