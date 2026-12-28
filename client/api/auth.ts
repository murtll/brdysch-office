import type { UserPublic } from "@shared/types";
import { api } from "./client";

export interface AuthConfig {
  idUrl: string;
  boardsUrl: string;
  cardsUrl: string;
}

export async function fetchConfig(): Promise<AuthConfig> {
  return api.get<AuthConfig>("/config");
}

export async function fetchMe(timeZone?: string): Promise<AuthConfig & { user: UserPublic }> {
  const qs = timeZone ? `?tz=${encodeURIComponent(timeZone)}` : "";
  return api.get<AuthConfig & { user: UserPublic }>(`/auth/me${qs}`);
}

export async function logout(): Promise<void> {
  await api.post("/auth/logout");
}
