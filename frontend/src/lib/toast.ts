import { create } from "zustand";

export type ToastKind = "success" | "error" | "info";
export type ToastItem = { id: number; kind: ToastKind; message: string };

type ToastState = {
  toasts: ToastItem[];
  push: (kind: ToastKind, message: string) => void;
  dismiss: (id: number) => void;
};

let nextId = 1;
const TOAST_LIFETIME_MS = 4000;
const MAX_VISIBLE = 4;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  push: (kind, message) => {
    // The same message shown twice in a row (e.g. a double click) is not stacked
    const last = get().toasts[get().toasts.length - 1];
    if (last && last.message === message && last.kind === kind) return;
    const id = nextId++;
    set({ toasts: [...get().toasts, { id, kind, message }].slice(-MAX_VISIBLE) });
    setTimeout(() => get().dismiss(id), TOAST_LIFETIME_MS);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

/** Show a toast from anywhere in the browser code. */
export const toast = {
  success: (message: string) => useToastStore.getState().push("success", message),
  error: (message: string) => useToastStore.getState().push("error", message),
  info: (message: string) => useToastStore.getState().push("info", message),
};
