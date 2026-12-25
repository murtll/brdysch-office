import type { UserPublic } from "@shared/types";
import { api } from "./client";

export async function fetchConfig(): Promise<{ idUrl: string }> {
  return api.get<{ idUrl: string }>("/config");
}

export async function fetchMe(): Promise<{ user: UserPublic; idUrl: string }> {
  return api.get<{ user: UserPublic; idUrl: string }>("/auth/me");
}

export async function logout(): Promise<void> {
  await api.post("/auth/logout");
}
