import { create } from 'zustand';
import { requestScreenStream, stopScreenStream, isScreenStreamActive, getActiveScreenStream } from './screenshotCapture';
import { getClientDeviceId } from './deviceId';
import { invalidateApiCache } from './apiCache';

/** Which person is signed in on this browser; other tabs watch it to notice a sign-in as someone else. */
const SESSION_USER_KEY = 'el_session_user';

export interface AgencyBranding {
  name: string;
  logoUrl: string | null;
  currency?: string;
}

export interface UserSession {
  id: string;
  email: string;
  name: string;
  displayName?: string | null;
  title?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  timezone?: string | null;
  bio?: string | null;
  role: 'ADMIN' | 'EMPLOYEE';
  employeeId?: string | null;
  department?: string | null;
  account?: AgencyBranding & { id: string };
}

export interface ActiveTimerData {
  id: string;
  projectId: string;
  startTime: string;
  status: string;
  isOutsideHours: boolean;
  isOvertime?: boolean;
  targetDuration?: number | null;
  classification: string;
  deviceId?: string | null;
  lastActivityAt?: string | null;
  /** Set while the session is paused (page reload or screen share ended); paused time is never counted. */
  pausedAt?: string | null;
  /** Total seconds of earlier pauses in this session. */
  pausedSeconds?: number;
  notes?: string | null;
  description?: string | null;
  /** Task being worked on, if one was chosen */
  subProject?: { id: string; name: string } | null;
  project: {
    id: string;
    code: string;
    name: string;
  };
}

import {
  OfficeScheduleData,
  checkIsAfterOfficeHours,
  isOfficeTimeEnded,
  formatSecondsToTimer,
} from './utils';

export type { OfficeScheduleData };
export { checkIsAfterOfficeHours, isOfficeTimeEnded, formatSecondsToTimer };

interface AuthState {
  user: UserSession | null;
  token: string | null;
  agencyBranding: AgencyBranding;
  isLoading: boolean;
  isLoggingOut: boolean;
  setUser: (user: UserSession | null, token?: string | null) => void;
  updateUser: (updates: Partial<UserSession>) => void;
  setAgencyBranding: (branding: Partial<AgencyBranding>) => void;
  fetchUser: () => Promise<UserSession | null>;
  fetchBranding: () => Promise<AgencyBranding | null>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  agencyBranding: {
    name: 'ClientHub',
    logoUrl: null,
    currency: 'USD',
  },
  isLoading: true,
  isLoggingOut: false,
  setUser: (user, token) => {
    const branding = user?.account
      ? {
          name: user.account.name || 'ClientHub',
          logoUrl: user.account.logoUrl || null,
          currency: user.account.currency || 'USD',
        }
      : undefined;
    set((state) => ({
      user,
      token: token ?? null,
      isLoading: false,
      isLoggingOut: false,
      ...(branding ? { agencyBranding: branding } : {}),
    }));
  },
  updateUser: (updates) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...updates } : null,
    })),
  setAgencyBranding: (branding) =>
    set((state) => ({ agencyBranding: { ...state.agencyBranding, ...branding } })),
  fetchBranding: async () => {
    try {
      const res = await fetch('/api/settings/branding');
      if (res.ok) {
        const data = await res.json();
        const branding: AgencyBranding = {
          name: data.name || 'ClientHub',
          logoUrl: data.logoUrl || null,
          currency: data.currency || 'USD',
        };
        set({ agencyBranding: branding });
        return branding;
      }
    } catch {}
    return null;
  },
  fetchUser: async () => {
    if (get().isLoggingOut) return null;
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        const account = data.user?.account;
        const branding: AgencyBranding = {
          name: account?.name || 'ClientHub',
          logoUrl: account?.logoUrl || null,
          currency: account?.currency || 'USD',
        };
        set({
          user: data.user,
          token: data.token || null,
          agencyBranding: branding,
          isLoading: false,
          isLoggingOut: false,
        });
        return data.user;
      } else {
        set({ user: null, token: null, isLoading: false });
        return null;
      }
    } catch {
      set({ user: null, token: null, isLoading: false });
      return null;
    }
  },
  logout: async () => {
    // 1. Stop the active timer first (server-confirmed, at most a few seconds) so it is not left running
    try {
      // A timer started on another device keeps running there
      if (isTimerOnThisDevice(useTimerStore.getState().activeTimer)) {
        await Promise.race([
          useTimerStore.getState().stopTimer('User signed out'),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      }
    } catch {}

    // 2. Flag logging out and clear session so no workspace loading screen displays
    set({ isLoggingOut: true, user: null, token: null, isLoading: false });

    // 3. Clear auth cookies via API with keepalive so request completes
    try {
      fetch('/api/auth/logout', { method: 'POST', keepalive: true }).catch(() => {});
    } catch {}

    try {
      localStorage.removeItem(SESSION_USER_KEY);
    } catch {}

    // 4. Immediately navigate to /login
    if (typeof window !== 'undefined') {
      window.location.replace('/login');
    }
  },
}));

