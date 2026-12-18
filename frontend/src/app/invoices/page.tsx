"use client";

import React, { useEffect, useState } from "react";
import { closeOnBackdropClick } from "@/lib/modalBackdrop";
import { ListScroll, Pagination, usePagination } from "@/components/ui/Pagination";
import { clientFacingNotes, matchesSearch, todayLocalDate } from "@/lib/utils";
import { useAuthStore } from "@/lib/store";
import { cachedFetch, invalidateApiCache, getCachedData } from "@/lib/apiCache";
import {
  FileText,
  Plus,
  Send,
  CheckCircle2,
  Ban,
  Copy,
  ExternalLink,
  Pencil,
  Trash2,
  X,
  Loader2,
  Check,
  AlertCircle,
} from "lucide-react";
import { ConfirmModal } from "@/components/ui/MiniModal";
import { invoiceDueInfo } from "@/lib/invoiceDue";
import { SkeletonTable, SkeletonValue } from "@/components/ui/Skeleton";

/** A line as typed: quantity and price stay text until saving, so "0.5" can be typed digit by digit. */
interface InvoiceItem {
  description: string;
  quantity: string;
  price: string;
  timeEntryId?: string;
}

const DEFAULT_ITEM: InvoiceItem = { description: "Website Development Sprint", quantity: "1", price: "1500" };
const priceCents = (item: InvoiceItem) => Math.round((parseFloat(item.price) || 0) * 100);
const lineTotalCents = (item: InvoiceItem) => Math.round((parseFloat(item.quantity) || 0) * priceCents(item));

