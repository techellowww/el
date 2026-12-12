'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { closeOnBackdropClick } from '@/lib/modalBackdrop';

/**
 * Change the title and content of a draft proposal before it is sent.
 * The server keeps sent versions locked; a draft is updated in place.
 */
export function EditProposalModal({
  proposalId,
  onClose,
  onSaved,
}: {
  proposalId: string;
  onClose: () => void;
  onSaved: (title: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/proposals/${proposalId}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) throw new Error(data?.error || 'Could not load the proposal.');
        const p = data.proposal;
        const current = (p.versions || []).find((v: any) => v.versionNumber === p.currentVersionNumber) || p.versions?.[0];
        setTitle(p.title || '');
        setContentHtml(current?.contentHtml || '');
      })
      .catch((err) => !cancelled && setError(err.message || 'Could not load the proposal.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [proposalId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    if (!contentHtml.trim()) {
      setError('Proposal content is required.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/proposals/${proposalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), contentHtml }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not save the proposal.');
        return;
      }
      onSaved(data?.proposal?.title || title.trim());
    } catch {
      setError('Could not save the proposal. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 bg-white border border-border rounded-xl text-sm text-text-primary focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit proposal"
      {...closeOnBackdropClick(() => {
        if (!saving) onClose();
      })}
    >
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-2xl border border-border w-full max-w-2xl p-5 sm:p-6 space-y-4 max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between shrink-0">
          <h3 className="text-base font-bold text-text-primary">Edit draft proposal</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        {loading ? (
          <div className="py-10 flex justify-center text-text-secondary">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : (
          <div className="space-y-4 overflow-y-auto min-h-0">
            <label className="block text-xs text-text-secondary space-y-1">
              <span>Proposal title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} required />
            </label>
            <label className="block text-xs text-text-secondary space-y-1">
              <span>Proposal content (HTML / rich text)</span>
              <textarea
                value={contentHtml}
                onChange={(e) => setContentHtml(e.target.value)}
                rows={14}
                className={`${inputClass} font-mono text-xs`}
              />
            </label>
            <p className="text-[11px] text-text-secondary">Only drafts can be changed here. After sending, the version is locked for signing.</p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-xs text-error shrink-0">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 shrink-0">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-border text-sm cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || loading}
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
