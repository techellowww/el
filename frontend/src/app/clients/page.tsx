"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { matchesSearch, newestFirst } from "@/lib/utils";
import { closeOnBackdropClick } from "@/lib/modalBackdrop";
import { useAuthStore, useChatStore } from "@/lib/store";
import { cachedFetch, invalidateApiCache, getCachedData } from "@/lib/apiCache";
import { ListScroll, Pagination, usePagination } from "@/components/ui/Pagination";
import { ListFilters } from "@/components/ui/ListFilters";
import { StatusSelect, STATUS_FILTER_OPTIONS, matchesStatus } from "@/components/ui/StatusSelect";
import { ALL_PROJECTS, ProjectAccess, ProjectAccessPicker, projectAccessLabel } from "@/components/forms/ProjectAccessPicker";
import {
  Users,
  Plus,
  Mail,
  Phone,
  Check,
  Copy,
  Building,
  UserCheck,
  ExternalLink,
  Pencil,
  Trash2,
  AlertTriangle,
  X,
  Loader2,
  MessageSquare,
} from "lucide-react";
import { GENERAL_TEAM_COMPANY } from "@/constants";
import { SkeletonCards } from "@/components/ui/Skeleton";

// This page is the only one that lists inactive clients (Admins only)
const CLIENTS_URL = "/api/clients?include=inactive";

const assignmentAccess = (a: any): ProjectAccess => ({
  allProjects: a.allProjects,
  projectIds: (a.projects || []).map((p: any) => p.id),
});