export interface ScreenshotSettingData {
  enabled: boolean;
  intervalMinutes: number;
  requireConsent: boolean;
  consentNotice: string;
}

export interface PendingTimerStart {
  projectId?: string;
  notes?: string;
  isOvertimeOrDuration?: boolean | number;
  subProjectId?: string;
}

interface TimerState {
  activeTimer: ActiveTimerData | null;
  /** False until the server has said whether a timer is running. Until then pages must not show "stopped" or Start. */
  timerLoaded: boolean;
  elapsedSeconds: number;
  serverOffset: number;
  schedule: OfficeScheduleData | null;
  isOutsideHours: boolean;
  screenshotSetting: ScreenshotSettingData | null;
  isLoading: boolean;
  error: string | null;
  /** Informational message (e.g. the server finalized the timer after the connection was lost). */
  notice: string | null;
  /** Set when a start is waiting for the screen-capture consent dialog. */
  consentRequest: PendingTimerStart | null;
  syncActiveTimer: () => Promise<void>;
  startTimer: (projectId?: string, notes?: string, isOvertimeOrDuration?: boolean | number, subProjectId?: string) => Promise<boolean>;
  confirmConsentAndStart: () => Promise<boolean>;
  cancelConsent: () => void;
  stopTimer: (notes?: string, stoppedAt?: string | Date) => Promise<boolean>;
  pauseTimer: (reason: string, at?: Date) => Promise<boolean>;
  resumeTimer: () => Promise<boolean>;
  sendHeartbeat: () => Promise<void>;
  clearTimerMessages: () => void;
  tick: () => void;
}

const SCREEN_SHARE_REQUIRED_MESSAGE =
  'Screen sharing is required to track time. The timer was not started because screen sharing was declined, cancelled or failed.';

function consentStorageKey(userId?: string | null) {
  return `el_screen_consent_${userId || 'anon'}`;
}

function hasScreenConsent(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(consentStorageKey(useAuthStore.getState().user?.id)) === 'true';
  } catch {
    return false;
  }
}

function clearTimerSessionKeys(timerId?: string | null) {
  if (typeof window === 'undefined' || !timerId) return;
  try {
    sessionStorage.removeItem(`el_timer_prompted_${timerId}`);
    sessionStorage.removeItem(`el_screenshare_recovered_${timerId}`);
    sessionStorage.removeItem(`el_screenshot_milestone_${timerId}`);
    sessionStorage.removeItem(`el_screenshare_active_${timerId}`);
    sessionStorage.removeItem(`el_screenshare_dismissed_${timerId}`);
  } catch {}
}

/** Tracked seconds for a timer: paused time (current and past pauses) never counts. */
/** True when this browser started the timer, so it is the only one allowed to stop, pause or resume it. */
export function isTimerOnThisDevice(timer: { deviceId?: string | null } | null | undefined): boolean {
  return Boolean(timer) && (!timer!.deviceId || timer!.deviceId === getClientDeviceId());
}

export const OTHER_DEVICE_STOP_MESSAGE =
  'This timer was started on another device. It can only be stopped from that device.';

const OTHER_DEVICE_RUNNING_MESSAGE =
  'Your timer is already running on another device. It can only be stopped from that device.';
const OTHER_DEVICE_ENDED_NOTICE = 'The timer on your other device has ended.';

