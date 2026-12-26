import type { UserPublic } from "@shared/types";
import { create } from "zustand";
import { fetchConfig, fetchMe, logout as logoutRequest } from "@/api/auth";
import { browserTimeZone } from "@/lib/format";
import { useThemeStore } from "./themeStore";

export interface AuthStore {
  user: UserPublic | null;
  idUrl: string;
  status: "unknown" | "authenticated" | "anonymous";
  me(): Promise<void>;
  logout(): Promise<void>;
  setUser(user: UserPublic): void;
}

export const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  idUrl: "",
  status: "unknown",
  setUser: (user) => {
    useThemeStore.getState().setTheme(user.theme);
    set({ user });
  },
  me: async () => {
    try {
      const res = await fetchMe(browserTimeZone());
      useThemeStore.getState().setTheme(res.user.theme);
      set({ user: res.user, idUrl: res.idUrl, status: "authenticated" });
    } catch {
      const cfg = await fetchConfig().catch(() => ({ idUrl: "" }));
      set({ user: null, idUrl: cfg.idUrl, status: "anonymous" });
    }
  },
  logout: async () => {
    try {
      await logoutRequest();
    } finally {
      set({ user: null, status: "anonymous" });
    }
  },
}));
