/**
 * Loading placeholders. Pages show these while their data loads, in the shape of what will appear, instead of a
 * spinner, a "Loading..." line, an empty state or the previous data.
 */
import React from "react";

/** One grey pulsing block; size and shape come from className (e.g. "h-4 w-32 rounded"). */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`bg-slate-200/80 animate-pulse rounded ${className}`} />;
}

/** Screen-reader text for a loading region (the placeholders themselves are hidden from assistive tech). */
function LoadingLabel({ label }: { label: string }) {
  return <span className="sr-only" role="status">{label}</span>;
}

/** Table body rows; widths repeat across the columns so rows do not look identical. */
export function SkeletonTableRows({ rows = 6, columns, label = "Loading" }: { rows?: number; columns: number; label?: string }) {
  const widths = ["w-28", "w-20", "w-24", "w-16", "w-32", "w-12"];
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} data-testid="skeleton-row">
          {Array.from({ length: columns }, (_, c) => (
            <td key={c} className="py-3.5 px-4">
              {r === 0 && c === 0 && <LoadingLabel label={label} />}
              <Skeleton className={`h-3.5 ${widths[(r + c) % widths.length]} ${c === columns - 1 ? "ml-auto" : ""}`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** A grid of cards, each with a title, a couple of lines and a footer, like the Clients and Projects cards. */
export function SkeletonCards({ count = 4, className = "grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6", label = "Loading" }: { count?: number; className?: string; label?: string }) {
  return (
    <div className={className} data-testid="skeleton-cards">
      <LoadingLabel label={label} />
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="p-4 sm:p-5 rounded-card bg-white border border-border shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-5/6" />
          </div>
          <div className="pt-3 border-t border-border flex items-center justify-between">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-28 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A vertical list of rows with an avatar, two lines and a badge (dashboard lists, chat, small panels). */
export function SkeletonList({ count = 3, label = "Loading" }: { count?: number; label?: string }) {
  return (
    <div className="space-y-2.5" data-testid="skeleton-list">
      <LoadingLabel label={label} />
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="p-3 rounded-xl border border-border bg-white flex items-center gap-3">
          <Skeleton className="w-8 h-8 rounded-lg shrink-0" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Label + input pairs, for settings forms whose values are still loading. */
export function SkeletonForm({ fields = 4, label = "Loading" }: { fields?: number; label?: string }) {
  return (
    <div className="space-y-4" data-testid="skeleton-form">
      <LoadingLabel label={label} />
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

/** Chat bubbles, alternating sides. */
export function SkeletonMessages({ count = 5, label = "Loading messages" }: { count?: number; label?: string }) {
  return (
    <div className="space-y-3.5" data-testid="skeleton-messages">
      <LoadingLabel label={label} />
      {Array.from({ length: count }, (_, i) => {
        const mine = i % 3 === 1;
        return (
          <div key={i} className={`flex items-end gap-2 ${mine ? "justify-end" : ""}`}>
            {!mine && <Skeleton className="w-7 h-7 rounded-full shrink-0" />}
            <div className={`space-y-1.5 ${mine ? "items-end flex flex-col" : ""}`}>
              <Skeleton className="h-2.5 w-20" />
              <Skeleton className={`h-10 rounded-2xl ${["w-48", "w-36", "w-56"][i % 3]}`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A number in a stat card. */
export function SkeletonValue({ className = "h-7 w-12" }: { className?: string }) {
  return <Skeleton className={`inline-block align-middle ${className}`} />;
}

/** A card holding a table: header bar and rows, for list pages (Invoices, Proposals, Time Sheet). */
export function SkeletonTable({ rows = 6, columns = 5, label = "Loading" }: { rows?: number; columns?: number; label?: string }) {
  const widths = ["w-28", "w-20", "w-24", "w-16", "w-32", "w-12"];
  return (
    <div className="bg-white rounded-card border border-border shadow-sm overflow-hidden" data-testid="skeleton-table">
      <LoadingLabel label={label} />
      <div className="px-4 py-3 bg-slate-50 border-b border-border flex gap-6">
        {Array.from({ length: columns }, (_, c) => (
          <Skeleton key={c} className={`h-3 ${c === 0 ? "w-24" : "w-16"} ${c === columns - 1 ? "ml-auto" : ""}`} />
        ))}
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="px-4 py-3.5 flex items-center gap-6">
            {Array.from({ length: columns }, (_, c) => (
              <Skeleton key={c} className={`h-3.5 ${widths[(r + c) % widths.length]} ${c === columns - 1 ? "ml-auto" : ""}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The seven day rows of the Office Timings page. */
export function SkeletonDayRows({ count = 7 }: { count?: number }) {
  return (
    <div className="space-y-3" data-testid="skeleton-days">
      <LoadingLabel label="Loading office timings" />
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="p-3 sm:p-4 rounded-xl border border-border bg-white flex flex-wrap items-center gap-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-6 w-11 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-lg" />
          <Skeleton className="h-9 w-28 rounded-lg" />
          <Skeleton className="h-3 w-20 ml-auto" />
        </div>
      ))}
    </div>
  );
}

/** The whole workspace (dark sidebar, header, stat cards and panels) while the session is being checked. */
export function SkeletonAppShell() {
  return (
    <div className="min-h-screen bg-app-background" data-testid="skeleton-app">
      <LoadingLabel label="Loading workspace" />
      <aside className="hidden lg:flex flex-col fixed inset-y-0 left-0 w-64 border-r border-slate-800 bg-navy p-4 gap-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-700 animate-pulse" />
          <div className="space-y-1.5 flex-1"><div className="h-3 w-28 rounded bg-slate-700 animate-pulse" /><div className="h-2 w-20 rounded bg-slate-800 animate-pulse" /></div>
        </div>
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-2"><div className="w-4 h-4 rounded bg-slate-700 animate-pulse" /><div className={`h-3 rounded bg-slate-700 animate-pulse ${["w-20", "w-24", "w-16"][i % 3]}`} /></div>
        ))}
      </aside>
      <div className="lg:pl-64">
        <div className="h-16 bg-white border-b border-border px-4 sm:px-6 flex items-center justify-between">
          <div className="space-y-1.5"><Skeleton className="h-3 w-24" /><Skeleton className="h-2.5 w-40" /></div>
          <div className="flex items-center gap-3"><Skeleton className="h-8 w-28 rounded-lg" /><Skeleton className="h-8 w-8 rounded-lg" /></div>
        </div>
        <div className="p-4 sm:p-6 lg:p-8 space-y-6">
          <Skeleton className="h-28 w-full rounded-card" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SkeletonList count={3} />
            <SkeletonList count={3} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** A client-facing document page (portal, proposal): header bar, title block and content sections. */
export function SkeletonDocumentPage({ label = "Loading" }: { label?: string }) {
  return (
    <div className="min-h-screen bg-slate-50" data-testid="skeleton-document">
      <LoadingLabel label={label} />
      <div className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-3"><Skeleton className="w-9 h-9 rounded-xl" /><Skeleton className="h-4 w-36" /></div>
        <Skeleton className="h-8 w-24 rounded-lg" />
      </div>
      <div className="max-w-4xl mx-auto p-4 sm:p-8 space-y-6">
        <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-3.5 w-1/3" />
        </div>
        <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3">
          {["w-full", "w-11/12", "w-4/5", "w-full", "w-2/3"].map((w, i) => <Skeleton key={i} className={`h-3.5 ${w}`} />)}
        </div>
        <SkeletonList count={3} />
      </div>
    </div>
  );
}
