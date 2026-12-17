"use client";

import React, { useEffect, useState } from "react";
import { closeOnBackdropClick } from "@/lib/modalBackdrop";
import { ListScroll, Pagination, usePagination } from "@/components/ui/Pagination";
import { ListFilters } from "@/components/ui/ListFilters";
import { matchesSearch, todayLocalDate } from "@/lib/utils";
import { EditEventModal } from "@/components/forms/EditEventModal";
import { useAuthStore } from "@/lib/store";
import { TimePicker12h } from "@/components/ui/TimePicker12h";
import {
  endTimeAfter,
  keepEndAfterStart,
  keepStartAhead,
  newMeetingTimes,
  startHasPassed,
  startTimeAfter,
  type MeetingTimes,
} from "@/lib/meetingTimes";
import { cachedFetch, invalidateApiCache } from "@/lib/apiCache";
import { toast } from "@/lib/toast";
import {
  Calendar as CalendarIcon,
  Plus,
  Clock,
  Users,
  Video,
  CheckCircle2,
  Trash2,
  Pencil,
  X,
  Loader2,
  AlertCircle,
  FolderKanban,
} from "lucide-react";
import { SkeletonList } from "@/components/ui/Skeleton";

export default function CalendarPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  // Admins, and employees an admin gave calendar access, can create, edit and delete meetings
  const canManageCalendar = isAdmin || Boolean((user as any)?.canManageCalendar);

  const [events, setEvents] = useState<any[]>([]);
  const [showPast, setShowPast] = useState(false);
  const [editingEvent, setEditingEvent] = useState<any | null>(null);
  const [clients, setClients] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // New Event Modal
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [startTime, setStartTime] = useState("10:00");
  const [endDate, setEndDate] = useState("");
  // The end date follows the start date until the person picks one; only a picked end date limits the start
  const [endDatePicked, setEndDatePicked] = useState(false);
  const [endTime, setEndTime] = useState("11:00");
  // Until the person picks an end time, it stays one hour after the start
  const [endTimePicked, setEndTimePicked] = useState(false);
  const times: MeetingTimes = { startDate, startTime, endDate, endTime };
  const applyTimes = (change: Partial<MeetingTimes>) => {
    const next = keepEndAfterStart({ ...times, ...change });
    setStartDate(next.startDate);
    setStartTime(next.startTime);
    setEndDate(next.endDate);
    setEndTime(next.endTime);
  };
  const changeStart = (change: Partial<MeetingTimes>) => {
    const next = keepStartAhead({ ...times, ...change });
    if (!endDatePicked || !next.endDate) next.endDate = next.startDate;
    // An end equal to the start is always replaced by one hour later
    if (!endTimePicked && next.endDate === next.startDate) next.endTime = next.startTime;
    applyTimes(next);
  };
  const [locationUrl, setLocationUrl] = useState("");
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");

  // Attendees
  const [inviteClient, setInviteClient] = useState(true);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [guestEmails, setGuestEmails] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [clientFilter, setClientFilter] = useState("ALL");
  // The meeting just created: its page is opened and its card is outlined for a few seconds
  const [newEventId, setNewEventId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const resetForm = () => {
    const initial = newMeetingTimes();
    setTitle("");
    setDescription("");
    setStartDate(initial.startDate);
    setStartTime(initial.startTime);
    setEndDate(initial.endDate);
    setEndDatePicked(false);
    setEndTime(initial.endTime);
    setEndTimePicked(false);
    setLocationUrl("");
    setClientId("");
    setProjectId("");
    setInviteClient(true);
    setSelectedEmployeeIds([]);
    setGuestEmails("");
    setErrorMsg(null);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    resetForm();
  };

  const fetchEvents = async (forceRefresh = false) => {
    try {
      const data = await cachedFetch<{ events: any[] }>("/api/events", { forceRefresh });
      setEvents(data.events || []);
    } catch (err) {
      console.error("Failed to load events:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMetadata = async (forceRefresh = false) => {
    try {
      const [cData, pData, eData] = await Promise.all([
        cachedFetch<{ clients: any[] }>("/api/clients", { forceRefresh }),
        cachedFetch<{ projects: any[] }>("/api/projects", { forceRefresh }),
        cachedFetch<{ employees: any[] }>("/api/employees", { forceRefresh }),
      ]);
      setClients(cData.clients || []);
      setProjects(pData.projects || []);
      setEmployees(eData.employees || []);
    } catch (err) {
      console.error("Failed to load metadata:", err);
    }
  };

  useEffect(() => {
    fetchEvents();
    fetchMetadata();
  }, []);

  const handleClientChange = (selectedClientId: string) => {
    setClientId(selectedClientId);
    if (projectId) {
      const currentProj = projects.find((p) => p.id === projectId);
      if (currentProj && currentProj.clientId !== selectedClientId) {
        setProjectId("");
      }
    }
  };

  const handleProjectChange = (selectedProjId: string) => {
    setProjectId(selectedProjId);
    if (!selectedProjId) return;

    const proj = projects.find((p) => p.id === selectedProjId);
    if (proj) {
      if (proj.clientId) {
        setClientId(proj.clientId);
      }
      // Automatically identify and select users assigned to that project
      const assignedIds = (proj.client?.assignments || [])
        .map((a: any) => a.userId || a.user?.id)
        .filter(Boolean);

      if (assignedIds.length > 0) {
        setSelectedEmployeeIds((prev) => Array.from(new Set([...prev, ...assignedIds])));
      }
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startDate || !endDate) {
      setErrorMsg("Title, start date, and end date are required.");
      return;
    }

    // Requirement: Assigned user / employee creates meeting -> Project is required
    if (!isAdmin && !projectId) {
      setErrorMsg("Project selection is mandatory when creating a meeting.");
      return;
    }

    if (`${endDate}T${endTime}` <= `${startDate}T${startTime}`) {
      setErrorMsg("The end time must be after the start time.");
      return;
    }
    if (startHasPassed(new Date(`${startDate}T${startTime}:00`))) {
      setErrorMsg("This start time has already passed. Choose a later time.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const startIso = new Date(`${startDate}T${startTime}:00`).toISOString();
      const endIso = new Date(`${endDate}T${endTime}:00`).toISOString();

      // Build attendees list only for selected participants
      const attendees: any[] = [];
      const seenEmails = new Set<string>();

      // Add selected client (email retrieved from Client module)
      if (clientId && inviteClient) {
        const client = clients.find((c) => c.id === clientId);
        if (client) {
          const normEmail = client.email ? client.email.trim().toLowerCase() : "";
          if (normEmail) seenEmails.add(normEmail);
          attendees.push({
            clientId: client.id,
            email: normEmail || undefined,
            name: client.name,
            isClient: true,
          });
        }
      }

      // Add selected employees (email retrieved from Employee module)
      for (const empId of selectedEmployeeIds) {
        const emp = employees.find((e) => e.id === empId);
        if (emp) {
          const normEmail = emp.email ? emp.email.trim().toLowerCase() : "";
          if (!normEmail || !seenEmails.has(normEmail)) {
            if (normEmail) seenEmails.add(normEmail);
            attendees.push({
              userId: emp.id,
              email: normEmail || undefined,
              name: emp.name,
              isClient: false,
            });
          }
        }
      }

      // Add additional guest emails if provided
      if (guestEmails.trim()) {
        const extraEmails = guestEmails
          .split(/[,;\s]+/)
          .map((e) => e.trim().toLowerCase())
          .filter((e) => e && e.includes("@"));

        for (const extraEmail of extraEmails) {
          if (!seenEmails.has(extraEmail)) {
            seenEmails.add(extraEmail);
            attendees.push({
              email: extraEmail,
              name: extraEmail.split("@")[0],
              isClient: false,
            });
          }
        }
      }

      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          startTime: startIso,
          endTime: endIso,
          locationUrl: locationUrl.trim() || undefined,
          clientId: clientId || undefined,
          projectId: projectId || undefined,
          attendees,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create event");

      const sentCount = data.invitationResults?.sent?.length || 0;
      const failedCount = data.invitationResults?.failed?.length || 0;

      handleCloseModal();
      if (failedCount > 0 && sentCount === 0) {
        const firstErr = data.invitationResults.failed[0]?.error || "Delivery failed";
        toast.error(`Meeting scheduled, but invitation emails failed: ${firstErr}`);
      } else if (failedCount > 0) {
        setSuccessMsg(`Meeting scheduled! Sent to ${sentCount} attendee(s), ${failedCount} failed.`);
        setTimeout(() => setSuccessMsg(null), 5000);
      } else if (sentCount > 0) {
        setSuccessMsg(`Meeting scheduled & invitation emails sent to ${sentCount} attendee(s)!`);
        setTimeout(() => setSuccessMsg(null), 4000);
      } else {
        setSuccessMsg("Event scheduled successfully!");
        setTimeout(() => setSuccessMsg(null), 4000);
      }
      // Bring the new meeting into view, whatever list, search or page was open
      setShowPast(false);
      setSearchQuery("");
      setClientFilter("ALL");
      setNewEventId(data.event?.id || null);
      invalidateApiCache();
      fetchEvents(true);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to schedule event");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (!confirm("Delete this event? Attendees of an upcoming event receive a cancellation email.")) return;
    try {
      const res = await fetch(`/api/events/${id}`, { method: "DELETE" });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data?.notified) {
          setSuccessMsg(`Event removed. Cancellation sent to ${data.notified} attendee${data.notified === 1 ? "" : "s"}.`);
        }
        invalidateApiCache();
        fetchEvents(true);
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error || "Could not delete the event.");
      }
    } catch (err) {
      console.error("Delete event error:", err);
      toast.error("Could not delete the event. Check your connection and try again.");
    }
  };

  // An event is upcoming until it ends. Upcoming: soonest first. Past: most recent first.
  const nowMs = Date.now();
  const upcomingEvents = events
    .filter((e) => new Date(e.endTime).getTime() >= nowMs)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  const pastEvents = events
    .filter((e) => new Date(e.endTime).getTime() < nowMs)
    .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

  const listedEvents = showPast ? pastEvents : upcomingEvents;
  const filteredEvents = listedEvents.filter(
    (e) =>
      (clientFilter === "ALL" || e.clientId === clientFilter) &&
      matchesSearch(searchQuery, e.title, e.description, e.client?.name, e.project?.name)
  );
  const pager = usePagination(filteredEvents, 10, `${showPast}|${searchQuery}|${clientFilter}`);
  const newEventIndex = newEventId ? filteredEvents.findIndex((e) => e.id === newEventId) : -1;
  useEffect(() => {
    if (newEventIndex < 0) return;
    pager.setPage(Math.floor(newEventIndex / 10) + 1);
    const timer = setTimeout(() => setNewEventId(null), 5000);
    return () => clearTimeout(timer);
    // Only when the meeting appears: the pager is a new object on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newEventIndex]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {editingEvent && (
        <EditEventModal
          event={editingEvent}
          onClose={() => setEditingEvent(null)}
          onSaved={(message) => {
            setEditingEvent(null);
            setSuccessMsg(message);
            invalidateApiCache();
            fetchEvents(true);
          }}
        />
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary tracking-tight">Calendar</h1>
          <p className="text-sm text-text-secondary mt-0.5">
            {canManageCalendar
              ? "Manage agency meetings, client reviews, and deadlines. Automatically sends .ics calendar invites to attendees."
              : "Meetings for your projects and clients. Ask an admin for calendar access to create meetings."}
          </p>
        </div>
        {canManageCalendar && (
        <button
          onClick={() => {
            resetForm();
            setShowModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold shadow-sm transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Meeting / Event</span>
        </button>
        )}
      </div>

      {successMsg && (
        <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <ListFilters
        search={searchQuery}
        onSearch={setSearchQuery}
        placeholder="Search by title, client or project..."
        selects={[
          {
            label: "Filter by client",
            value: clientFilter,
            onChange: setClientFilter,
            allLabel: "All clients",
            options: clients.map((c) => ({ value: c.id, label: c.name })),
          },
        ]}
      />

      {/* Events Agenda & Schedule List */}
      {loading ? (
        <SkeletonList count={5} label="Loading calendar events" />
      ) : (
        <div className="space-y-4">
          {/* Upcoming = not finished yet, soonest first. Past events are listed separately, most recent first. */}
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              {showPast
                ? `Past Meetings & Deadlines (${pastEvents.length})`
                : `Upcoming Meetings & Deadlines (${upcomingEvents.length})`}
            </h2>
            {(pastEvents.length > 0 || showPast) && (
              <button
                type="button"
                onClick={() => setShowPast((v) => !v)}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                {showPast ? `Show upcoming (${upcomingEvents.length})` : `Show past (${pastEvents.length})`}
              </button>
            )}
          </div>
          {listedEvents.length > 0 && filteredEvents.length === 0 && (
            <div className="p-12 text-center bg-white rounded-card border border-border body-text text-text-secondary">
              No events match your search or filter.
            </div>
          )}
          {listedEvents.length === 0 && (
            <div className="p-12 text-center bg-white rounded-card border border-border text-text-secondary">
              <CalendarIcon className="w-10 h-10 mx-auto text-slate-400 mb-2" />
              <p className="text-base font-semibold text-text-primary">{showPast ? "No past events" : "No upcoming events"}</p>
              <p className="text-xs text-text-secondary mt-1">Schedule a meeting or deadline to dispatch .ics calendar invites.</p>
            </div>
          )}
          <ListScroll pager={pager} className="-mx-1 p-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pager.pageItems.map((event) => {
              const start = new Date(event.startTime);
              const end = new Date(event.endTime);
              const isPast = end < new Date();
              // Only an Admin or the person who created the event can change or remove it (same rule as the API)
              const canManage = isAdmin || (canManageCalendar && event.createdById === user?.id);

              return (
                <div
                  key={event.id}
                  className={`p-5 rounded-2xl bg-white border border-border shadow-xs space-y-3 relative overflow-hidden transition ${event.id === newEventId ? "ring-2 ring-primary" : ""} ${
                    isPast ? "opacity-75" : "hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        {event.client?.name || "Agency Internal"}
                      </span>
                      <h3 className="text-base font-bold text-text-primary pt-0.5">{event.title}</h3>
                      {event.project && (
                        <p className="text-xs text-text-secondary flex items-center gap-1">
                          <FolderKanban className="w-3.5 h-3.5 text-primary" />
                          <span>{event.project.name}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                    {!isPast && canManage && (
                      <button
                        onClick={() => setEditingEvent(event)}
                        className="p-1.5 text-slate-400 hover:text-primary rounded-lg hover:bg-slate-50 transition cursor-pointer"
                        title="Edit event"
                        aria-label="Edit event"
                        data-testid={`edit-event-${event.id}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    {canManage && (
                    <button
                      onClick={() => handleDeleteEvent(event.id)}
                      className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-slate-50 transition cursor-pointer"
                      title="Remove event"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    )}
                    </div>
                  </div>

                  {event.description && <p className="text-xs text-slate-600 leading-relaxed">{event.description}</p>}

                  <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
                    <div className="flex items-center gap-1.5 font-medium text-slate-800">
                      <Clock className="w-3.5 h-3.5 text-primary" />
                      <span>
                        {start.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} •{" "}
                        {start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })} -{" "}
                        {start.toDateString() !== end.toDateString() && `${end.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} • `}
                        {end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })}
                      </span>
                    </div>

                    {event.locationUrl && (
                      <a
                        href={event.locationUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline font-semibold"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>Join Meeting</span>
                      </a>
                    )}
                  </div>

                  {/* Attendees Chips */}
                  {event.attendees && event.attendees.length > 0 && (
                    <div className="pt-2 border-t border-border/60 flex items-center gap-1.5 flex-wrap">
                      <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {event.attendees.map((att: any) => (
                        <span
                          key={att.id}
                          className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                            att.isClient
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {att.name || att.email}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </ListScroll>
          <Pagination pager={pager} label="events" />
        </div>
      )}

      {/* New Event Modal */}
      {showModal && canManageCalendar && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 md:p-6 overflow-y-auto"
          {...closeOnBackdropClick(() => handleCloseModal())}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-xl space-y-4 my-auto max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3 shrink-0">
              <h3 className="text-base sm:text-lg font-bold text-text-primary">Schedule Meeting / Event</h3>
              <button
                type="button"
                onClick={handleCloseModal}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer rounded-lg hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2 shrink-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateEvent} className="space-y-3.5 overflow-y-auto flex-1 pr-1">
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Title *</label>
                <input
                  type="text"
                  placeholder="e.g. Discovery Call / Sprint Demo / Final Handover"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-border text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">Client</label>
                  <select
                    value={clientId}
                    onChange={(e) => handleClientChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-white text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">None / Internal Agency Event</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.company ? `(${c.company})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">
                    Project {!isAdmin && <span className="text-red-500 font-bold">*</span>}
                  </label>
                  <select
                    value={projectId}
                    onChange={(e) => handleProjectChange(e.target.value)}
                    required={!isAdmin}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-white text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">{isAdmin ? "None / General Meeting" : "Select Project (Required)"}</option>
                    {projects
                      .filter((p) => !clientId || p.clientId === clientId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">Start Date & Time *</label>
                  <input
                    type="date"
                    data-testid="event-start-date"
                    value={startDate}
                    min={todayLocalDate()}
                    max={(endDatePicked && endDate) || undefined}
                    onChange={(e) => changeStart({ startDate: e.target.value })}
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker();
                      } catch {}
                    }}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-border text-xs text-text-primary mb-2 focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                  />
                  <div className="flex items-center">
                    <TimePicker12h
                      value={startTime}
                      onChange={(startTime) => changeStart({ startTime })}
                      after={startTimeAfter(times)}
                      id="event-start-time"
                      size="sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">End Date & Time *</label>
                  <input
                    type="date"
                    data-testid="event-end-date"
                    value={endDate}
                    min={startDate || todayLocalDate()}
                    onChange={(e) => {
                      applyTimes({ endDate: e.target.value });
                      setEndDatePicked(Boolean(e.target.value));
                    }}
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker();
                      } catch {}
                    }}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-border text-xs text-text-primary mb-2 focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                  />
                  <div className="flex items-center">
                    <TimePicker12h
                      value={endTime}
                      onChange={(value) => {
                        setEndTime(value);
                        setEndTimePicked(true);
                      }}
                      after={endTimeAfter(times)}
                      id="event-end-time"
                      size="sm"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Meeting URL / Location</label>
                <input
                  type="text"
                  placeholder="e.g. Google Meet, Zoom, or Office Address"
                  value={locationUrl}
                  onChange={(e) => setLocationUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Agenda and notes..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              {/* Meeting Attendees */}
              <div className="p-3 rounded-xl bg-slate-50 border border-border space-y-2">
                <span className="text-xs font-bold text-text-primary block">Meeting Attendees</span>
                {clientId && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inviteClient}
                      onChange={(e) => setInviteClient(e.target.checked)}
                      className="rounded border-slate-300 text-primary"
                    />
                    <span>Include Client</span>
                  </label>
                )}

                {employees.length > 0 && (
                  <div className="pt-1 space-y-1.5">
                    <span className="text-[11px] font-semibold text-slate-500 block">Team Members:</span>
                    <div className="flex flex-wrap gap-2 max-h-36 sm:max-h-48 overflow-y-auto pr-1">
                      {employees.map((emp) => (
                        <label
                          key={emp.id}
                          className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer bg-white sm:bg-slate-100/70 hover:bg-slate-100 px-2.5 py-1 rounded-lg border border-border/80 transition"
                        >
                          <input
                            type="checkbox"
                            checked={selectedEmployeeIds.includes(emp.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedEmployeeIds((prev) => [...prev, emp.id]);
                              } else {
                                setSelectedEmployeeIds((prev) => prev.filter((id) => id !== emp.id));
                              }
                            }}
                            className="rounded border-slate-300 text-primary"
                          />
                          <span className="truncate max-w-[180px] sm:max-w-none">{emp.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-border/60">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Additional Guest Emails (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. partner@client.com, colleague@ellowww.com"
                    value={guestEmails}
                    onChange={(e) => setGuestEmails(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-border bg-white text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                  <p className="text-[10px] text-text-secondary mt-1">
                    Separate multiple emails with commas. Each guest will receive a branded ClientHub email invite.
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-3 border-t border-border shrink-0">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-border text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-center transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Schedule & Send Invites</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