export default function InvoicesPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";

  const cachedInvoices = getCachedData<{ invoices: any[] }>("/api/invoices")?.invoices;
  const [invoices, setInvoices] = useState<any[]>(() => cachedInvoices || []);
  const [clients, setClients] = useState<any[]>(() => getCachedData<{ clients: any[] }>("/api/clients")?.clients || []);
  const [projects, setProjects] = useState<any[]>(() => getCachedData<{ projects: any[] }>("/api/projects")?.projects || []);
  const [loading, setLoading] = useState(() => !cachedInvoices);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // New Invoice Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<InvoiceItem[]>([DEFAULT_ITEM]);
  // Draft being edited in the same form (null: creating a new invoice)
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [originalDueDate, setOriginalDueDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Time Entries for selected project (to pull unbilled time)
  const [unbilledEntries, setUnbilledEntries] = useState<any[]>([]);

  // Action Loading
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [invoiceToDelete, setInvoiceToDelete] = useState<any | null>(null);

  const resetCreateForm = () => {
    setSelectedClientId("");
    setSelectedProjectId("");
    setDueDate("");
    setNotes("");
    setItems([DEFAULT_ITEM]);
    setCreateError(null);
    setEditingInvoiceId(null);
    setOriginalDueDate("");
  };

  const openDraft = (inv: any) => {
    const due = inv.dueDate ? String(inv.dueDate).slice(0, 10) : "";
    setEditingInvoiceId(inv.id);
    setSelectedClientId(inv.clientId);
    setSelectedProjectId(inv.projectId || "");
    setDueDate(due);
    setOriginalDueDate(due);
    setNotes(inv.notes || "");
    setItems(
      (inv.items || []).map((i: any) => ({
        description: i.description,
        quantity: String(i.quantity),
        price: String(i.unitPriceCents / 100),
        timeEntryId: i.timeEntryId || undefined,
      }))
    );
    setCreateError(null);
    setShowCreateModal(true);
  };

  const handleCloseCreateModal = () => {
    setShowCreateModal(false);
    resetCreateForm();
  };

  // Bulk Selection States
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const fetchInvoices = async (forceRefresh = false) => {
    try {
      const data = await cachedFetch<{ invoices: any[] }>("/api/invoices", { forceRefresh });
      setInvoices(data.invoices || []);
    } catch (err) {
      console.error("Failed to load invoices:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchClientsAndProjects = async (forceRefresh = false) => {
    try {
      const [cData, pData] = await Promise.all([
        cachedFetch<{ clients: any[] }>("/api/clients", { forceRefresh }),
        cachedFetch<{ projects: any[] }>("/api/projects", { forceRefresh }),
      ]);
      setClients(cData.clients || []);
      setProjects(pData.projects || []);
    } catch (err) {
      console.error("Failed to load metadata:", err);
    }
  };

  useEffect(() => {
    fetchInvoices();
    fetchClientsAndProjects();
  }, []);

  // Fetch unbilled time entries when project changes in modal
  useEffect(() => {
    if (!selectedProjectId) {
      setUnbilledEntries([]);
      return;
    }
    fetch(`/api/time?projectId=${selectedProjectId}&allDates=true`)
      .then((r) => r.json())
      .then((data) => {
        const entries = (data.entries || []).filter((e: any) => !e.isLocked && !e.invoiceId);
        setUnbilledEntries(entries);
      })
      .catch(() => setUnbilledEntries([]));
  }, [selectedProjectId]);

  const handlePullTimeEntries = () => {
    if (unbilledEntries.length === 0) return;
    const project = projects.find((p) => p.id === selectedProjectId);
    const hourlyRateCents = project?.hourlyRateCents || 8500; // default $85/hr

    const newItems: InvoiceItem[] = unbilledEntries.map((e) => {
      const hours = Math.round(((e.durationSeconds || 0) / 3600) * 100) / 100;
      return {
        description: `${[e.subProject?.name, clientFacingNotes(e)].filter(Boolean).join(": ") || "Project work"} (${new Date(e.startedAt).toLocaleDateString()})`,
        quantity: String(Math.max(0.1, hours)),
        price: String(hourlyRateCents / 100),
        timeEntryId: e.id,
      };
    });

    setItems((prev) => [...prev.filter((i) => !i.timeEntryId), ...newItems]);
  };

  const handleAddItem = () => {
    setItems((prev) => [...prev, { description: "", quantity: "1", price: "50" }]);
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index: number, field: keyof InvoiceItem, value: any) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const calculateSubtotal = () => {
    return items.reduce((sum, item) => sum + lineTotalCents(item), 0);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientId) {
      setCreateError("Please select a client.");
      return;
    }
    if (items.length === 0 || items.some((i) => !i.description.trim())) {
      setCreateError("All line items must have a valid description.");
      return;
    }

    setSubmitting(true);
    setCreateError(null);

    try {
      const res = await fetch(editingInvoiceId ? `/api/invoices/${editingInvoiceId}` : "/api/invoices", {
        method: editingInvoiceId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingInvoiceId ? { action: "UPDATE" } : {}),
          clientId: selectedClientId,
          projectId: selectedProjectId || undefined,
          dueDate: dueDate || undefined,
          notes: notes || undefined,
          items: items.map((item) => ({
            description: item.description,
            quantity: parseFloat(item.quantity),
            unitPriceCents: priceCents(item),
            timeEntryId: item.timeEntryId,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save invoice");
      }

      handleCloseCreateModal();
      invalidateApiCache();
      fetchInvoices(true);
    } catch (err: any) {
      setCreateError(err.message || "Failed to save invoice");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendInvoice = async (invoiceId: string) => {
    if (!confirm("Send this invoice to the client? This will assign a sequential invoice number and lock all associated time entries.")) {
      return;
    }

    setActionLoadingId(invoiceId);
    try {
      const res = await fetch(`/api/invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SEND" }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send invoice");

      setActionSuccessMsg(`Invoice ${data.invoice.invoiceNumberDisplay} sent to client successfully!`);
      setTimeout(() => setActionSuccessMsg(null), 5000);
      invalidateApiCache();
      fetchInvoices(true);
    } catch (err: any) {
      alert(err.message || "Failed to send invoice");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleMarkAsPaid = async (invoiceId: string) => {
    if (!confirm("Mark this invoice as PAID? This will record payment and send a confirmation receipt.")) {
      return;
    }

    setActionLoadingId(invoiceId);
    try {
      const res = await fetch(`/api/invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "PAY", paymentMethod: "MANUAL" }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to record payment");

      setActionSuccessMsg("Invoice marked as PAID and payment confirmed.");
      setTimeout(() => setActionSuccessMsg(null), 5000);
      invalidateApiCache();
      fetchInvoices(true);
    } catch (err: any) {
      alert(err.message || "Failed to record payment");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleVoidInvoice = async (invoiceId: string) => {
    const reason = prompt("Enter a reason for voiding this invoice (this will unlock time entries):");
    if (reason === null) return;

    setActionLoadingId(invoiceId);
    try {
      const res = await fetch(`/api/invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "VOID", voidReason: reason }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to void invoice");

      setActionSuccessMsg("Invoice voided successfully. Time entries unlocked.");
      setTimeout(() => setActionSuccessMsg(null), 5000);
      invalidateApiCache();
      fetchInvoices(true);
    } catch (err: any) {
      alert(err.message || "Failed to void invoice");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmDeleteInvoice = async () => {
    if (!invoiceToDelete) return;
    setActionLoadingId(invoiceToDelete.id);
    try {
      const res = await fetch(`/api/invoices/${invoiceToDelete.id}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete invoice");

      setActionSuccessMsg(`Invoice ${invoiceToDelete.invoiceNumberDisplay || "DRAFT"} deleted successfully.`);
      setTimeout(() => setActionSuccessMsg(null), 4000);
      setInvoiceToDelete(null);
      invalidateApiCache();
      fetchInvoices(true);
    } catch (err: any) {
      alert(err.message || "Failed to delete invoice");
    } finally {
      setActionLoadingId(null);
    }
  };

  // Only a hash of each client link is stored, so the original link cannot be shown again.
  // Copying issues a NEW link; the link the client already has stops working.
  const copyPublicLink = async (id: string) => {
    if (
      !window.confirm(
        "Create a new client link and copy it?\n\nThe link the client already received will stop working, so send them the new one."
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/invoices/${id}/link`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        window.alert(data?.error || "Could not create a new client link.");
        return;
      }
      const url = data.url.startsWith("http") ? data.url : `${window.location.origin}${data.url}`;
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        window.prompt("Copy the new client link:", url);
      }
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      window.alert("Could not create a new client link. Check your connection and try again.");
    }
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (statusFilter !== "ALL" && inv.status !== statusFilter) return false;
    if (clientFilter !== "ALL" && inv.clientId !== clientFilter) return false;
    return matchesSearch(searchQuery, inv.invoiceNumberDisplay, inv.client?.name, inv.project?.name);
  });
  const filterKey = `${searchQuery}|${statusFilter}|${clientFilter}`;
  const pager = usePagination(filteredInvoices, 10, `${filterKey}|${filteredInvoices[0]?.id}`);

  // "Select all" covers the visible page only, and a new filter clears the selection,
  // so a bulk delete never includes rows that were filtered out of view
  const allOnPageSelected = pager.pageItems.length > 0 && pager.pageItems.every((row) => selectedIds.includes(row.id));
  useEffect(() => {
    setSelectedIds([]);
  }, [filterKey]);

  const handleToggleSelectAll = () => {
    const pageIds = pager.pageItems.map((inv) => inv.id);
    setSelectedIds((prev) => {
      const others = prev.filter((id) => !pageIds.includes(id));
      return allOnPageSelected ? others : [...others, ...pageIds];
    });
  };

  const handleToggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/invoices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete invoices");

      const skippedNote = data.skipped
        ? ` ${data.skipped} sent, paid or void invoice(s) were kept: only drafts can be deleted (void a sent invoice instead).`
        : "";
      setActionSuccessMsg(`${data.count || 0} draft invoice(s) deleted.${skippedNote}`);
      setTimeout(() => setActionSuccessMsg(null), 4000);
      setSelectedIds([]);
      setShowBulkDeleteModal(false);
      invalidateApiCache();
      fetchInvoices(true);
    } catch (err: any) {
      alert(err.message || "Failed to delete invoices");
    } finally {
      setBulkDeleting(false);
    }
  };

  // Invoiced = sent to the client (unpaid or paid). Drafts are not invoiced yet and voided ones are cancelled,
  // so Total invoiced = Total collected + Pending & unpaid.
  const totalInvoicedCents = invoices
    .filter((i) => i.status === "SENT" || i.status === "PAID")
    .reduce((sum, i) => sum + (i.totalCents || 0), 0);

  const totalPaidCents = invoices
    .filter((i) => i.status === "PAID")
    .reduce((sum, i) => sum + (i.totalCents || 0), 0);

  const totalUnpaidCents = invoices
    .filter((i) => i.status === "SENT")
    .reduce((sum, i) => sum + (i.totalCents || 0), 0);

  if (!isAdmin) {
    return (
      <div className="p-8 text-center bg-white rounded-card border border-border">
        <h2 className="text-xl font-bold text-text-primary">Admin Access Required</h2>
        <p className="text-text-secondary mt-2">Only agency administrators can view and manage invoices.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header with Title and Create Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary tracking-tight">Invoices</h1>
          <p className="text-sm text-text-secondary mt-0.5">
            Generate invoices from time entries or fixed deliverables, issue sequential numbers, and track payments.
          </p>
        </div>
        <button
          onClick={() => {
            resetCreateForm();
            setShowCreateModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold shadow-sm transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Invoice</span>
        </button>
      </div>

      {actionSuccessMsg && (
        <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      {/* Financial Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="col-span-2 sm:col-span-1 p-4 sm:p-5 rounded-2xl bg-white border border-border shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Total Invoiced</span>
          <div className="text-lg sm:text-2xl font-bold text-text-primary mt-1 font-mono">
            {loading ? <SkeletonValue className="h-7 w-28" /> : <>${(totalInvoicedCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}</>}
          </div>
          <span className="text-xs text-text-secondary mt-1 block">Sent to clients (drafts and void excluded)</span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-border shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-green-600">Total Collected</span>
          <div className="text-lg sm:text-2xl font-bold text-green-600 mt-1 font-mono">
            {loading ? <SkeletonValue className="h-7 w-28" /> : <>${(totalPaidCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}</>}
          </div>
          <span className="text-xs text-text-secondary mt-1 block">Paid in full</span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-border shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-600">Pending & Unpaid</span>
          <div className="text-lg sm:text-2xl font-bold text-amber-600 mt-1 font-mono">
            {loading ? <SkeletonValue className="h-7 w-28" /> : <>${(totalUnpaidCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}</>}
          </div>
          <span className="text-xs text-text-secondary mt-1 block">Awaiting client payment</span>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="p-4 rounded-xl bg-white border border-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {["ALL", "DRAFT", "SENT", "PAID", "VOID"].map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                statusFilter === status
                  ? "bg-primary text-white"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <input
          type="text"
          aria-label="Search invoices"
          placeholder="Search number, client or project..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1 min-w-[180px] sm:max-w-xs sm:ml-auto px-3 py-1.5 rounded-lg border border-border bg-white text-xs text-text-primary placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20"
        />

        {clients.length > 0 && (
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-border bg-white text-xs font-medium text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="ALL">All Clients ({clients.length})</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.company ? `(${c.company})` : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="p-3.5 px-4 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-red-600 text-white font-bold text-xs flex items-center justify-center">
              {selectedIds.length}
            </span>
            <span className="text-xs font-semibold text-red-900">
              {selectedIds.length} invoice{selectedIds.length === 1 ? "" : "s"} selected
            </span>
            <button
              onClick={() => setSelectedIds([])}
              className="text-xs text-red-700 hover:text-red-900 underline font-medium cursor-pointer ml-1"
            >
              Deselect All
            </button>
          </div>

          <button
            onClick={() => setShowBulkDeleteModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Selected ({selectedIds.length})</span>
          </button>
        </div>
      )}

      {/* Invoices List */}
      {loading ? (
        <SkeletonTable rows={6} columns={6} label="Loading invoices" />
      ) : filteredInvoices.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-card border border-border text-text-secondary">
          <FileText className="w-10 h-10 mx-auto text-slate-400 mb-2" />
          <p className="text-base font-semibold text-text-primary">{invoices.length > 0 ? "No invoices match your search or filters" : "No invoices found"}</p>
          <p className="text-xs text-text-secondary mt-1">Create an invoice from deliverables or time entries to get started.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-border shadow-xs overflow-hidden flex flex-col">
          <ListScroll pager={pager}>
            <table className="w-full min-w-[820px] text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-border shadow-2xs">
                <tr className="text-text-secondary font-semibold">
                  <th className="py-3.5 px-3 bg-slate-50 sticky top-0 z-10 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allOnPageSelected}
                      onChange={handleToggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer accent-primary"
                      title="Select all invoices on this page"
                    />
                  </th>
                  <th className="py-3.5 px-4 bg-slate-50 sticky top-0 z-10">Invoice #</th>
                  <th className="py-3.5 px-4 bg-slate-50 sticky top-0 z-10">Client &amp; Project</th>
                  <th className="py-3.5 px-4 bg-slate-50 sticky top-0 z-10">Amount</th>
                  <th className="py-3.5 px-4 bg-slate-50 sticky top-0 z-10">Status</th>
                  <th className="py-3.5 px-4 bg-slate-50 sticky top-0 z-10">Due Date</th>
                  <th className="py-3.5 px-4 bg-slate-50 sticky top-0 z-10 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pager.pageItems.map((inv) => {
                  const statusColors: Record<string, string> = {
                    DRAFT: "bg-slate-100 text-slate-700 border-slate-300",
                    SENT: "bg-blue-50 text-blue-700 border-blue-200",
                    PAID: "bg-green-50 text-green-700 border-green-200",
                    VOID: "bg-red-50 text-red-700 border-red-200",
                  };
                  const isSelected = selectedIds.includes(inv.id);
                  const dueInfo = invoiceDueInfo(inv);

                  return (
                    <tr
                      key={inv.id}
                      className={`transition ${
                        isSelected ? "bg-red-50/40 hover:bg-red-50/60" : "hover:bg-slate-50/50"
                      }`}
                    >
                      <td className="py-3.5 px-3 w-10 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectOne(inv.id)}
                          className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer accent-primary"
                        />
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-text-primary">
                        {inv.status === "DRAFT" ? (
                          <button
                            type="button"
                            onClick={() => openDraft(inv)}
                            className="text-left cursor-pointer group"
                            title="Open this draft to edit it"
                          >
                            <span className="text-primary group-hover:underline">DRAFT</span>
                            <span className="block font-sans font-normal text-[11px] text-text-secondary">Number given when sent</span>
                          </button>
                        ) : (
                          inv.invoiceNumberDisplay || "No number"
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-text-primary">{inv.client?.name}</div>
                        <div className="text-[11px] text-text-secondary">{inv.project?.name || "General Account"}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-text-primary text-sm">
                        ${(inv.totalCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            dueInfo.overdue
                              ? "bg-red-50 text-red-700 border-red-200"
                              : statusColors[inv.status] || "bg-slate-100 text-slate-700 border-slate-300"
                          }`}
                          title={dueInfo.overdue ? "Sent and unpaid past its due date" : undefined}
                        >
                          {dueInfo.overdue ? "OVERDUE" : inv.status}
                        </span>
                      </td>
                      <td className={`py-3.5 px-4 ${dueInfo.overdue ? "text-red-600 font-semibold" : "text-text-secondary"}`}>
                        {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : "Upon Receipt"}
                        {dueInfo.overdue && (
                          <span className="block text-[10px]">
                            {dueInfo.daysOverdue} day{dueInfo.daysOverdue === 1 ? "" : "s"} overdue
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {inv.status === "DRAFT" && (
                          <>
                            <button
                              onClick={() => openDraft(inv)}
                              disabled={actionLoadingId === inv.id}
                              className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition cursor-pointer"
                              title="Edit draft invoice"
                              aria-label="Edit draft invoice"
                            >
                              <Pencil className="w-3 h-3 inline" />
                            </button>
                            <a
                              href={`/invoices/${inv.id}/preview`}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition inline-flex items-center"
                              title="Preview what the client sees"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </>
                        )}
                        {inv.status === "DRAFT" && (
                          <button
                            onClick={() => handleSendInvoice(inv.id)}
                            disabled={actionLoadingId === inv.id}
                            className="px-2.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-medium transition cursor-pointer"
                          >
                            {actionLoadingId === inv.id ? <Loader2 className="w-3 h-3 inline mr-1 animate-spin" /> : <Send className="w-3 h-3 inline mr-1" />}
                            {actionLoadingId === inv.id ? "Sending..." : "Send"}
                          </button>
                        )}

                        {inv.status === "SENT" && (
                          <button
                            onClick={() => handleMarkAsPaid(inv.id)}
                            disabled={actionLoadingId === inv.id}
                            className="px-2.5 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-medium transition cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3 inline mr-1" />
                            Mark Paid
                          </button>
                        )}

                        {inv.status !== "VOID" && inv.status !== "PAID" && (
                          <button
                            onClick={() => handleVoidInvoice(inv.id)}
                            disabled={actionLoadingId === inv.id}
                            className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-600 text-xs font-medium transition cursor-pointer"
                            title="Void Invoice"
                          >
                            <Ban className="w-3 h-3 inline" />
                          </button>
                        )}

                        {inv.tokenHash && (
                          <>
                            <button
                              onClick={() => copyPublicLink(inv.id)}
                              className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition cursor-pointer"
                              title="Create a new client link and copy it (the old link stops working)"
                            >
                              {copiedId === inv.id ? <Check className="w-3 h-3 inline text-green-600" /> : <Copy className="w-3 h-3 inline" />}
                            </button>
                            <a
                              href={`/invoices/${inv.id}/preview`}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition inline-flex items-center"
                              title="Preview what the client sees"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </>
                        )}

                        {/* Only drafts can be deleted; a sent invoice is voided instead so numbers stay in order */}
                        {inv.status === "DRAFT" && (
                          <button
                            onClick={() => setInvoiceToDelete(inv)}
                            disabled={actionLoadingId === inv.id}
                            className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-600 text-xs font-medium transition cursor-pointer"
                            title="Delete draft invoice"
                          >
                            <Trash2 className="w-3 h-3 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ListScroll>
          <Pagination pager={pager} label="invoices" className="px-4 py-2.5 bg-slate-50/75 border-t border-border" />
        </div>
      )}

      {/* Create Invoice Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
          {...closeOnBackdropClick(() => {
            if (!submitting) handleCloseCreateModal();
          })}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full p-4 sm:p-6 shadow-xl space-y-5 my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-lg font-bold text-text-primary">{editingInvoiceId ? "Edit Draft Invoice" : "Create New Invoice"}</h3>
              <button
                type="button"
                onClick={handleCloseCreateModal}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateInvoice} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">Client *</label>
                  <select
                    value={selectedClientId}
                    onChange={(e) => {
                      setSelectedClientId(e.target.value);
                      setSelectedProjectId("");
                    }}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-border bg-white text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">Select Client *</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.company ? `(${c.company})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">Project (Optional)</label>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-white text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">None / General Invoice</option>
                    {projects
                      .filter((p) => !selectedClientId || p.clientId === selectedClientId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {selectedProjectId && unbilledEntries.length > 0 && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between text-xs text-blue-900">
                  <span>
                    <strong>{unbilledEntries.length} unbilled time entries</strong> found for this project.
                  </span>
                  <button
                    type="button"
                    onClick={handlePullTimeEntries}
                    className="px-3 py-1 rounded-lg bg-primary text-white font-semibold hover:bg-primary-hover transition cursor-pointer"
                  >
                    Pull Time Entries
                  </button>
                </div>
              )}

              {/* Line Items Builder */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">Line Items</span>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    + Add Item
                  </button>
                </div>

                <div className="space-y-2.5">
                  {items.map((item, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 sm:p-0 rounded-xl bg-slate-50 sm:bg-transparent border sm:border-0 border-border">
                      <input
                        type="text"
                        placeholder="Description"
                        value={item.description}
                        onChange={(e) => handleItemChange(idx, "description", e.target.value)}
                        required
                        className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-border bg-white text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                      />
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 w-24 shrink-0">
                          <span className="text-[10px] text-text-secondary">Qty:</span>
                          <input
                            type="number"
                            placeholder="Qty"
                            step="0.01"
                            min="0.01"
                            required
                            value={item.quantity}
                            onChange={(e) => handleItemChange(idx, "quantity", e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-border bg-white text-xs text-center text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                        <div className="flex items-center gap-1 w-28 shrink-0">
                          <span className="text-xs text-slate-400">$</span>
                          <input
                            type="number"
                            placeholder="Price"
                            step="0.01"
                            min="0"
                            required
                            value={item.price}
                            onChange={(e) => handleItemChange(idx, "price", e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-border bg-white text-xs font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="p-1.5 text-slate-400 hover:text-red-500 rounded cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end pt-2 text-sm font-mono font-bold text-text-primary">
                  <span>Subtotal: ${(calculateSubtotal() / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">Due Date</label>
                  <input
                    type="date"
                    data-testid="invoice-due-date"
                    value={dueDate}
                    // A draft whose due date has passed can be saved without moving it
                    min={originalDueDate && originalDueDate < todayLocalDate() ? originalDueDate : todayLocalDate()}
                    onChange={(e) => setDueDate(e.target.value)}
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker();
                      } catch {}
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-white text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">Notes / Payment Terms</label>
                  <input
                    type="text"
                    placeholder="e.g. Net 15, wire details, bank instructions"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-white text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={handleCloseCreateModal}
                  className="px-4 py-2 rounded-xl border border-border text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingInvoiceId ? "Save Changes" : "Save Draft Invoice"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Confirm Delete Invoice Modal */}
      <ConfirmModal
        open={!!invoiceToDelete}
        variant="error"
        title="Delete Invoice"
        message={`Are you sure you want to delete invoice ${invoiceToDelete?.invoiceNumberDisplay || "DRAFT"} (${invoiceToDelete?.client?.name || ""})? Any locked time entries linked to this invoice will be unlocked and returned to unbilled hours. This action cannot be undone.`}
        confirmLabel="Delete Invoice"
        cancelLabel="Cancel"
        loading={actionLoadingId === invoiceToDelete?.id}
        onConfirm={handleConfirmDeleteInvoice}
        onCancel={() => {
          if (!actionLoadingId) setInvoiceToDelete(null);
        }}
      />
      {/* Confirm Bulk Delete Modal */}
      <ConfirmModal
        open={showBulkDeleteModal}
        variant="error"
        title={`Delete ${selectedIds.length} Invoices`}
        message={`Are you sure you want to delete ${selectedIds.length} selected invoice(s)? Any locked time entries linked to these invoices will be unlocked and returned to unbilled hours. This action cannot be undone.`}
        confirmLabel={`Delete ${selectedIds.length} Invoice${selectedIds.length === 1 ? "" : "s"}`}
        cancelLabel="Cancel"
        loading={bulkDeleting}
        onConfirm={handleBulkDelete}
        onCancel={() => {
          if (!bulkDeleting) setShowBulkDeleteModal(false);
        }}
      />
    </div>
  );
}

