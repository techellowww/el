"use client";

import { useEffect } from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { useToastStore, toast } from "@/lib/toast";
import { installMutationToasts } from "@/lib/mutationToasts";

/**
 * App-wide toast messages. Mounted once in the root layout, so it works on staff pages and on the
 * public client pages. Installs the fetch hook that announces every successful create / update / delete.
 */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  useEffect(() => {
    installMutationToasts((message) => toast.success(message));
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      // Top of the screen: clear of the floating Chat button (bottom-right) on every device size
      className="fixed z-[100] top-3 inset-x-3 sm:inset-x-auto sm:right-4 sm:top-4 flex flex-col gap-2 sm:w-[360px] pointer-events-none"
    >
      {toasts.map((t) => {
        const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? AlertTriangle : Info;
        const tone =
          t.kind === "success"
            ? "border-green-200 bg-white text-slate-800 [&_svg.toast-icon]:text-green-600"
            : t.kind === "error"
            ? "border-red-200 bg-white text-slate-800 [&_svg.toast-icon]:text-red-600"
            : "border-blue-200 bg-white text-slate-800 [&_svg.toast-icon]:text-blue-600";
        return (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            data-testid="toast"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border shadow-lg px-3.5 py-3 text-sm animate-in fade-in slide-in-from-top-2 duration-200 ${tone}`}
          >
            <Icon className="toast-icon w-[18px] h-[18px] shrink-0 mt-0.5" />
            <span className="flex-1 font-medium leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
