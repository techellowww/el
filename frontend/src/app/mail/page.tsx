'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { closeOnBackdropClick } from "@/lib/modalBackdrop";
import { ListScroll, Pagination, usePagination } from "@/components/ui/Pagination";
import { ListFilters } from "@/components/ui/ListFilters";
import { formatLocalDate, matchesSearch, todayLocalDate } from "@/lib/utils";
import { useAuthStore } from '@/lib/store';
import { cachedFetch, invalidateApiCache } from '@/lib/apiCache';
import type { CustomReport } from '@/services/reportEngine';
import {
  Mail,
  Send,
  Clock,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Server,
  History,
  Plus,
  X,
  Users,
  Sparkles,
  RefreshCw,
  Check,
  FileText,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Info,
  ExternalLink,
} from 'lucide-react';
import { TimePicker12h } from '@/components/ui/TimePicker12h';
import { Skeleton, SkeletonForm, SkeletonTableRows } from "@/components/ui/Skeleton";

interface AuditLogItem {
  id: string;
  date: string;
  time: string;
  status: 'Success' | 'Failed';
  rawStatus: string;
  recipients: string;
  subject: string;
  type: string;
  error?: string | null;
  sentAt?: string | null;
  createdAt: string;
}

interface GeneratedReport {
  startDate: string;
  endDate: string;
  totalTrackedSeconds: number;
  totalHoursFormatted: string;
  regularSeconds: number;
  regularHoursFormatted?: string;
  outsideHoursSeconds: number;
  outsideHoursFormatted?: string;
  totalEntriesCount: number;
  employeeBreakdown?: CustomReport['employeeBreakdown'];
  dailyBreakdown?: CustomReport['dailyBreakdown'];
}