export function computeTimerElapsedSeconds(timer: ActiveTimerData | null, nowMs: number): number {
  if (!timer) return 0;
  const startMs = new Date(timer.startTime).getTime();
  const endMs = timer.pausedAt ? Math.min(nowMs, new Date(timer.pausedAt).getTime()) : nowMs;
  return Math.max(0, Math.floor((endMs - startMs) / 1000) - (timer.pausedSeconds || 0));
}

function mapServerTimer(t: any, fallbackOvertime = false): ActiveTimerData {
  const isTimerOvertime = Boolean(fallbackOvertime || (t.description && /\[Overtime\]/i.test(t.description)));
  return {
    id: t.id,
    projectId: t.projectId,
    startTime: t.startedAt,
    status: t.pausedAt ? 'PAUSED' : 'RUNNING',
    isOutsideHours: isTimerOvertime,
    isOvertime: isTimerOvertime,
    classification: isTimerOvertime ? 'OVERTIME' : 'PROJECT_TRACKING',
    deviceId: t.deviceId || null,
    lastActivityAt: t.lastActivityAt || null,
    pausedAt: t.pausedAt || null,
    pausedSeconds: t.pausedSeconds || 0,
    project: t.project,
    subProject: t.subProject || null,
    description: t.description,
  };
}

function serverOffsetFrom(serverNow?: string): number {
  if (!serverNow) return 0;
  const parsed = Date.parse(serverNow);
  return isNaN(parsed) ? 0 : parsed - Date.now();
}

// ---- Shared GET /api/time ----
// Home, the app shell and the 30s sync all ask for the same timer state when a page opens. Concurrent
// requests share one network call, and a result a couple of seconds old is reused. Any change to the
// timer (start/stop/pause/resume/heartbeat) clears it first, so a stale state can never be reused.
type TimeStateResult = { ok: boolean; data?: any };
let timeStateGeneration = 0;
let timeStateInFlight: { gen: number; promise: Promise<TimeStateResult> } | null = null;
let timeStateCache: { gen: number; at: number; result: TimeStateResult } | null = null;

export function invalidateTimeState() {
  timeStateGeneration++;
  timeStateInFlight = null;
  timeStateCache = null;
}

/** GET /api/time. maxAgeMs = 0 always asks the server again (used where a fresh answer is required). */
export function fetchTimeState(maxAgeMs = 0): Promise<TimeStateResult> {
  const gen = timeStateGeneration;
  if (maxAgeMs > 0) {
    if (timeStateCache && timeStateCache.gen === gen && Date.now() - timeStateCache.at <= maxAgeMs) {
      return Promise.resolve(timeStateCache.result);
    }
    if (timeStateInFlight && timeStateInFlight.gen === gen) return timeStateInFlight.promise;
  }
  const entry: { gen: number; promise: Promise<TimeStateResult> } = { gen, promise: Promise.resolve({ ok: false }) };
  entry.promise = (async (): Promise<TimeStateResult> => {
    try {
      const res = await fetch('/api/time', { cache: 'no-store' });
      if (!res.ok) return { ok: false };
      const result = { ok: true, data: await res.json() };
      if (gen === timeStateGeneration) timeStateCache = { gen, at: Date.now(), result };
      return result;
    } catch {
      return { ok: false };
    } finally {
      if (timeStateInFlight === entry) timeStateInFlight = null;
    }
  })();
  timeStateInFlight = entry;
  return entry.promise;
}

/** Every timer change goes through here so the shared GET state is dropped first. */
function postTime(init: RequestInit) {
  invalidateTimeState();
  return fetch('/api/time', init);
}

