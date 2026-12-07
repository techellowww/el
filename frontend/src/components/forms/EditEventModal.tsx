'use client';

import React, { useState } from 'react';
import { closeOnBackdropClick } from '@/lib/modalBackdrop';
import { X, Loader2 } from 'lucide-react';

function toLocalDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function toLocalTime(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Change a meeting (Section 8: "Meeting invite — event is created or changed. Includes the .ics file").
 * Saving sends every attendee an updated .ics invite.
 */
export function EditEventModal({
  event,
  onClose,
  onSaved,
}: {
  event: any;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const start = new Date(event.startTime);
  const end = new Date(event.endTime);
  const [title, setTitle] = useState(event.title || '');
  const [description, setDescription] = useState(event.description || '');
  const [startDate, setStartDate] = useState(toLocalDate(start));
  const [startTime, setStartTime] = useState(toLocalTime(start));
  const [endDate, setEndDate] = useState(toLocalDate(end));
  const [endTime, setEndTime] = useState(toLocalTime(end));
  const [locationUrl, setLocationUrl] = useState(event.locationUrl || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const newStart = new Date(`${startDate}T${startTime}:00`);
    const newEnd = new Date(`${endDate}T${endTime}:00`);
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    if (isNaN(newStart.getTime()) || isNaN(newEnd.getTime()) || newEnd <= newStart) {
      setError('End time must be after the start time.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/events/${event.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description,
          startTime: newStart.toISOString(),
          endTime: newEnd.toISOString(),
          locationUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not update the event.');
        return;
      }
      onSaved(
        data?.notified
          ? `Event updated. Updated invites queued for ${data.notified} attendee${data.notified === 1 ? '' : 's'}.`
          : 'Event updated.'
      );
    } catch {
      setError('Could not update the event. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 bg-white border border-border rounded-xl text-sm text-text-primary focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" {...closeOnBackdropClick(() => {
      if (!saving) onClose();
    })}>
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-2xl border border-border w-full max-w-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-text-primary">Edit meeting</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <label className="block text-xs text-text-secondary space-y-1">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} required />
        </label>
        <label className="block text-xs text-text-secondary space-y-1">
          <span>Description</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={inputClass} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-text-secondary space-y-1">
            <span>Start date</span>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} required />
          </label>
          <label className="text-xs text-text-secondary space-y-1">
            <span>Start time</span>
            <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={inputClass} required />
          </label>
          <label className="text-xs text-text-secondary space-y-1">
            <span>End date</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} required />
          </label>
          <label className="text-xs text-text-secondary space-y-1">
            <span>End time</span>
            <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={inputClass} required />
          </label>
        </div>
        <label className="block text-xs text-text-secondary space-y-1">
          <span>Meeting link</span>
          <input value={locationUrl} onChange={(e) => setLocationUrl(e.target.value)} placeholder="https://meet.google.com/..." className={inputClass} />
        </label>
        <p className="text-[11px] text-text-secondary">Attendees receive an updated calendar invite (.ics) by email.</p>
        {error && (
          <p role="alert" className="text-xs text-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-border text-sm cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}
