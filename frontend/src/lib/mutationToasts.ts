/**
 * Decides which success message to show after a request that creates, updates or deletes data.
 * Returns null for requests that should stay silent (background work, sign-in, chat sends, timer heartbeats).
 *
 * Every POST / PUT / PATCH / DELETE to /api/* passes through here (see installMutationToasts),
 * so a new feature gets a sensible message even before it has its own rule.
 */
type Rule = {
  pattern: RegExp;
  message: (ctx: { method: string; body: any; json: any; query: URLSearchParams }) => string | null;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const byMethod = (created: string, updated: string, deleted: string) => ({ method }: { method: string }) =>
  method === "POST" ? created : method === "DELETE" ? deleted : updated;

/** The Active / Inactive dropdown sends nothing but isActive */
const isStatusChange = (body: any) => typeof body?.isActive === "boolean" && Object.keys(body).length === 1;

const RULES: Rule[] = [
  // Silent: sign-in, background work, automatic calls and chat sends
  { pattern: /^auth\/(login|logout)$/, message: () => null },
  { pattern: /^chat\/(unread|socket-token)$/, message: () => null },
  { pattern: /^background\//, message: () => null },
  { pattern: /^mail\/dispatch-check$/, message: () => null },
  { pattern: /^office-timings\/cutoff-trigger$/, message: () => null },
  { pattern: /^portal\/[^/]+\/chat$/, message: () => null },

  { pattern: /^auth\/profile$/, message: () => "Profile updated successfully" },

  // Timer and time entries
  {
    pattern: /^time$/,
    message: ({ body }) => {
      switch (body?.action) {
        case "START": return "Timer started";
        case "STOP": return "Timer stopped and time saved";
        case "MANUAL": return "Time entry added successfully";
        case "RESUME": return "Timer resumed";
        case "PAUSE": return "Timer paused";
        default: return null; // HEARTBEAT and other automatic calls
      }
    },
  },

  // Chat: sending a message is visible in the chat itself; edits and deletes get a confirmation
  {
    pattern: /^chat\/messages$/,
    message: ({ method }) => (method === "PATCH" ? "Message edited" : method === "DELETE" ? "Message deleted" : null),
  },

  // Clients
  { pattern: /^clients$/, message: () => "Client created successfully" },
  {
    pattern: /^clients\/[^/]+$/,
    message: ({ method, body }) => {
      if (method === "DELETE") return "Client deleted successfully";
      return isStatusChange(body) ? `Client marked ${body.isActive ? "active" : "inactive"}` : "Client updated successfully";
    },
  },

  // Projects, tasks, status updates
  { pattern: /^projects$/, message: () => "Project created successfully" },
  {
    pattern: /^projects\/[^/]+$/,
    message: ({ method, body }) => {
      if (method === "DELETE") return "Project deleted successfully";
      if (isStatusChange(body)) return `Project marked ${body.isActive ? "active" : "inactive"}`;
      const keys = Object.keys(body || {});
      if (keys.length > 0 && keys.every((k) => k === "stage" || k === "stagingUrl")) return "Project stage updated";
      return "Project updated successfully";
    },
  },
  { pattern: /^projects\/[^/]+\/sub-projects$/, message: () => "Task created successfully" },
  { pattern: /^projects\/[^/]+\/sub-projects\/[^/]+$/, message: byMethod("Task created successfully", "Task updated successfully", "Task deleted successfully") },
  {
    pattern: /^projects\/[^/]+\/updates$/,
    message: ({ body }) => (body?.notifyClient ? "Status update posted and client notified" : "Status update posted"),
  },

  // Calendar
  { pattern: /^events$/, message: () => "Meeting created successfully" },
  { pattern: /^events\/[^/]+$/, message: byMethod("Meeting created successfully", "Meeting updated successfully", "Meeting deleted successfully") },

  // Proposals
  {
    pattern: /^proposals$/,
    message: ({ method, body, json }) => {
      if (method === "DELETE") return `${plural(Number(json?.count ?? body?.ids?.length ?? 0), "proposal")} deleted`;
      if (body?.mode === "AI_DRAFT") return json?.source === "ai" ? "AI draft generated" : "Standard template added";
      return "Proposal created successfully";
    },
  },
  {
    pattern: /^proposals\/[^/]+$/,
    message: ({ method, body }) => {
      if (method === "DELETE") return "Proposal deleted successfully";
      if (body?.action === "SEND") return "Proposal sent to the client";
      return "Proposal updated successfully";
    },
  },
  { pattern: /^proposals\/[^/]+\/link$/, message: () => "New client link created" },

  // Invoices
  {
    pattern: /^invoices$/,
    message: ({ method, json }) => {
      if (method !== "DELETE") return "Invoice created successfully (draft)";
      const count = Number(json?.count ?? 0);
      const skipped = Number(json?.skipped ?? 0);
      return `${plural(count, "draft invoice")} deleted${skipped ? ` (${skipped} sent/paid kept)` : ""}`;
    },
  },
  {
    pattern: /^invoices\/[^/]+$/,
    message: ({ method, body }) => {
      if (method === "DELETE") return "Invoice deleted successfully";
      switch (body?.action) {
        case "SEND": return "Invoice sent to the client";
        case "PAY": return "Invoice marked as paid";
        case "VOID": return "Invoice voided";
        case "UPDATE": return "Draft invoice updated";
        default: return "Invoice updated successfully";
      }
    },
  },
  { pattern: /^invoices\/[^/]+\/link$/, message: () => "New client link created" },

  // Employees
  { pattern: /^employees$/, message: () => "Employee created successfully" },
  {
    pattern: /^employees\/[^/]+$/,
    message: ({ method, body }) => {
      if (method === "DELETE") return "Employee deleted successfully";
      if (body?.isActive === false) return "Employee deactivated";
      if (body?.isActive === true && Object.keys(body).length === 1) return "Employee reactivated";
      return "Employee updated successfully";
    },
  },

  // Settings and modules
  {
    pattern: /^settings$/,
    message: ({ method, query }) =>
      method === "DELETE" ? (query.get("field") ? "Logo removed" : "Setting removed") : method === "POST" ? "User created successfully" : "Settings saved successfully",
  },
  { pattern: /^office-timings$/, message: () => "Office timings saved successfully" },
  { pattern: /^mail\/settings$/, message: () => "Mail settings saved successfully" },
  { pattern: /^mail\/(send-now|send-report)$/, message: () => "Report email sent" },
  { pattern: /^mail\/generate-report$/, message: () => "Report generated" },
  { pattern: /^mail\/test-connection$/, message: ({ json }) => (json?.success === false ? null : "Email connection works") },
  {
    pattern: /^notifications\/alerts$/,
    message: ({ method, body }) =>
      method === "DELETE" || body?.action === "dismiss" ? "Email alerts dismissed" : "Failed emails queued for retry",
  },
  // Screenshot capture itself runs automatically while the timer runs: no toast
  { pattern: /^screenshots$/, message: ({ method, json, body }) => (method === "DELETE" ? `${plural(Number(json?.count ?? body?.ids?.length ?? 0), "screenshot")} deleted` : null) },
  { pattern: /^screenshots\/settings$/, message: () => "Screenshot settings saved successfully" },
  { pattern: /^screenshots\/cleanup$/, message: () => "Old screenshots cleaned up" },
  { pattern: /^screenshots\/backup$/, message: () => "Screenshot backup completed" },
  { pattern: /^screenshots\/[^/]+$/, message: () => "Screenshot deleted" },

  // Public client pages
  { pattern: /^proposal\/[^/]+$/, message: ({ method }) => (method === "PATCH" ? "Proposal declined" : method === "POST" ? "Proposal signed successfully" : null) },
];

export function describeMutation(method: string, url: URL, body: any, json: any): string | null {
  const path = url.pathname.replace(/^\/api\//, "").replace(/\/$/, "");
  for (const rule of RULES) {
    if (rule.pattern.test(path)) return rule.message({ method, body, json, query: url.searchParams });
  }
  // Fallback for any change without its own rule yet
  return method === "POST" ? "Created successfully" : method === "DELETE" ? "Deleted successfully" : "Updated successfully";
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
let installed = false;

/**
 * Wraps window.fetch once so every successful change to /api/* shows a toast.
 * The response handed back to the caller is untouched (a clone is read for counts).
 * Requests sent with `keepalive` (page-close beacons) stay silent.
 */
export function installMutationToasts(show: (message: string) => void) {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await original(input, init);
    try {
      const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
      if (!MUTATING.has(method) || init?.keepalive || !response.ok) return response;
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
      if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return response;
      let body: any = null;
      if (typeof init?.body === "string") {
        try { body = JSON.parse(init.body); } catch { body = null; }
      }
      let json: any = null;
      if ((response.headers.get("content-type") || "").includes("application/json")) {
        json = await response.clone().json().catch(() => null);
      }
      const message = describeMutation(method, url, body, json);
      if (message) show(message);
    } catch {
      // A toast must never break the request itself
    }
    return response;
  };
}
