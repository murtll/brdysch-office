import { create } from "zustand";

export interface ToastItem {
  id: string;
  message: string;
  tone: "info" | "error";
  action?: { label: string; to: string };
}

export interface UiStore {
  toasts: ToastItem[];
  pushToast(toast: Omit<ToastItem, "id">): void;
  dismissToast(id: string): void;
}

let seq = 0;

export const useUiStore = create<UiStore>((set) => ({
  toasts: [],
  pushToast: (toast) => {
    const id = `t_${++seq}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4000);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
