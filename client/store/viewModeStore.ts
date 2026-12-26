import { create } from "zustand";

export type WorkspaceMode = "student" | "teacher";

const STORAGE_KEY = "brdysch-office.workspaceMode";

function loadStoredMode(): WorkspaceMode {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    return val === "teacher" || val === "student" ? val : "student";
  } catch {
    return "student";
  }
}

export interface ViewModeStore {
  mode: WorkspaceMode;
  setMode(mode: WorkspaceMode): void;
  toggleMode(): WorkspaceMode;
}

export const useViewModeStore = create<ViewModeStore>((set, get) => ({
  mode: typeof window === "undefined" ? "student" : loadStoredMode(),
  setMode: (mode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore
    }
    set({ mode });
  },
  toggleMode: () => {
    const next: WorkspaceMode = get().mode === "student" ? "teacher" : "student";
    get().setMode(next);
    return next;
  },
}));