export const useTimerStore = create<TimerState>((set, get) => {
  /** Apply the server's view of the active timer. Server state is authoritative. */
  const applyServerTimer = (serverTimer: any | null, extra: { serverNow?: string; schedule?: any; screenshotSetting?: any } = {}) => {
    // Never adopt another person's timer (another person signed in on this browser in a different tab)
    const me = useAuthStore.getState().user?.id;
    if (serverTimer && me && serverTimer.userId && serverTimer.userId !== me) return;
    const previous = get().activeTimer;
    const schedule = extra.schedule !== undefined ? extra.schedule || get().schedule || null : get().schedule;
    const screenshotSetting = extra.screenshotSetting !== undefined ? extra.screenshotSetting || null : get().screenshotSetting;
    const serverOffset = extra.serverNow ? serverOffsetFrom(extra.serverNow) : get().serverOffset;

    if (!serverTimer) {
      if (previous) {
        // The server finished this session (heartbeat timeout, office cutoff, other device). Release the share.
        set({ activeTimer: null, elapsedSeconds: 0, isOutsideHours: false, schedule, screenshotSetting, serverOffset });
        clearTimerSessionKeys(previous.id);
        if (isScreenStreamActive()) stopScreenStream();
      } else {
        set({ schedule, screenshotSetting, serverOffset });
      }
      return;
    }

    const mapped = mapServerTimer(serverTimer, previous?.id === serverTimer.id ? Boolean(previous?.isOvertime) : false);
    if (previous && previous.id === serverTimer.id && previous.targetDuration) {
      mapped.targetDuration = previous.targetDuration;
    }
    // Keep the same object when the server sent nothing new (heartbeat and 30s sync), so pages and
    // effects that depend on the timer do not re-render or re-fetch every time.
    const unchanged = previous && JSON.stringify(previous) === JSON.stringify(mapped);
    set({
      activeTimer: unchanged ? previous : mapped,
      elapsedSeconds: computeTimerElapsedSeconds(mapped, Date.now() + serverOffset),
      isOutsideHours: Boolean(mapped.isOvertime),
      schedule,
      screenshotSetting,
      serverOffset,
    });
  };

  const markLocallyStopped = () => {
    const current = get().activeTimer;
    // Clear state first so the "stream ended" listener does not try to pause a finished timer
    set({ activeTimer: null, elapsedSeconds: 0, isLoading: false, error: null });
    clearTimerSessionKeys(current?.id);
    stopScreenStream();
    invalidateApiCache(); // project and task totals changed
  };

  const fetchServerState = (maxAgeMs = 0) => fetchTimeState(maxAgeMs);

  const doStart = async ({ projectId, notes, isOvertimeOrDuration, subProjectId }: PendingTimerStart): Promise<boolean> => {
    set({ isLoading: true, error: null, notice: null });

    // 1. Screen sharing must be established BEFORE anything is recorded on the server.
    //    Declined, cancelled or failed requests all return null and nothing is created.
    let stream = isScreenStreamActive() ? getActiveScreenStream() : null;
    if (!stream) {
      try {
        stream = await requestScreenStream();
      } catch {
        stream = null;
      }
    }
    if (!stream || !isScreenStreamActive()) {
      set({ isLoading: false, error: SCREEN_SHARE_REQUIRED_MESSAGE });
      return false;
    }

    // 2. Only now create the server-side timer.
    const schedule = get().schedule;
    const isAfterHours = schedule ? checkIsAfterOfficeHours(schedule).isAfterHours : false;
    const isOvertime = typeof isOvertimeOrDuration === 'boolean' ? isOvertimeOrDuration : isAfterHours;
    const deviceId = getClientDeviceId();
    let data: any = null;
    let ok = false;
    try {
      const res = await postTime({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'START', projectId, subProjectId, description: notes, isOvertime, deviceId, screenShared: true }),
      });
      data = await res.json().catch(() => ({}));
      ok = res.ok && Boolean(data?.timer);
    } catch {
      ok = false;
    }

    if (!ok) {
      // The timer did not start: release the screen share so no orphaned capture keeps running
      stopScreenStream();
      // This page may be out of date: the timer may have been started on another device meanwhile
      await get().syncActiveTimer();
      const running = get().activeTimer;
      const runningElsewhere = Boolean(running) && !isTimerOnThisDevice(running);
      set({
        isLoading: false,
        error: runningElsewhere ? OTHER_DEVICE_RUNNING_MESSAGE : data?.error || 'Network error starting timer. The timer was not started.',
      });
      return false;
    }

    const timer = data.timer;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('el_active_timer_device_id', deviceId);
        localStorage.setItem('el_last_activity_time', String(Date.now()));
        sessionStorage.setItem(`el_timer_prompted_${timer.id}`, 'true');
      } catch {}
    }

    applyServerTimer(timer, {
      serverNow: data.serverNow,
      schedule: data.schedule,
      screenshotSetting: data.screenshotSetting,
    });
    const active = get().activeTimer;
    if (active && isOvertime) {
      set({ activeTimer: { ...active, isOvertime: true, isOutsideHours: true, classification: 'OVERTIME' }, isOutsideHours: true });
    }
    set({ isLoading: false, error: null });
    return true;
  };

  let firstSyncRetry: ReturnType<typeof setTimeout> | null = null;

  return {
    activeTimer: null,
    timerLoaded: false,
    elapsedSeconds: 0,
    serverOffset: 0,
    schedule: null,
    isOutsideHours: false,
    screenshotSetting: null,
    isLoading: false,
    error: null,
    notice: null,
    consentRequest: null,

    syncActiveTimer: async () => {
      // Several callers sync at once when a page opens; they share one request (see fetchTimeState)
      const result = await fetchServerState(2000);
      if (!result.ok || !result.data) {
        // The first answer is what the pages are waiting for: ask again soon instead of at the next 30s sync
        if (!get().timerLoaded && !firstSyncRetry && useAuthStore.getState().user) {
          firstSyncRetry = setTimeout(() => {
            firstSyncRetry = null;
            get().syncActiveTimer();
          }, 3000);
        }
        return;
      }
      const data = result.data;
      const hadTimer = get().activeTimer;
      applyServerTimer(data.activeTimer || null, {
        serverNow: data.serverNow,
        schedule: data.schedule,
        screenshotSetting: data.screenshotSetting || null,
      });
      if (!get().timerLoaded) set({ timerLoaded: true });
      if (hadTimer && !data.activeTimer) {
        set({
          notice: isTimerOnThisDevice(hadTimer)
            ? 'Your timer was stopped by the server (office closing time, connection loss or another device).'
            : OTHER_DEVICE_ENDED_NOTICE,
        });
      }
    },

    startTimer: async (projectId?: string, notes?: string, isOvertimeOrDuration?: boolean | number, subProjectId?: string) => {
      if (get().activeTimer) {
        set({
          error: isTimerOnThisDevice(get().activeTimer)
            ? 'You already have a running timer. Stop it before starting a new one.'
            : OTHER_DEVICE_RUNNING_MESSAGE,
        });
        return false;
      }
      const setting = get().screenshotSetting;
      if (setting?.requireConsent && !hasScreenConsent()) {
        // Ask for consent first; the dialog's confirm button starts the timer (a fresh user gesture for the picker)
        set({ consentRequest: { projectId, notes, isOvertimeOrDuration, subProjectId }, error: null });
        return false;
      }
      return doStart({ projectId, notes, isOvertimeOrDuration, subProjectId });
    },

    confirmConsentAndStart: async () => {
      const pending = get().consentRequest;
      set({ consentRequest: null });
      if (!pending) return false;
      try {
        localStorage.setItem(consentStorageKey(useAuthStore.getState().user?.id), 'true');
      } catch {}
      return doStart(pending);
    },

    cancelConsent: () => set({ consentRequest: null, error: 'Screen capture consent is required to start the timer.' }),

    stopTimer: async (notes?: string, stoppedAt?: string | Date) => {
      const current = get().activeTimer;
      if (!current) return true;
      if (!isTimerOnThisDevice(current)) {
        set({ error: OTHER_DEVICE_STOP_MESSAGE });
        return false;
      }
      set({ isLoading: true, error: null });

      const deviceId = getClientDeviceId();
      let res: Response | null = null;
      let data: any = null;
      try {
        res = await postTime({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'STOP',
            description: notes,
            deviceId,
            stoppedAt: stoppedAt ? new Date(stoppedAt).toISOString() : undefined,
          }),
        });
        data = await res.json().catch(() => null);
      } catch {
        res = null;
      }

      if (res && res.ok && data) {
        // Server confirmed the stop: only now tear down the screen share
        markLocallyStopped();
        return true;
      }

      // The stop request failed or the network dropped mid-request. Ask the server what actually happened.
      const reconciled = await fetchServerState();
      if (reconciled.ok && reconciled.data && (!reconciled.data.activeTimer || reconciled.data.activeTimer.id !== current.id)) {
        // The server did stop it (response was lost): finish cleanly
        markLocallyStopped();
        return true;
      }
      // Still running on the server: keep the timer and the screen share intact so the user can retry
      set({
        isLoading: false,
        error: (data && data.error) || 'Could not stop the timer because the server could not be reached. Your timer is still running - please try again.',
      });
      return false;
    },

    pauseTimer: async (reason: string, at?: Date) => {
      const current = get().activeTimer;
      if (!current || current.pausedAt) return true;
      const pauseAt = at || new Date();
      // Reflect the pause locally right away; the server copy is authoritative and is reconciled on the next heartbeat
      set({ activeTimer: { ...current, pausedAt: pauseAt.toISOString(), status: 'PAUSED' } });
      try {
        const res = await postTime({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'PAUSE', reason, at: pauseAt.toISOString(), deviceId: getClientDeviceId() }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data) {
          applyServerTimer(data.activeTimer || null);
          return true;
        }
      } catch {}
      return false;
    },

    resumeTimer: async () => {
      const current = get().activeTimer;
      if (!current) return false;
      if (!current.pausedAt && isScreenStreamActive()) return true;
      set({ isLoading: true, error: null });

      // Must be called from a user click: browsers require a fresh gesture for the screen picker
      let stream = isScreenStreamActive() ? getActiveScreenStream() : null;
      if (!stream) {
        try {
          stream = await requestScreenStream();
        } catch {
          stream = null;
        }
      }
      if (!stream || !isScreenStreamActive()) {
        set({ isLoading: false, error: 'Screen sharing is required to resume. Your timer stays paused until you share your screen.' });
        return false;
      }

      try {
        const res = await postTime({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'RESUME', screenShared: true, deviceId: getClientDeviceId() }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.activeTimer) {
          applyServerTimer(data.activeTimer, { serverNow: data.serverNow });
          set({ isLoading: false, error: null });
          return true;
        }
        if (res.status === 409) {
          // The paused session was already finalized by the server
          markLocallyStopped();
          set({ notice: 'This timer session had already ended. Start a new timer to continue tracking.' });
          return false;
        }
        set({ isLoading: false, error: data?.error || 'Could not resume the timer. Please try again.' });
      } catch {
        set({ isLoading: false, error: 'Network error resuming the timer. Your timer stays paused - please try again.' });
      }
      return false;
    },

    sendHeartbeat: async () => {
      const current = get().activeTimer;
      if (!current) return;
      try {
        const res = await postTime({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'HEARTBEAT', streamActive: isScreenStreamActive(), deviceId: getClientDeviceId() }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const local = get().activeTimer;
        if (!data.activeTimer) {
          if (local) {
            applyServerTimer(null);
            set({
              notice: isTimerOnThisDevice(local)
                ? 'Your timer was stopped because the app lost contact with the server for too long, or it was stopped elsewhere.'
                : OTHER_DEVICE_ENDED_NOTICE,
            });
          }
          return;
        }
        // A local pause that has not reached the server yet is retried here
        if (local?.pausedAt && !data.activeTimer.pausedAt && data.activeTimer.id === local.id) {
          await get().pauseTimer('RETRY', new Date(local.pausedAt));
          return;
        }
        applyServerTimer(data.activeTimer, { serverNow: data.serverNow });
      } catch {
        // Temporary network problem: the server tolerates several missed heartbeats before finalizing
      }
    },

    clearTimerMessages: () => set({ error: null, notice: null }),

    tick: () => {
      const active = get().activeTimer;
      if (active) {
        const nowMs = Date.now() + (get().serverOffset || 0);
        set({ elapsedSeconds: computeTimerElapsedSeconds(active, nowMs) });
      }
    },
  };
});


