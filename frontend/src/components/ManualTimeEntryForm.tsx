'use client';

import React, { useState } from 'react';
import { Plus, ChevronDown, ChevronUp } from 'lucide-react';
import { invalidateTimeState } from '@/lib/store';

function localDateString(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * "Add time by hand" (Section 4: Time Sheet). Posts a MANUAL entry; the server checks the project,
 * client access, future times, overlaps and the 24-hours-per-day limit.
 */
export function ManualTimeEntryForm({ projects, onSaved }: { projects: any[]; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [date, setDate] = useState(() => localDateString(new Date()));
  const [startTime, setStartTime] = useState('09:00');
  const [hours, setHours] = useState('1');
  const [minutes, setMinutes] = useState('0');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const selected = projectId || projects[0]?.id || '';
    if (!selected) {
      setError('Please choose a project.');
      return;
    }
    let targetProjectId = selected;
    let finalDesc = description.trim();
    if (selected.includes('::')) {
      const parts = selected.split('::');
      targetProjectId = parts[0];
      const subName = parts[2] || parts[1];
      finalDesc = finalDesc ? `[${subName}] ${finalDesc}` : `[${subName}]`;
    }

    const h = parseInt(hours || '0', 10);
    const m = parseInt(minutes || '0', 10);
    if (isNaN(h) || isNaN(m) || h < 0 || m < 0 || m > 59) {
      setError('Enter a valid duration.');
      return;
    }
    const durationSeconds = h * 3600 + m * 60;
    if (durationSeconds <= 0) {
      setError('Duration must be more than zero.');
      return;
    }
    if (durationSeconds > 24 * 3600) {
      setError('A single entry cannot be longer than 24 hours.');
      return;
    }
    // Local date + time entered by the user, sent as a UTC instant
    const start = new Date(`${date}T${startTime || '00:00'}:00`);
    if (isNaN(start.getTime())) {
      setError('Enter a valid date and start time.');
      return;
    }

    setSaving(true);
    try {
      invalidateTimeState();
      const res = await fetch('/api/time', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'MANUAL',
          projectId: targetProjectId,
          description: finalDesc || undefined,
          startedAt: start.toISOString(),
          durationSeconds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not save the time entry.');
        return;
      }
      setSuccess('Time entry added.');
      setDescription('');
      onSaved();
    } catch {
      setError('Could not save the time entry. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'px-3 py-2 bg-white border border-border rounded-xl body-text text-text-primary focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary';

  return (
    <div className="rounded-card bg-white border border-border shadow-xs" data-testid="manual-time-entry">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 sm:px-5 py-3 text-left cursor-pointer"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-text-primary">
          <Plus className="w-4 h-4 text-primary" /> Add time manually
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-text-secondary" /> : <ChevronDown className="w-4 h-4 text-text-secondary" />}
      </button>
      {open && (
        <form onSubmit={handleSubmit} className="px-4 sm:px-5 pb-4 space-y-3 border-t border-border pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label className="flex flex-col gap-1 text-xs text-text-secondary lg:col-span-2">
              Project
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className={inputClass}
                data-testid="manual-time-project"
              >
                {projects.length === 0 && <option value="">No projects available</option>}
                {projects.map((p) => {
                  const hasSubs = Array.isArray(p.subProjects) && p.subProjects.length > 0;
                  const clientLabel = p.client?.name ? ` · ${p.client.name}` : '';
                  if (!hasSubs) {
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {clientLabel}
                      </option>
                    );
                  }
                  return (
                    <optgroup key={p.id} label={`${p.name}${clientLabel}`}>
                      <option value={p.id}>{p.name} (General / Main)</option>
                      {p.subProjects.map((sub: any) => (
                        <option key={sub.id} value={`${p.id}::${sub.id}::${sub.name}`}>
                          ↳ {sub.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-text-secondary">
              Date
              <input
                type="date"
                value={date}
                max={localDateString(new Date())}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-text-secondary">
              Start time
              <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={inputClass} required />
            </label>
            <div className="flex flex-col gap-1 text-xs text-text-secondary">
              Duration
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={24}
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  className={`${inputClass} w-16`}
                  aria-label="Hours"
                />
                <span>h</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  className={`${inputClass} w-16`}
                  aria-label="Minutes"
                />
                <span>m</span>
              </div>
            </div>
          </div>
          <input
            type="text"
            placeholder="What did you work on? (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={`${inputClass} w-full`}
          />
          {error && (
            <p role="alert" className="text-xs text-error">
              {error}
            </p>
          )}
          {success && <p className="text-xs text-success">{success}</p>}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || projects.length === 0}
              className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white btn-text shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Add time entry'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