export default function MailModulePage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'ADMIN';

  // 1. Automatic Report Emails Settings
  const [enabled, setEnabled] = useState(true);
  const [scheduleType, setScheduleType] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');
  const [scheduleTime, setScheduleTime] = useState('18:00');
  const [weeklyDay, setWeeklyDay] = useState('FRI');
  const [monthlyDay, setMonthlyDay] = useState(1);

  // Recipient Email Addresses
  const [recipientList, setRecipientList] = useState<string[]>(['admin@company.com']);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailInputError, setEmailInputError] = useState<string | null>(null);

  // SMTP Configuration
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('ClientHub Notifications <notifications@clienthub.local>');
  const [showSmtpConfig, setShowSmtpConfig] = useState(true);
  const [hasEnvPass, setHasEnvPass] = useState(false);
  const [isTestingSmtp, setIsTestingSmtp] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<{
    success: boolean;
    message: string;
    guidance?: string;
  } | null>(null);

  // 2. Mail Audit List
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditStatus, setAuditStatus] = useState('ALL');
  const filteredLogs = auditLogs.filter(
    (log) =>
      (auditStatus === 'ALL' || log.status === auditStatus) &&
      matchesSearch(auditSearch, log.recipients, log.subject, log.type, log.date)
  );
  const auditPager = usePagination(filteredLogs, 10, `${auditSearch}|${auditStatus}`);
  const [isAuditLoading, setIsAuditLoading] = useState(false);
  const [selectedErrorLog, setSelectedErrorLog] = useState<AuditLogItem | null>(null);

  // 3. Manual Report Generation
  const [manualFromDate, setManualFromDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return formatLocalDate(d);
  });
  const [manualToDate, setManualToDate] = useState(() => todayLocalDate());
  const [dateValidationError, setDateValidationError] = useState<string | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [isSendingManualReport, setIsSendingManualReport] = useState(false);
  const [generatedReport, setGeneratedReport] = useState<GeneratedReport | null>(null);

  // Status & notifications
  const [isLoading, setIsLoading] = useState(true);
  // First load only: until the saved schedule arrives the form shows skeletons, not defaults that could be saved by mistake
  const [mailLoaded, setMailLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSendingNow, setIsSendingNow] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Active delivery failures from transactional notifications
  const [failedAlerts, setFailedAlerts] = useState<any[]>([]);
  const [isRetryingAlerts, setIsRetryingAlerts] = useState<boolean>(false);
  const [isDismissingAlerts, setIsDismissingAlerts] = useState<boolean>(false);

  useEffect(() => {
    loadAll();
  }, []);

  // The preview opens below the settings: bring it into view
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (generatedReport) previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [generatedReport]);

  const parseEmails = (raw: string): string[] => {
    return raw
      .split(/[,;\s\n]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
  };

  const loadAll = async (forceRefresh = false) => {
    setIsLoading(true);
    await Promise.all([loadSettings(forceRefresh), loadAuditLogs(forceRefresh), loadFailedAlerts(forceRefresh)]);
    setIsLoading(false);
    setMailLoaded(true);
  };

  const loadFailedAlerts = async (forceRefresh = false) => {
    try {
      const data = await cachedFetch<{ alerts?: any[] }>('/api/notifications/alerts', { forceRefresh });
      setFailedAlerts(data.alerts || []);
    } catch (err) {
      console.error('Failed to load failed alerts:', err);
    }
  };

  const handleRetryAlerts = async () => {
    setIsRetryingAlerts(true);
    try {
      const res = await fetch('/api/notifications/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retry' }),
      });
      if (res.ok) {
        const data = await res.json();
        setFailedAlerts(data.alerts || []);
        setMessage({
          type: 'success',
          text: `Retried ${data.retriedCount || 0} failed notification(s). Remaining failed: ${(data.alerts || []).length}.`,
        });
        invalidateApiCache();
        loadAuditLogs(true);
      }
    } catch (err) {
      console.error('Failed to retry alerts:', err);
    } finally {
      setIsRetryingAlerts(false);
    }
  };

  const handleDismissAlerts = async () => {
    setIsDismissingAlerts(true);
    try {
      const res = await fetch('/api/notifications/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dismiss' }),
      });
      if (res.ok) {
        setFailedAlerts([]);
        invalidateApiCache();
        setMessage({
          type: 'success',
          text: 'Failed notification delivery alerts have been dismissed.',
        });
      }
    } catch (err) {
      console.error('Failed to dismiss alerts:', err);
    } finally {
      setIsDismissingAlerts(false);
    }
  };

  const loadSettings = async (forceRefresh = false) => {
    try {
      const data = await cachedFetch<{ envDefaults?: any; settings?: any; setting?: any }>('/api/mail/settings', { forceRefresh });
      if (data.envDefaults) {
        setHasEnvPass(Boolean(data.envDefaults.hasEnvPass));
      }
      const s = data.settings || data.setting;
      if (s) {
        setEnabled(s.enabled ?? true);
        setScheduleType(
          (s.scheduleType as 'DAILY' | 'WEEKLY' | 'MONTHLY') || 'DAILY'
        );
        setScheduleTime(s.scheduleTime || s.dailyTime || '18:00');
        setWeeklyDay(s.weeklyDay || 'FRI');
        setMonthlyDay(s.monthlyDay || 1);

        const rawRecipients: string = s.recipients || 'admin@company.com';
        const parsed = parseEmails(rawRecipients);
        setRecipientList(parsed.length > 0 ? parsed : ['admin@company.com']);

        setSmtpHost(s.smtpHost || data.envDefaults?.smtpHost || 'smtp.gmail.com');
        setSmtpPort(s.smtpPort || data.envDefaults?.smtpPort || 587);
        setSmtpUser(s.smtpUser || data.envDefaults?.smtpUser || '');
        setSmtpPass(s.smtpPass || '');
        setSmtpFrom(s.smtpFrom || data.envDefaults?.smtpFrom || 'ClientHub Notifications <notifications@clienthub.local>');
      }
    } catch (err) {
      console.error('Failed to load mail settings:', err);
    }
  };

  const loadAuditLogs = async (forceRefresh = false) => {
    setIsAuditLoading(true);
    try {
      const data = await cachedFetch<{ logs?: any[] }>('/api/mail/audit', { forceRefresh });
      setAuditLogs(data.logs || []);
    } catch (err) {
      console.error('Failed to load mail audit list:', err);
    } finally {
      setIsAuditLoading(false);
    }
  };

  const handleAddEmail = (rawText: string) => {
    setEmailInputError(null);
    if (!rawText.trim()) return;

    const extracted = parseEmails(rawText);
    if (extracted.length === 0) {
      setEmailInputError('Please enter a valid email address (e.g. reports@company.com)');
      return;
    }

    setRecipientList((prev) => Array.from(new Set([...prev, ...extracted])));
    setNewEmailInput('');
  };

  const handleRemoveEmail = (emailToRemove: string) => {
    if (recipientList.length <= 1) {
      setEmailInputError('At least one recipient email address must remain configured.');
      return;
    }
    setRecipientList((prev) => prev.filter((e) => e !== emailToRemove));
  };

  // Save Automatic Schedule & SMTP Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      setMessage({ type: 'error', text: 'Administrator privileges are required to modify settings.' });
      return;
    }

    if (recipientList.length === 0) {
      setMessage({ type: 'error', text: 'Please add at least one recipient email address.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    const cleanRecipients = recipientList.join(', ');

    try {
      const res = await fetch('/api/mail/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled,
          scheduleType,
          scheduleTime,
          dailyTime: scheduleTime,
          weeklyTime: scheduleTime,
          monthlyTime: scheduleTime,
          weeklyDay,
          monthlyDay,
          recipients: cleanRecipients,
          smtpHost,
          smtpPort,
          smtpUser,
          smtpPass,
          smtpFrom,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'Failed to update email schedule settings' });
      } else {
        invalidateApiCache();
        setMessage({
          type: 'success',
          text: `Mail settings saved successfully. ${scheduleType} reports configured for ${recipientList.length} recipient(s).`,
        });
      }
    } catch {
      setMessage({ type: 'error', text: 'Network error while saving settings.' });
    } finally {
      setIsSaving(false);
    }
  };

  // Test SMTP Connection
  const handleTestSmtpConnection = async () => {
    setIsTestingSmtp(true);
    setSmtpTestResult(null);

    try {
      const res = await fetch('/api/mail/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: smtpHost,
          port: smtpPort,
          user: smtpUser,
          pass: smtpPass,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSmtpTestResult({
          success: true,
          message: data.message || 'SMTP connection tested and verified successfully!',
        });
      } else {
        setSmtpTestResult({
          success: false,
          message: data.error || 'SMTP authentication failed.',
          guidance: data.guidance,
        });
      }
    } catch {
      setSmtpTestResult({
        success: false,
        message: 'Network error communicating with the SMTP test endpoint.',
      });
    } finally {
      setIsTestingSmtp(false);
    }
  };

  // Send Scheduled Report Now
  const handleSendNow = async () => {
    if (recipientList.length === 0) {
      setMessage({
        type: 'error',
        text: 'Please configure at least one recipient email address first.',
      });
      return;
    }

    setIsSendingNow(true);
    setMessage(null);

    try {
      const res = await fetch('/api/mail/send-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduleType,
          recipients: recipientList,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMessage({
          type: 'success',
          text: `Report (${scheduleType}) successfully sent to ${recipientList.length} recipient(s).`,
        });
        loadAuditLogs();
      } else {
        setMessage({
          type: 'error',
          text: data.error || data.message || 'Failed to send report email.',
        });
        loadAuditLogs();
      }
    } catch {
      setMessage({ type: 'error', text: 'Network error sending report email.' });
    } finally {
      setIsSendingNow(false);
    }
  };

  // Validate and Generate Manual Report
  const validateDateRange = (from: string, to: string): boolean => {
    setDateValidationError(null);
    if (!from || !to) {
      setDateValidationError('Both From Date and To Date are required.');
      return false;
    }
    const fromD = new Date(from);
    const toD = new Date(to);
    if (isNaN(fromD.getTime()) || isNaN(toD.getTime())) {
      setDateValidationError('Invalid date selection.');
      return false;
    }
    if (to > todayLocalDate()) {
      setDateValidationError('To Date cannot be in the future.');
      return false;
    }
    if (toD < fromD) {
      setDateValidationError('To Date must be on or after From Date.');
      return false;
    }
    return true;
  };

  const handleGenerateManualReport = async () => {
    if (!validateDateRange(manualFromDate, manualToDate)) {
      return;
    }

    setIsGeneratingReport(true);
    setMessage(null);
    setGeneratedReport(null);

    try {
      const res = await fetch('/api/mail/generate-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate: manualFromDate,
          endDate: manualToDate,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setGeneratedReport(data.report);
        setMessage({
          type: 'success',
          text: `Report generated for ${manualFromDate} to ${manualToDate}. Total tracked: ${data.report.totalHoursFormatted}.`,
        });
      } else {
        setMessage({
          type: 'error',
          text: data.error || 'Failed to generate report for selected date range.',
        });
      }
    } catch {
      setMessage({ type: 'error', text: 'Network error generating report.' });
    } finally {
      setIsGeneratingReport(false);
    }
  };

  // Send Generated Manual Report via SMTP
  const handleSendManualReport = async () => {
    if (!validateDateRange(manualFromDate, manualToDate)) {
      return;
    }

    if (recipientList.length === 0) {
      setMessage({
        type: 'error',
        text: 'Please configure at least one recipient email address before sending.',
      });
      return;
    }

    setIsSendingManualReport(true);
    setMessage(null);

    try {
      const res = await fetch('/api/mail/send-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate: manualFromDate,
          endDate: manualToDate,
          recipients: recipientList,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMessage({
          type: 'success',
          text: `Manual report successfully dispatched via SMTP to ${recipientList.length} recipient(s): ${recipientList.join(', ')}`,
        });
        loadAuditLogs();
      } else {
        setMessage({
          type: 'error',
          text: data.message || data.error || 'Failed to dispatch manual report via SMTP.',
        });
        loadAuditLogs();
      }
    } catch {
      setMessage({ type: 'error', text: 'Network error dispatching manual report.' });
    } finally {
      setIsSendingManualReport(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Module Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shadow-xs">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="page-heading text-text-primary">Mail</h1>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20">
                Reports &amp; Automation
              </span>
            </div>
            <p className="helper-text text-text-secondary mt-0.5">
              Configure scheduled email reporting, manage recipients, generate manual reports, and review mail delivery audit logs.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            id="refresh-mail-data-btn"
            data-testid="refresh-mail-data-btn"
            onClick={() => loadAll(true)}
            disabled={isLoading || isAuditLoading}
            className="px-3 py-2 rounded-xl bg-white border border-border hover:bg-slate-50 text-text-secondary hover:text-text-primary text-xs font-semibold flex items-center gap-2 transition shadow-xs cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading || isAuditLoading ? 'animate-spin text-primary' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Active Failed Notifications Alert Banner */}
      {failedAlerts.length > 0 && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex flex-col md:flex-row md:items-center justify-between gap-3 animate-in fade-in shadow-xs">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold flex items-center gap-2 flex-wrap">
                <span>Email Delivery Alert:</span>
                <span className="font-normal">
                  {failedAlerts.length} notification{failedAlerts.length === 1 ? '' : 's'} failed after 3 automatic retries.
                </span>
              </div>
              <span className="text-red-700 block mt-0.5 font-mono text-[11px] break-all">
                Latest error: {failedAlerts[0]?.errorLog || 'SMTP connection/delivery failure'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
            <button
              type="button"
              onClick={handleRetryAlerts}
              disabled={isRetryingAlerts || isDismissingAlerts}
              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shadow-2xs"
              title="Re-queue and retry failed notifications"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRetryingAlerts ? 'animate-spin' : ''}`} />
              <span>{isRetryingAlerts ? 'Retrying...' : 'Retry Deliveries'}</span>
            </button>
            <button
              type="button"
              onClick={handleDismissAlerts}
              disabled={isRetryingAlerts || isDismissingAlerts}
              className="px-3 py-1.5 rounded-lg bg-white border border-red-300 hover:bg-red-50 text-red-800 font-semibold text-xs transition cursor-pointer disabled:opacity-50 shadow-2xs"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Global Feedback Banner */}
      {message && (
        <div
          id="mail-feedback-banner"
          data-testid="mail-feedback-banner"
          className={`p-4 rounded-xl flex items-start gap-3 border animate-in slide-in-from-top-2 duration-200 ${
            message.type === 'success'
              ? 'bg-green-50 border-green-200 text-success'
              : 'bg-red-50 border-red-200 text-error'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 text-xs font-medium">{message.text}</div>
          <button
            onClick={() => setMessage(null)}
            className="text-text-secondary hover:text-text-primary transition p-0.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2-column settings, then full-width report and log. Cards keep their own height, so one growing never stretches another */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Automatic Report Emails & Recipients */}
        <div className="lg:col-span-7 min-w-0">
          <div className="bg-white border border-border rounded-card p-6 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="section-heading text-text-primary">Automatic Report Emails</h2>
                  <p className="helper-text text-text-secondary">
                    Configure automated delivery schedule and manage recipient email addresses.
                  </p>
                </div>
              </div>

              {!mailLoaded ? <Skeleton className="h-6 w-11 rounded-full" /> : (
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  id="auto-email-enabled-toggle"
                  data-testid="auto-email-enabled-toggle"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  disabled={!isAdmin}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
              </label>
              )}
            </div>

            {!mailLoaded ? (
              <div className="pt-5 flex-1"><SkeletonForm fields={5} label="Loading report email settings" /></div>
            ) : (
            <form onSubmit={handleSaveSettings} className="flex-1 flex flex-col justify-between pt-5 space-y-5">
              <div className="space-y-5 flex-1 flex flex-col">
                {/* Schedule Selection: Daily, Weekly, Monthly */}
                <div>
                  <label className="block text-xs font-bold text-text-primary uppercase tracking-wider mb-2">
                    Schedule Selection
                  </label>
                  <p className="helper-text text-text-secondary mb-3">
                    Choose how often reports should be automatically generated and dispatched.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                    {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((type) => {
                      const isSelected = scheduleType === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          id={`schedule-type-${type.toLowerCase()}-btn`}
                          data-testid={`schedule-type-${type.toLowerCase()}-btn`}
                          onClick={() => setScheduleType(type)}
                          disabled={!isAdmin}
                          className={`p-3.5 rounded-xl border text-left transition duration-200 cursor-pointer ${
                            isSelected
                              ? 'bg-primary/5 border-primary text-primary shadow-xs ring-1 ring-primary'
                              : 'bg-white border-border text-text-secondary hover:text-text-primary hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold capitalize">
                              {type.toLowerCase()}
                            </span>
                            {isSelected && <Check className="w-4 h-4 text-primary" />}
                          </div>
                          <p className="text-[11px] text-text-secondary leading-tight">
                            {type === 'DAILY' && 'Every day at scheduled time'}
                            {type === 'WEEKLY' && 'Weekly summary on chosen day'}
                            {type === 'MONTHLY' && 'Monthly digest on chosen date'}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Timing Details based on scheduleType */}
                <div className="p-4 rounded-xl bg-slate-50 border border-border space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <Clock className="w-4 h-4" />
                    <span>Schedule Timing &amp; Trigger Rules</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Time Picker */}
                    <div>
                      <label className="block text-xs font-medium text-text-secondary mb-1.5">
                        Dispatch Time (12h format)
                      </label>
                      <TimePicker12h
                        value={scheduleTime}
                        onChange={setScheduleTime}
                        disabled={!isAdmin}
                        id="schedule-time"
                      />
                    </div>

                    {/* Weekly day picker */}
                    {scheduleType === 'WEEKLY' && (
                      <div>
                        <label className="block text-xs font-medium text-text-secondary mb-1.5">
                          Weekly Day
                        </label>
                        <select
                          id="weekly-day-select"
                          data-testid="weekly-day-select"
                          value={weeklyDay}
                          onChange={(e) => setWeeklyDay(e.target.value)}
                          disabled={!isAdmin}
                          className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-primary shadow-xs transition"
                        >
                          <option value="MON">Monday — Start of Business Week</option>
                          <option value="TUE">Tuesday</option>
                          <option value="WED">Wednesday — Mid-Week Progress</option>
                          <option value="THU">Thursday</option>
                          <option value="FRI">Friday — End of Week (Recommended)</option>
                          <option value="SAT">Saturday</option>
                          <option value="SUN">Sunday</option>
                        </select>
                      </div>
                    )}

                    {/* Monthly day picker */}
                    {scheduleType === 'MONTHLY' && (
                      <div>
                        <label className="block text-xs font-medium text-text-secondary mb-1.5">
                          Day of the Month
                        </label>
                        <select
                          id="monthly-day-select"
                          data-testid="monthly-day-select"
                          value={monthlyDay}
                          onChange={(e) => setMonthlyDay(Number(e.target.value))}
                          disabled={!isAdmin}
                          className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-primary shadow-xs transition"
                        >
                          {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                            <option key={d} value={d}>
                              {d === 1
                                ? '1st of month (Start of Billing Cycle)'
                                : d === 2
                                ? '2nd of month'
                                : d === 3
                                ? '3rd of month'
                                : d === 15
                                ? '15th of month (Mid-Month Review)'
                                : d === 28
                                ? '28th of month (Month-End Close)'
                                : `${d}th of month`}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="text-[11px] text-text-secondary bg-white p-2.5 rounded-lg border border-border flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>
                      Deduplication key prevents multiple duplicate deliveries within the same scheduling cycle.
                    </span>
                  </div>
                </div>

                {/* Recipient Management */}
                <div className="flex-1 flex flex-col space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-text-primary uppercase tracking-wider">
                      Recipient Email Addresses ({recipientList.length})
                    </label>
                    <span className="text-[11px] text-text-secondary">
                      All added recipients receive scheduled reports
                    </span>
                  </div>

                  {isAdmin && (
                    <div className="space-y-1.5">
                      <div className="flex gap-2">
                        <input
                          type="email"
                          id="new-recipient-email-input"
                          data-testid="new-recipient-email-input"
                          value={newEmailInput}
                          onChange={(e) => {
                            setNewEmailInput(e.target.value);
                            setEmailInputError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddEmail(newEmailInput);
                            }
                          }}
                          placeholder="Add recipient (e.g. director@company.com)"
                          className="flex-1 bg-white border border-border rounded-xl px-3.5 py-2 text-xs text-text-primary placeholder:text-slate-400 focus:outline-none focus:border-primary shadow-xs"
                        />
                        <button
                          type="button"
                          id="add-recipient-btn"
                          data-testid="add-recipient-btn"
                          onClick={() => handleAddEmail(newEmailInput)}
                          className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs shrink-0"
                        >
                          <Plus className="w-4 h-4" /> Add
                        </button>
                      </div>

                      {emailInputError && (
                        <p className="text-xs text-error flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" /> {emailInputError}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Recipient Chips Container */}
                  <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-slate-50 border border-border min-h-[64px] max-h-40 overflow-y-auto content-start">
                    {recipientList.length === 0 ? (
                      <p className="text-xs text-text-secondary italic">
                        No recipient emails added. Add at least one email address above.
                      </p>
                    ) : (
                      recipientList.map((email) => (
                        <span
                          key={email}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-text-primary border border-border text-xs font-mono shadow-xs"
                        >
                          <Users className="w-3 h-3 text-primary" />
                          <span>{email}</span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleRemoveEmail(email)}
                              className="text-text-secondary hover:text-error transition ml-0.5 cursor-pointer"
                              title={`Remove ${email}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Save and Send Now Actions */}
              {isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border mt-auto">
                  <button
                    type="button"
                    id="send-scheduled-now-btn"
                    data-testid="send-scheduled-now-btn"
                    onClick={handleSendNow}
                    disabled={isSendingNow || isSaving || recipientList.length === 0}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-text-primary text-xs font-bold flex items-center gap-2 border border-border transition cursor-pointer disabled:opacity-50"
                  >
                    <Send className={`w-3.5 h-3.5 ${isSendingNow ? 'animate-pulse text-primary' : 'text-text-secondary'}`} />
                    <span>{isSendingNow ? 'Dispatching...' : `Send ${scheduleType} Report Now`}</span>
                  </button>

                  <button
                    type="submit"
                    id="save-mail-settings-btn"
                    data-testid="save-mail-settings-btn"
                    disabled={isSaving}
                    className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold flex items-center gap-2 shadow-xs transition cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving Settings...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Save Mail Settings</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </form>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: SMTP Configuration */}
        <div className="lg:col-span-5 min-w-0">
          {/* SMTP Configuration Card (NO PASSWORD VIEW OPTION) */}
          <div className="bg-white border border-border rounded-card p-6 shadow-xs">
            <button
              type="button"
              id="toggle-smtp-config-btn"
              data-testid="toggle-smtp-config-btn"
              onClick={() => setShowSmtpConfig(!showSmtpConfig)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <Server className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="section-heading text-text-primary flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>SMTP Configuration</span>
                    <span className="text-[10px] font-semibold text-text-secondary px-1.5 py-0.5 rounded bg-slate-100 border border-border font-mono">
                      {mailLoaded ? `${smtpHost}:${smtpPort}` : <Skeleton className="inline-block align-middle h-2.5 w-24" />}
                    </span>
                  </h3>
                  <p className="helper-text text-text-secondary">
                    View or update SMTP relay server details and sender envelope.
                  </p>
                </div>
              </div>

              <div className="text-text-secondary p-1">
                {showSmtpConfig ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>

            {showSmtpConfig && !mailLoaded && (
              <div className="mt-4 pt-4 border-t border-border">
                <SkeletonForm fields={5} label="Loading SMTP settings" />
              </div>
            )}
            {showSmtpConfig && mailLoaded && (
              <div className="mt-4 pt-4 border-t border-border space-y-4 animate-in fade-in duration-200">
                {/* Provider Quick Presets */}
                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2 pb-1">
                    <span className="text-[11px] font-semibold text-text-secondary">Quick Presets:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSmtpHost('smtp.gmail.com');
                        setSmtpPort(587);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-text-primary text-[11px] font-medium border border-border transition cursor-pointer"
                    >
                      Gmail (587)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSmtpHost('smtp.zoho.com');
                        setSmtpPort(465);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-text-primary text-[11px] font-medium border border-border transition cursor-pointer"
                    >
                      Zoho Mail (.com 465)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSmtpHost('smtp.zoho.in');
                        setSmtpPort(465);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-text-primary text-[11px] font-medium border border-border transition cursor-pointer"
                    >
                      Zoho Mail (.in 465)
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-text-secondary mb-1">SMTP Host</label>
                    <input
                      type="text"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      disabled={!isAdmin}
                      className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary font-mono focus:outline-none focus:border-primary shadow-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-text-secondary mb-1">SMTP Port</label>
                    <input
                      type="number"
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(Number(e.target.value))}
                      disabled={!isAdmin}
                      className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary font-mono focus:outline-none focus:border-primary shadow-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-text-secondary mb-1">SMTP Username</label>
                    <input
                      type="text"
                      value={smtpUser}
                      onChange={(e) => setSmtpUser(e.target.value)}
                      disabled={!isAdmin}
                      placeholder="user@example.com"
                      className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary font-mono focus:outline-none focus:border-primary shadow-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-text-secondary mb-1">SMTP Password</label>
                    {/* Standard password input with NO view option */}
                    <input
                      type="password"
                      value={smtpPass}
                      onChange={(e) => setSmtpPass(e.target.value)}
                      disabled={!isAdmin}
                      placeholder={hasEnvPass && !smtpPass ? '•••••••••••• (Using .env default)' : '••••••••••••'}
                      className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary font-mono focus:outline-none focus:border-primary shadow-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">From Sender Address</label>
                  <input
                    type="text"
                    value={smtpFrom}
                    onChange={(e) => setSmtpFrom(e.target.value)}
                    disabled={!isAdmin}
                    className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-primary shadow-xs"
                  />
                </div>

                {/* Google & Zoho App Password note */}
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                    <Info className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span>SMTP Authentication &amp; App Passwords:</span>
                  </div>
                  <p className="text-amber-800 text-[11px] leading-relaxed">
                    Personal passwords will fail with error <code className="font-mono bg-amber-100/80 px-1 py-0.5 rounded">535-5.7.8 Authentication Required</code>. Dedicated App Passwords must be used:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                    <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200/80">
                      <strong className="block text-slate-800 mb-0.5">Google / Gmail:</strong>
                      <span className="text-slate-600 block mb-1">Requires 16-character App Password (2-Step Verification must be ON).</span>
                      <a
                        href="https://myaccount.google.com/apppasswords"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline font-semibold"
                      >
                        <span>Generate Google App Password</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200/80">
                      <strong className="block text-slate-800 mb-0.5">Zoho Mail:</strong>
                      <span className="text-slate-600 block mb-1">Host: <code className="font-mono text-[10px]">smtp.zoho.com</code> / Port 465. Requires Zoho Application-Specific Password.</span>
                      <a
                        href="https://accounts.zoho.com"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline font-semibold"
                      >
                        <span>Zoho Accounts &gt; Security</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>

                {/* Test Connection Button & Status */}
                <div className="pt-2 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    id="test-smtp-connection-btn"
                    data-testid="test-smtp-connection-btn"
                    onClick={handleTestSmtpConnection}
                    disabled={isTestingSmtp || !isAdmin}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-text-primary text-xs font-semibold flex items-center gap-2 border border-border transition cursor-pointer self-start disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTestingSmtp ? 'animate-spin text-primary' : 'text-text-secondary'}`} />
                    <span>{isTestingSmtp ? 'Verifying SMTP Server...' : 'Test SMTP Connection'}</span>
                  </button>

                  <span className="text-[11px] text-text-secondary">
                    {hasEnvPass && !smtpPass ? 'Using environment password default' : 'Using form password'}
                  </span>
                </div>

                {/* Test Connection Output */}
                {smtpTestResult && (
                  <div
                    className={`p-3 rounded-xl border text-xs animate-in fade-in duration-200 ${
                      smtpTestResult.success
                        ? 'bg-green-50 border-green-200 text-success'
                        : 'bg-red-50 border-red-200 text-error'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {smtpTestResult.success ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5 overflow-hidden">
                        <p className="font-semibold break-words">{smtpTestResult.message}</p>
                        {smtpTestResult.guidance && (
                          <p className="text-[11px] text-text-secondary pt-0.5">
                            💡 <strong>Tip:</strong> {smtpTestResult.guidance}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Manual Report Generation Card */}
      <div className="bg-white border border-border rounded-card p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-border">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <h2 className="section-heading text-text-primary">Manual Report Generation</h2>
            <p className="helper-text text-text-secondary">
              Select a date range to compile and dispatch an on-demand report.
            </p>
          </div>
        </div>

        {/* Date Range Inputs */}
        <div className="flex flex-col lg:flex-row lg:items-end gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:flex-1">
            <div>
              <label htmlFor="manual-report-from-date" className="block text-xs font-medium text-text-secondary mb-1.5 cursor-pointer">
                From Date
              </label>
              <input
                type="date"
                id="manual-report-from-date"
                data-testid="manual-report-from-date"
                value={manualFromDate}
                max={manualToDate || todayLocalDate()}
                onChange={(e) => {
                  setManualFromDate(e.target.value);
                  setDateValidationError(null);
                }}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker();
                  } catch {}
                }}
                className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-primary shadow-xs cursor-pointer"
              />
            </div>
            <div>
              <label htmlFor="manual-report-to-date" className="block text-xs font-medium text-text-secondary mb-1.5 cursor-pointer">
                To Date
              </label>
              <input
                type="date"
                id="manual-report-to-date"
                data-testid="manual-report-to-date"
                value={manualToDate}
                min={manualFromDate || undefined}
                max={todayLocalDate()}
                onChange={(e) => {
                  setManualToDate(e.target.value);
                  setDateValidationError(null);
                }}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker();
                  } catch {}
                }}
                className="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-primary shadow-xs cursor-pointer"
              />
            </div>
          </div>


          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-2.5 lg:flex-1">
            <button
              type="button"
              id="generate-manual-report-btn"
              data-testid="generate-manual-report-btn"
              onClick={handleGenerateManualReport}
              disabled={isGeneratingReport || isSendingManualReport}
              className="flex-1 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {isGeneratingReport ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Compiling Data...</span>
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5" />
                  <span>Generate Report Preview</span>
                </>
              )}
            </button>

            {isAdmin && (
              <button
                type="button"
                id="send-manual-report-btn"
                data-testid="send-manual-report-btn"
                onClick={handleSendManualReport}
                disabled={isSendingManualReport || isGeneratingReport || recipientList.length === 0}
                className="flex-1 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {isSendingManualReport ? (
                  <>
                    <Send className="w-3.5 h-3.5 animate-pulse" />
                    <span>Sending via SMTP...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send to Recipients</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
        {dateValidationError && (
          <p className="text-xs text-error flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {dateValidationError}
          </p>
        )}
      </div>

      {/* Generated report preview, matching the ClientHub email template */}
      {generatedReport && (
        <div ref={previewRef} className="scroll-mt-24 bg-slate-50 border border-border rounded-card p-4 sm:p-6 shadow-xs space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between gap-3">
            <h2 className="section-heading text-text-primary">Report Preview</h2>
            <button
              type="button"
              onClick={() => setGeneratedReport(null)}
              className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-slate-200 transition cursor-pointer"
              aria-label="Close report preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        <div
          id="generated-report-preview"
          data-testid="generated-report-preview"
          className="max-w-2xl mx-auto rounded-xl bg-white border border-border shadow-xs overflow-hidden"
        >
          {/* Header with Agency Branding (matching email card) */}
          <div className="py-4 px-6 border-b border-slate-100 text-center bg-white">
            {user?.account?.logoUrl ? (
              <img
                src={user.account.logoUrl}
                alt={user.account.name || "Agency"}
                className="max-h-8 max-w-[160px] mx-auto object-contain mb-1"
              />
            ) : (
              <div className="text-base font-extrabold text-[#1e3a8a] tracking-tight">
                {user?.account?.name || "Acme Digital Agency Global"}
              </div>
            )}
            <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest mt-0.5">
              {(user?.account?.name || "Acme Digital Agency Global")} Secure Portal
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            {/* Heading */}
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                Time Report: {generatedReport.startDate} to {generatedReport.endDate}
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Here is the automated summary of tracked time entries for your agency.
              </p>
            </div>

            {/* Summary Box */}
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <p className="text-slate-700">
                <strong>Date Range:</strong> {generatedReport.startDate} to {generatedReport.endDate}
              </p>
              <p className="text-slate-700">
                <strong>Total Tracked:</strong>{" "}
                <span className="font-bold text-slate-900">{generatedReport.totalHoursFormatted}</span> across{" "}
                {generatedReport.totalEntriesCount} recorded entries
              </p>
              <div className="flex items-center gap-3 pt-1 text-[11px] text-slate-500">
                <span>
                  Inside Hours: <strong className="text-emerald-700">{generatedReport.regularHoursFormatted || "0.00 hrs"}</strong>
                </span>
                <span>•</span>
                <span>
                  Outside Hours: <strong className="text-amber-700">{generatedReport.outsideHoursFormatted || "0.00 hrs"}</strong>
                </span>
              </div>
            </div>

            {/* Employee Hours Breakdown */}
            {generatedReport.employeeBreakdown && generatedReport.employeeBreakdown.length > 0 ? (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Employee Hours Breakdown
                </p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {generatedReport.employeeBreakdown.map((emp) => (
                    <div
                      key={emp.userId}
                      className="flex items-center justify-between text-xs py-2 px-3 rounded-lg bg-slate-50/70 border border-slate-200/80"
                    >
                      <div>
                        <span className="font-semibold text-slate-900 block">{emp.name}</span>
                        <span className="text-[10px] text-slate-500 font-mono">{emp.employeeId ? `[${emp.employeeId}]` : emp.email}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-slate-900 font-bold block">{emp.totalHoursFormatted}</span>
                        <span className="text-[10px] text-slate-500">
                          <span className="text-emerald-700">Inside: {emp.regularHoursFormatted}</span> &nbsp;•&nbsp; 
                          <span className="text-amber-700">Outside: {emp.outsideHoursFormatted}</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="pt-2 border-t border-slate-100 text-center text-xs text-slate-500 py-2">
                No employee activity recorded in this date range.
              </div>
            )}

            {/* Sample CTA Button */}
            <div className="pt-2 text-center">
              <Link
                href={`/time-sheet?from=${generatedReport.startDate}&to=${generatedReport.endDate}`}
                data-testid="report-view-timesheet"
                className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-xs transition"
              >
                View Timesheet & Reports &rarr;
              </Link>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Opens the Time Sheet for these dates
              </p>
            </div>

            {/* Footer Note */}
            <div className="pt-3 border-t border-slate-100 text-center text-[11px] text-slate-400">
              Sent automatically by {(user?.account?.name || "ClientHub Agency")} Secure Portal
            </div>
          </div>
        </div>
        </div>
      )}

      {/* 4. MAIL AUDIT LIST TABLE */}
      <div className="bg-white border border-border rounded-card p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 className="section-heading text-text-primary">Mail Audit List</h2>
              <p className="helper-text text-text-secondary">
                Comprehensive audit history of all report emails sent by the application, including delivery status and errors.
              </p>
            </div>
          </div>

          <button
            type="button"
            id="refresh-audit-list-btn"
            data-testid="refresh-audit-list-btn"
            onClick={() => loadAuditLogs(true)}
            disabled={isAuditLoading}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-text-secondary hover:text-text-primary text-xs font-semibold flex items-center gap-1.5 transition self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAuditLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Log</span>
          </button>
        </div>

        <ListFilters
          search={auditSearch}
          onSearch={setAuditSearch}
          placeholder="Search by recipient, subject, type or date..."
          selects={[
            {
              label: 'Filter by status',
              value: auditStatus,
              onChange: setAuditStatus,
              allLabel: 'All statuses',
              options: [
                { value: 'Success', label: 'Success' },
                { value: 'Failed', label: 'Failed' },
              ],
            },
          ]}
        />

        {/* Audit Table */}
        <ListScroll pager={auditPager} className="rounded-xl border border-border">
          <table
            id="mail-audit-table"
            data-testid="mail-audit-table"
            className="w-full min-w-[720px] text-left border-collapse"
          >
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 border-b border-border text-[11px] font-bold text-text-secondary uppercase tracking-wider">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Recipients</th>
                <th className="py-3 px-4">Subject &amp; Type</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs font-medium">
              {(isAuditLoading || !mailLoaded) && auditLogs.length === 0 ? (
                <SkeletonTableRows rows={5} columns={6} label="Loading mail audit list" />
              ) : auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-text-secondary">
                    No report email dispatches recorded yet. Use &quot;Send Report Now&quot; or manual generation to test.
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-text-secondary">
                    No emails match your search or filter.
                  </td>
                </tr>
              ) : (
                auditPager.pageItems.map((log) => {
                  const isSuccess = log.status === 'Success';
                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      {/* Date */}
                      <td className="py-3 px-4 font-mono text-text-secondary whitespace-nowrap">
                        {log.date}
                      </td>

                      {/* Time */}
                      <td className="py-3 px-4 font-mono text-text-secondary whitespace-nowrap">
                        {log.time}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isSuccess ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-50 text-success border border-green-200">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Success</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-error border border-red-200">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>Failed</span>
                          </span>
                        )}
                      </td>

                      {/* Recipients */}
                      <td className="py-3 px-4 text-text-primary max-w-[260px] truncate" title={log.recipients}>
                        <span className="font-mono text-xs">{log.recipients}</span>
                      </td>

                      {/* Subject & Type */}
                      <td className="py-3 px-4 text-text-secondary max-w-[240px] truncate">
                        <span className="text-text-primary font-medium block truncate">{log.subject}</span>
                        <span className="text-[10px] text-primary uppercase font-bold">{log.type}</span>
                      </td>

                      {/* Details / Error */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {log.error ? (
                          <button
                            type="button"
                            onClick={() => setSelectedErrorLog(log)}
                            className="text-xs text-error hover:text-red-700 underline font-semibold cursor-pointer"
                          >
                            View Error
                          </button>
                        ) : (
                          <span className="text-text-secondary text-[11px]">Delivered</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </ListScroll>
        <Pagination pager={auditPager} label="emails" />
      </div>

      {/* Error Detail Modal */}
      {selectedErrorLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200"
          {...closeOnBackdropClick(() => setSelectedErrorLog(null))}
        >
          <div
            className="bg-white border border-border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2.5 text-error font-bold text-sm">
                <AlertTriangle className="w-5 h-5" />
                <span>Mail Delivery Error Details</span>
              </div>
              <button
                onClick={() => setSelectedErrorLog(null)}
                className="text-text-secondary hover:text-text-primary transition p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-text-secondary">
                <span>Timestamp:</span>
                <span className="font-mono text-text-primary">{selectedErrorLog.date} {selectedErrorLog.time}</span>
              </div>
              <div className="flex justify-between text-text-secondary">
                <span>Recipients:</span>
                <span className="font-mono text-text-primary truncate max-w-[280px]">{selectedErrorLog.recipients}</span>
              </div>
              <div className="flex justify-between text-text-secondary">
                <span>Subject:</span>
                <span className="text-text-primary font-medium">{selectedErrorLog.subject}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-text-secondary mb-1">
                Stored Error Message:
              </label>
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-error font-mono text-xs overflow-x-auto whitespace-pre-wrap max-h-48">
                {selectedErrorLog.error || 'Unknown delivery failure'}
              </div>
            </div>

            {(selectedErrorLog.error?.includes('535') || selectedErrorLog.error?.includes('BadCredentials')) && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                  <Info className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>How to fix Google 535-5.7.8 BadCredentials:</span>
                </div>
                <p className="text-amber-800 text-[11px] leading-relaxed">
                  Google SMTP strictly requires a <strong>16-character App Password</strong> with 2-Step Verification enabled. Standard Gmail passwords are automatically rejected.
                </p>
                <div>
                  <a
                    href="https://myaccount.google.com/apppasswords"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline font-semibold text-[11px]"
                  >
                    <span>Create new App Password at Google</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedErrorLog(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-text-primary text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
