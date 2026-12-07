"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Rows or cards per page in every list. */
export const LIST_PAGE_SIZE = 10;

export interface Pager {
  page: number;
  setPage: (page: number) => void;
  totalPages: number;
  total: number;
  pageSize: number;
}

/**
 * Page state for a list of `total` items. Back to page 1 whenever `resetKey` changes (a search or filter),
 * and never past the last page when items are removed.
 */
export function usePager(total: number, pageSize = LIST_PAGE_SIZE, resetKey = ""): Pager {
  const [state, setState] = useState({ key: resetKey, page: 1 });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = state.key === resetKey ? Math.min(state.page, totalPages) : 1;
  return { page, setPage: (next) => setState({ key: resetKey, page: next }), totalPages, total, pageSize };
}

/** Paging for a list that is already loaded in the browser. */
export function usePagination<T>(items: T[], pageSize = LIST_PAGE_SIZE, resetKey = "") {
  const pager = usePager(items.length, pageSize, resetKey);
  const { page } = pager;
  const pageItems = useMemo(() => items.slice((page - 1) * pageSize, page * pageSize), [items, page, pageSize]);
  return { ...pager, pageItems };
}

/**
 * Scroll area for one page of a list, so a long list never stretches the whole page.
 * The height is fixed while there are several pages (the page buttons stay in place); a short list shrinks to fit.
 */
export function ListScroll({ pager, className = "", children }: { pager: Pager; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [pager.page]);

  return (
    <div ref={ref} data-list-scroll className={`list-scroll ${pager.totalPages > 1 ? "list-scroll-fixed" : ""} ${className}`}>
      {children}
    </div>
  );
}

/** Page numbers to show, with "…" gaps: 1 … 4 5 6 … 12 */
function pageList(page: number, totalPages: number): (number | "…")[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages: (number | "…")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  if (start > 2) pages.push("…");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push("…");
  pages.push(totalPages);
  return pages;
}

/** "Showing 1–10 of 42 clients", plus page buttons when there is more than one page. */
export function Pagination({ pager, label = "items", className = "" }: { pager: Pager; label?: string; className?: string }) {
  const { page, setPage, totalPages, total, pageSize } = pager;
  if (total === 0) return null;

  const btn =
    "min-w-9 h-9 px-2.5 inline-flex items-center justify-center rounded-lg border text-sm font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";
  const idle = "bg-white border-border text-text-secondary hover:bg-slate-50";

  return (
    <nav aria-label="Pagination" className={`flex flex-col sm:flex-row items-center justify-between gap-3 ${className}`}>
      <p className="helper-text text-text-secondary">
        Showing{" "}
        <span className="font-semibold text-text-primary">
          {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}
        </span>{" "}
        of <span className="font-semibold text-text-primary">{total}</span> {label}
      </p>
      {totalPages > 1 && (
        <div className="flex items-center gap-1.5 flex-wrap justify-center">
          <button type="button" onClick={() => setPage(page - 1)} disabled={page === 1} aria-label="Previous page" className={`${btn} ${idle}`}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          {pageList(page, totalPages).map((p, i) =>
            p === "…" ? (
              <span key={`gap-${i}`} className="px-1 text-text-secondary">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => setPage(p)}
                aria-current={p === page ? "page" : undefined}
                className={`${btn} ${p === page ? "bg-primary border-primary text-white" : idle}`}
              >
                {p}
              </button>
            )
          )}
          <button type="button" onClick={() => setPage(page + 1)} disabled={page === totalPages} aria-label="Next page" className={`${btn} ${idle}`}>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </nav>
  );
}