export default function ClientsPage() {
  const { user } = useAuthStore();
  // Live unread chat counts per conversation (client channel + its project channels), kept by the chat drawer
  const unreadCounts = useChatStore((s) => s.unreadCounts);
  const cachedClients = getCachedData<{ clients: any[] }>(CLIENTS_URL)?.clients;
  const cachedEmployees = getCachedData<{ employees: any[] }>("/api/employees")?.employees;
  const [clients, setClients] = useState<any[]>(() => cachedClients || []);
  const [employees, setEmployees] = useState<any[]>(() => cachedEmployees || []);
  const [loading, setLoading] = useState(() => !cachedClients);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // New Client Form State
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [chatLink, setChatLink] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [createdResult, setCreatedResult] = useState<any | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Client Modal State
  const [editingClient, setEditingClient] = useState<any | null>(null);
  const [editName, setEditName] = useState("");
  const [editCompany, setEditCompany] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editChatLink, setEditChatLink] = useState("");
  const [editUserIds, setEditUserIds] = useState<string[]>([]);
  // Which of the client's projects each assigned employee may see, by employee id
  const [editAccess, setEditAccess] = useState<Record<string, ProjectAccess>>({});
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  // Delete Client Modal State
  const [clientToDelete, setClientToDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isAdmin = user?.role === "ADMIN";
  const router = useRouter();
  // Opened from the New Project form's "Add new client" option
  const [fromProjects, setFromProjects] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1" && isAdmin) {
      setFromProjects(params.get("from") === "projects");
      setShowCreateModal(true);
      router.replace("/clients");
    }
  }, []);

  const backToNewProject = (clientId?: string) => {
    setShowCreateModal(false);
    resetCreateForm();
    setFromProjects(false);
    router.push(clientId ? `/projects?new=1&clientId=${encodeURIComponent(clientId)}` : "/projects?new=1");
  };

  const resetCreateForm = () => {
    setName("");
    setCompany("");
    setEmail("");
    setPhone("");
    setNotes("");
    setChatLink("");
    setSelectedUserIds([]);
    setCreatedResult(null);
    setCreateError(null);
  };

  const handleCloseCreateModal = () => {
    setShowCreateModal(false);
    resetCreateForm();
  };

  const handleCloseEditModal = () => {
    setEditingClient(null);
    setEditName("");
    setEditCompany("");
    setEditEmail("");
    setEditPhone("");
    setEditNotes("");
    setEditChatLink("");
    setEditUserIds([]);
    setEditAccess({});
    setUpdateError(null);
  };

  const fetchClients = async (forceRefresh = false) => {
    try {
      const data = await cachedFetch<{ clients: any[] }>(CLIENTS_URL, { forceRefresh });
      setClients(data.clients || []);
    } catch (err) {
      console.error("Failed to fetch clients:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchEmployees = async (forceRefresh = false) => {
    if (!isAdmin) return;
    try {
      const data = await cachedFetch<{ employees: any[] }>("/api/employees", { forceRefresh });
      setEmployees(data.employees || []);
    } catch (err) {
      console.error("Failed to fetch employees:", err);
    }
  };

  useEffect(() => {
    fetchClients();
    if (isAdmin) {
      fetchEmployees();
    }
  }, [isAdmin]);

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          company,
          email,
          phone,
          notes,
          chatLink: chatLink.trim() || undefined,
          assignedUserIds: selectedUserIds,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setCreatedResult(data);
        invalidateApiCache();
        fetchClients(true);
      } else {
        setCreateError(data.error || "Failed to create client");
      }
    } catch (err: any) {
      setCreateError(err.message || "Error creating client");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (client: any) => {
    setEditingClient(client);
    setEditName(client.name || "");
    setEditCompany(client.company || "");
    setEditEmail(client.email || "");
    setEditPhone(client.phone || "");
    setEditNotes(client.notes || "");
    setEditChatLink(client.chatLink || "");
    setEditUserIds(
      client.assignments?.map((a: any) => a.user?.id || a.userId).filter(Boolean) || []
    );
    setEditAccess(
      Object.fromEntries((client.assignments || []).map((a: any) => [a.userId, assignmentAccess(a)]))
    );
    setUpdateError(null);
  };

  const handleUpdateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;
    setUpdating(true);
    setUpdateError(null);

    try {
      const res = await fetch(`/api/clients/${editingClient.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          company: editCompany,
          email: editEmail,
          phone: editPhone,
          notes: editNotes,
          chatLink: editChatLink.trim() || undefined,
          assignedUserIds: editUserIds,
          projectAccess: Object.fromEntries(editUserIds.map((id) => [id, editAccess[id] || ALL_PROJECTS])),
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setEditingClient(null);
        invalidateApiCache();
        fetchClients(true);
      } else {
        setUpdateError(data.error || "Failed to update client");
      }
    } catch (err: any) {
      setUpdateError(err.message || "Error updating client");
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteClient = async () => {
    if (!clientToDelete) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/clients/${clientToDelete.id}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (res.ok) {
        const deletedId = clientToDelete.id;
        setClientToDelete(null);
        setClients((prev) => prev.filter((c) => c.id !== deletedId));
        invalidateApiCache();
        await fetchClients(true);
      } else {
        setDeleteError(data.error || "Failed to delete client");
      }
    } catch (err: any) {
      setDeleteError(err.message || "Error deleting client");
    } finally {
      setDeleting(false);
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const toggleUserAssignment = (userId: string, isEdit: boolean) => {
    if (isEdit) {
      setEditUserIds((prev) =>
        prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
      );
    } else {
      setSelectedUserIds((prev) =>
        prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
      );
    }
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [memberFilter, setMemberFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const handleStatusChange = async (id: string, isActive: boolean) => {
    const res = await fetch(`/api/clients/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive }),
    }).catch(() => null);
    if (!res?.ok) {
      alert("Could not change the client's status. Please try again.");
      return;
    }
    invalidateApiCache();
    fetchClients(true);
  };

  const allClients = newestFirst(
    clients.filter((c) => c.company !== GENERAL_TEAM_COMPANY)
  );

  const displayClients = allClients.filter((c) => {
    const memberIds = (c.assignments || []).map((a: any) => a.user?.id || a.userId);
    if (!matchesStatus(statusFilter, c.isActive)) return false;
    if (memberFilter === "NONE" && memberIds.length > 0) return false;
    if (memberFilter !== "ALL" && memberFilter !== "NONE" && !memberIds.includes(memberFilter)) return false;
    return matchesSearch(searchQuery, c.name, c.company, c.email, c.phone);
  });
  // A newly created record is first in the list, so its id also sends the pager back to page 1
  const pager = usePagination(displayClients, 10, `${searchQuery}|${memberFilter}|${statusFilter}|${displayClients[0]?.id}`);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="page-heading text-text-primary flex items-center gap-2">
            <Users className="w-5 h-5 sm:w-6 sm:h-6 text-primary shrink-0" />
            <span>Clients</span>
          </h1>
          <p className="helper-text text-text-secondary mt-1">
            {isAdmin
              ? "All agency clients, assigned team members, and private portal links."
              : "Clients currently assigned to you."}
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={() => {
              setCreatedResult(null);
              setName("");
              setCompany("");
              setEmail("");
              setPhone("");
              setNotes("");
              setSelectedUserIds([]);
              setCreateError(null);
              setShowCreateModal(true);
            }}
            className="flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white btn-text shadow-sm transition cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Client</span>
          </button>
        )}
      </div>

      <ListFilters
        search={searchQuery}
        onSearch={setSearchQuery}
        placeholder="Search by name, company, email or phone..."
        selects={
          isAdmin
            ? [
                {
                  label: "Filter by status",
                  value: statusFilter,
                  onChange: setStatusFilter,
                  allLabel: "Active & inactive",
                  options: STATUS_FILTER_OPTIONS,
                },
                {
                  label: "Filter by team member",
                  value: memberFilter,
                  onChange: setMemberFilter,
                  allLabel: "All team members",
                  options: [
                    { value: "NONE", label: "No one assigned" },
                    ...employees.map((emp) => ({ value: emp.id, label: emp.name })),
                  ],
                },
              ]
            : []
        }
      />

      {/* Clients List */}
      {loading ? (
        <SkeletonCards count={4} label="Loading clients" />
      ) : displayClients.length === 0 ? (
        <div className="p-12 text-center bg-white border border-border rounded-card body-text text-text-secondary shadow-sm">
          {allClients.length > 0 ? "No clients match your search or filter." : "No clients available."}
        </div>
      ) : (
        <>
        <ListScroll pager={pager} className="-mx-1 p-1">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {pager.pageItems.map((c) => {
            // "Sam (2 projects)"; no note for people who see every project
            const assignedMembers = (c.assignments || [])
              .filter((a: any) => a.user?.name)
              .map((a: any) =>
                a.allProjects || a.user.role === "ADMIN"
                  ? a.user.name
                  : `${a.user.name} (${projectAccessLabel(assignmentAccess(a), c.projects || [])})`
              );
            return (
              <div
                key={c.id}
                className={`p-4 sm:p-6 rounded-card border border-border hover:shadow-md transition shadow-sm space-y-3.5 sm:space-y-4 flex flex-col justify-between ${c.isActive ? "bg-white" : "bg-slate-100"}`}
              >
                <div className="space-y-3.5">
                  <div className={`flex ${isAdmin ? "flex-col sm:flex-row md:flex-col xl:flex-row" : ""} items-start justify-between gap-3`}>
                    <div className="min-w-0 flex-1">
                      <h3 className="card-title text-text-primary break-words">{c.name}</h3>
                      {c.company && (
                        <p className="helper-text text-primary flex items-center gap-1.5 mt-0.5 truncate">
                          <Building className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{c.company}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isAdmin && (
                        <StatusSelect name={c.name} isActive={c.isActive} onChange={(active) => handleStatusChange(c.id, active)} />
                      )}
                      <span className="label-text text-text-secondary bg-slate-100 px-2.5 py-1 rounded-full border border-border">
                        {c.projects?.length || 0} {(c.projects?.length || 0) === 1 ? "Project" : "Projects"}
                      </span>

                      {isAdmin && (
                        <div className="flex items-center gap-1 border-l border-border pl-2">
                          <button
                            onClick={() => handleOpenEdit(c)}
                            title="Edit Client"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-primary hover:bg-slate-100 transition cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              setClientToDelete(c);
                              setDeleteError(null);
                            }}
                            title="Delete Client"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-error hover:bg-red-50 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 helper-text text-text-secondary">
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-text-primary truncate">{c.email}</span>
                    </div>
                    {c.phone && (
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{c.phone}</span>
                      </div>
                    )}
                    {c.chatLink && (
                      <div className="flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0" />
                        <a
                          href={c.chatLink.startsWith("http") ? c.chatLink : `https://${c.chatLink}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary hover:underline truncate"
                          title={c.chatLink}
                        >
                          {c.chatLink}
                        </a>
                      </div>
                    )}
                  </div>

                  {c.notes && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-border body-text text-text-primary">
                      <span className="label-text uppercase font-semibold text-text-secondary block mb-0.5">
                        Notes
                      </span>
                      <p className="line-clamp-3">{c.notes}</p>
                    </div>
                  )}
                </div>

                {/* Team Assignment & Chat Action */}
                <div className="pt-2 border-t border-border flex items-center justify-between helper-text gap-2">
                  <div className="flex items-center gap-1.5 text-text-secondary min-w-0 flex-1">
                    <UserCheck className="w-3.5 h-3.5 text-success shrink-0" />
                    <span className="helper-text truncate" title={assignedMembers.join(", ")}>
                      {assignedMembers.length > 0
                        ? `Assigned: ${assignedMembers.join(", ")}`
                        : "No specific team assigned"}
                    </span>
                  </div>
                  {c.isActive && (
                    <button
                      type="button"
                      onClick={() => {
                        useChatStore.getState().setActiveConvId(c.id);
                        useChatStore.getState().setIsOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-primary text-xs font-semibold border border-blue-200 transition cursor-pointer shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat</span>
                      {(() => {
                        const unread =
                          (unreadCounts[c.id] || 0) +
                          (c.projects || []).reduce((sum: number, p: any) => sum + (unreadCounts[p.id] || 0), 0);
                        return unread > 0 ? (
                          <span
                            data-testid={`client-unread-${c.id}`}
                            className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center"
                            title={`${unread} unread message${unread === 1 ? "" : "s"}`}
                          >
                            {unread > 99 ? "99+" : unread}
                          </span>
                        ) : null;
                      })()}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        </ListScroll>
        <Pagination pager={pager} label="clients" />
        </>
      )}

      {/* Create Client Modal */}
      {showCreateModal && (
        <div
          className="modal-backdrop"
          {...closeOnBackdropClick(() => {
            if (!submitting) handleCloseCreateModal();
          })}
        >
          <div
            className="w-full max-w-lg bg-white border border-border rounded-card p-6 sm:p-8 shadow-xl space-y-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="section-heading text-text-primary flex items-center gap-2">
                <Users className="w-5 h-5 text-primary" />
                <span>Add New Client</span>
              </h3>
              <button
                type="button"
                onClick={handleCloseCreateModal}
                className="text-text-secondary hover:text-text-primary p-1 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createdResult ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-green-50 border border-green-200 body-text text-green-900">
                  <p className="card-title text-success mb-1">
                    Client Created Successfully!
                  </p>
                  <p className="body-text text-green-800">
                    ClientHub created a secure hashed private link. Copy and send this private link to your client:
                  </p>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-border flex items-center justify-between gap-2">
                  <code className="helper-text text-primary font-mono truncate">
                    {typeof window !== "undefined" ? window.location.origin + createdResult.portalUrl : createdResult.portalUrl}
                  </code>
                  <button
                    onClick={() =>
                      copyToClipboard(
                        window.location.origin + createdResult.portalUrl,
                        "new-client-link"
                      )
                    }
                    className="p-2 rounded-lg bg-primary hover:bg-primary-hover text-white shrink-0 cursor-pointer transition shadow-sm"
                  >
                    {copiedId === "new-client-link" ? (
                      <Check className="w-4 h-4 text-white" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <a
                    href={createdResult.portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-border btn-text text-text-primary flex items-center gap-1.5 transition"
                  >
                    <span>Test Portal View</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {fromProjects && createdResult.client?.id ? (
                    <button
                      onClick={() => backToNewProject(createdResult.client.id)}
                      className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover btn-text text-white transition shadow-sm cursor-pointer"
                    >
                      Continue to New Project
                    </button>
                  ) : (
                    <button
                      onClick={() => setShowCreateModal(false)}
                      className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover btn-text text-white transition shadow-sm"
                    >
                      Done
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateClient} className="space-y-4">
                {createError && (
                  <div className="alert-error helper-text">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{createError}</span>
                  </div>
                )}

                <div>
                  <label className="block label-text text-text-primary font-medium mb-1.5">
                    Client Contact Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rachel Adams"
                    className="form-input body-text"
                  />
                </div>

                <div>
                  <label className="block label-text text-text-primary font-medium mb-1.5">
                    Company Name
                  </label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="e.g. Horizon Labs"
                    className="form-input body-text"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block label-text text-text-primary font-medium mb-1.5">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="rachel@horizon.com"
                      className="form-input body-text"
                    />
                  </div>
                  <div>
                    <label className="block label-text text-text-primary font-medium mb-1.5">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1-555-0199"
                      className="form-input body-text"
                    />
                  </div>
                </div>

                <div>
                  <label className="block label-text text-text-primary font-medium mb-1.5">
                    Notes
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Key requirements, retainer details, or contact preferences"
                    className="form-input body-text"
                  />
                </div>

                <div>
                  <label className="block label-text text-text-primary font-medium mb-1.5">
                    Client Chat Link
                  </label>
                  <input
                    type="url"
                    value={chatLink}
                    onChange={(e) => setChatLink(e.target.value)}
                    placeholder="e.g. https://chat.clientdomain.com or Slack/Discord channel link"
                    className="form-input body-text"
                  />
                </div>

                {employees.length > 0 && (
                  <div>
                    <label className="block label-text text-text-primary font-medium mb-1.5">
                      Assign Team Members
                    </label>
                    <p className="helper-text text-text-secondary mb-2">
                      They will see every project you add for this client. To choose projects for each person, edit the client later.
                    </p>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto p-2 border border-border rounded-xl bg-slate-50">
                      {employees.map((emp) => (
                        <label
                          key={emp.id}
                          className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white text-text-secondary hover:text-text-primary cursor-pointer text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={selectedUserIds.includes(emp.id)}
                            onChange={() => toggleUserAssignment(emp.id, false)}
                            className="rounded border-border text-primary focus:ring-primary"
                          />
                          <span className="font-medium text-text-primary">{emp.name}</span>
                          <span className="text-xs text-text-secondary min-w-0 truncate">
                            {emp.role === "ADMIN" ? "(Admin, sees all projects)" : `(${emp.email})`}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-3">
                  <button
                    type="button"
                    onClick={fromProjects ? () => backToNewProject() : handleCloseCreateModal}
                    className="btn-ghost btn-text"
                  >
                    {fromProjects ? "Back to New Project" : "Cancel"}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover btn-text text-white shadow-sm cursor-pointer disabled:opacity-50 transition flex items-center gap-2"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{submitting ? "Saving..." : "Create Client & Generate Portal"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Client Modal */}
      {editingClient && (
        <div
          className="modal-backdrop"
          {...closeOnBackdropClick(() => {
            if (!updating) handleCloseEditModal();
          })}
        >
          <div
            className="w-full max-w-lg bg-white border border-border rounded-card p-6 sm:p-8 shadow-xl space-y-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="section-heading text-text-primary flex items-center gap-2">
                <Pencil className="w-5 h-5 text-primary" />
                <span>Edit Client</span>
              </h3>
              <button
                type="button"
                onClick={handleCloseEditModal}
                className="text-text-secondary hover:text-text-primary p-1 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateClient} className="space-y-4">
              {updateError && (
                <div className="alert-error helper-text">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{updateError}</span>
                </div>
              )}

              <div>
                <label className="block label-text text-text-primary font-medium mb-1.5">
                  Client Contact Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="e.g. Rachel Adams"
                  className="form-input body-text"
                />
              </div>

              <div>
                <label className="block label-text text-text-primary font-medium mb-1.5">
                  Company Name
                </label>
                <input
                  type="text"
                  value={editCompany}
                  onChange={(e) => setEditCompany(e.target.value)}
                  placeholder="e.g. Horizon Labs"
                  className="form-input body-text"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block label-text text-text-primary font-medium mb-1.5">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="rachel@horizon.com"
                    className="form-input body-text"
                  />
                </div>
                <div>
                  <label className="block label-text text-text-primary font-medium mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+1-555-0199"
                    className="form-input body-text"
                  />
                </div>
              </div>

              <div>
                <label className="block label-text text-text-primary font-medium mb-1.5">
                  Notes
                </label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Key requirements, retainer details, or contact preferences"
                  className="form-input body-text"
                />
              </div>

              <div>
                <label className="block label-text text-text-primary font-medium mb-1.5">
                  Client Chat Link
                </label>
                <input
                  type="url"
                  value={editChatLink}
                  onChange={(e) => setEditChatLink(e.target.value)}
                  placeholder="e.g. https://chat.clientdomain.com or Slack/Discord channel link"
                  className="form-input body-text"
                />
              </div>

              {employees.length > 0 && (
                <div>
                  <label className="block label-text text-text-primary font-medium mb-1.5">
                    Assigned Team Members & Projects
                  </label>
                  <p className="helper-text text-text-secondary mb-2">
                    Tick an employee, then choose which projects they can work on.
                  </p>
                  <div className="space-y-1.5 max-h-64 overflow-y-auto p-2 border border-border rounded-xl bg-slate-50">
                    {employees.map((emp) => (
                      <div key={emp.id}>
                        <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white text-text-secondary hover:text-text-primary cursor-pointer text-sm">
                          <input
                            type="checkbox"
                            checked={editUserIds.includes(emp.id)}
                            onChange={() => toggleUserAssignment(emp.id, true)}
                            className="rounded border-border text-primary focus:ring-primary"
                          />
                          <span className="font-medium text-text-primary">{emp.name}</span>
                          <span className="text-xs text-text-secondary min-w-0 truncate">
                            {emp.role === "ADMIN" ? "(Admin, sees all projects)" : `(${emp.email})`}
                          </span>
                        </label>
                        {editUserIds.includes(emp.id) && emp.role !== "ADMIN" && (
                          <ProjectAccessPicker
                            label={`Projects for ${emp.name}`}
                            projects={editingClient.projects || []}
                            value={editAccess[emp.id] || ALL_PROJECTS}
                            onChange={(value) => setEditAccess((prev) => ({ ...prev, [emp.id]: value }))}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-3">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      const toDel = editingClient;
                      setEditingClient(null);
                      setClientToDelete(toDel);
                      setDeleteError(null);
                    }}
                    className="px-3.5 py-2 rounded-xl text-error hover:bg-red-50 border border-transparent hover:border-red-200 btn-text transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Delete Client</span>
                  </button>
                )}
                <div className="flex items-center gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={handleCloseEditModal}
                    className="btn-ghost btn-text"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updating}
                    className="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover btn-text text-white shadow-sm cursor-pointer disabled:opacity-50 transition flex items-center gap-2"
                  >
                    {updating && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{updating ? "Saving Changes..." : "Save Changes"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Client Confirmation Modal */}
      {clientToDelete && (
        <div
          className="modal-backdrop"
          {...closeOnBackdropClick(() => {
            if (!deleting) setClientToDelete(null);
          })}
        >
          <div
            className="w-full max-w-md bg-white border border-border rounded-card p-6 sm:p-8 shadow-xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-error">
              <div className="p-3 bg-red-50 border border-red-200 rounded-full">
                <AlertTriangle className="w-6 h-6 text-error" />
              </div>
              <div>
                <h3 className="section-heading text-text-primary">Delete Client</h3>
                <p className="helper-text text-text-secondary">This action cannot be undone.</p>
              </div>
            </div>

            <p className="body-text text-text-secondary">
              Are you sure you want to permanently delete{" "}
              <strong className="text-text-primary">{clientToDelete.name}</strong>
              {clientToDelete.company ? ` (${clientToDelete.company})` : ""}? All associated
              projects, status updates, invoices, and portal access will be permanently removed.
            </p>

            {deleteError && (
              <div className="alert-error helper-text">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setClientToDelete(null)}
                disabled={deleting}
                className="btn-ghost btn-text"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteClient}
                disabled={deleting}
                className="px-4 py-2.5 rounded-xl bg-error hover:bg-red-700 btn-text text-white shadow-sm cursor-pointer disabled:opacity-50 transition flex items-center gap-2"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{deleting ? "Deleting..." : "Delete Client"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