export interface ChatState {
  isOpen: boolean;
  activeConvId: string | null;
  /** Opened from a project: the panel shows that project's chat only, without the channel list */
  projectOnly: boolean;
  openProjectChat: (projectId: string) => void;
  unreadCounts: Record<string, number>;
  totalUnreadCount: number;
  onlineCount: number;
  isConnected: boolean;
  setIsOpen: (isOpen: boolean | ((prev: boolean) => boolean)) => void;
  openChat: (convId?: string) => void;
  toggleChat: () => void;
  closeChat: () => void;
  setActiveConvId: (convId: string | null) => void;
  setAllUnreadCounts: (counts: Record<string, number>) => void;
  incrementUnreadForConv: (convId: string) => void;
  clearUnreadForConv: (convId: string) => void;
  setOnlineCount: (count: number) => void;
  setIsConnected: (connected: boolean) => void;
}

export const useChatStore = create<ChatState>((set) => ({
  isOpen: false,
  activeConvId: null,
  projectOnly: false,
  unreadCounts: {},
  totalUnreadCount: 0,
  onlineCount: 0,
  isConnected: false,
  // Any other way of opening or closing the panel shows the full chat again
  setIsOpen: (isOpen) =>
    set((state) => ({
      isOpen: typeof isOpen === 'function' ? isOpen(state.isOpen) : isOpen,
      projectOnly: false,
    })),
  openProjectChat: (projectId) =>
    set((state) => {
      const unreadCounts = { ...state.unreadCounts, [projectId]: 0 };
      const totalUnreadCount = Object.values(unreadCounts).reduce((acc, c) => acc + (c || 0), 0);
      return { isOpen: true, activeConvId: projectId, projectOnly: true, unreadCounts, totalUnreadCount };
    }),
  openChat: (convId) =>
    set((state) => {
      const activeConvId = convId !== undefined ? convId : state.activeConvId;
      const unreadCounts = activeConvId
        ? { ...state.unreadCounts, [activeConvId]: 0 }
        : state.unreadCounts;
      const totalUnreadCount = Object.values(unreadCounts).reduce((acc, c) => acc + (c || 0), 0);
      return {
        isOpen: true,
        activeConvId,
        projectOnly: false,
        unreadCounts,
        totalUnreadCount,
      };
    }),
  toggleChat: () =>
    set((state) => ({
      isOpen: !state.isOpen,
      projectOnly: false,
    })),
  closeChat: () => set({ isOpen: false, projectOnly: false }),
  setActiveConvId: (convId) => set({ activeConvId: convId }),
  setAllUnreadCounts: (counts) => {
    const total = Object.values(counts).reduce((acc, c) => acc + (c || 0), 0);
    set({ unreadCounts: counts, totalUnreadCount: total });
  },
  incrementUnreadForConv: (convId) =>
    set((state) => {
      const current = state.unreadCounts[convId] || 0;
      const unreadCounts = { ...state.unreadCounts, [convId]: current + 1 };
      const totalUnreadCount = Object.values(unreadCounts).reduce((acc, c) => acc + (c || 0), 0);
      return { unreadCounts, totalUnreadCount };
    }),
  clearUnreadForConv: (convId) =>
    set((state) => {
      const unreadCounts = { ...state.unreadCounts, [convId]: 0 };
      const totalUnreadCount = Object.values(unreadCounts).reduce((acc, c) => acc + (c || 0), 0);
      return { unreadCounts, totalUnreadCount };
    }),
  setOnlineCount: (count) => set({ onlineCount: count }),
  setIsConnected: (connected) => set({ isConnected: connected }),
}));

// One browser holds one sign-in. When another tab signs in as a different person (or signs out), this tab
// stops tracking at once and goes to the sign-in page instead of silently acting for the new person.
if (typeof window !== 'undefined') {
  useAuthStore.subscribe((state) => {
    const id = state.user?.id;
    if (!id) return;
    try {
      if (localStorage.getItem(SESSION_USER_KEY) !== id) localStorage.setItem(SESSION_USER_KEY, id);
    } catch {}
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== SESSION_USER_KEY) return;
    const me = useAuthStore.getState().user?.id;
    if (!me || event.newValue === me) return;
    try {
      if (isScreenStreamActive()) stopScreenStream();
    } catch {}
    // Cleared before leaving so the unload handler does not pause the new person's timer
    useTimerStore.setState({ activeTimer: null, elapsedSeconds: 0 });
    useAuthStore.setState({ user: null, token: null });
    window.location.replace(event.newValue ? '/login?switched=1' : '/login');
  });
}
