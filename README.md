# ClientHub

Client, project and time-tracking workspace for small agencies: clients and assignments, projects with
stages, a screen-share-verified timer, calendar invites, AI-assisted proposals with e-signature, invoices
with sequential numbering, a private client portal, and team ↔ client chat.

---

## Repository layout

```text
el/
├── frontend/   Next.js app: every page and every API route (the real backend)
├── backend/    Small Node service: live chat (Socket.IO) + the 1-minute background scheduler
├── render.yaml Render deployment for backend/
└── README.md
```

### frontend/

```text
frontend/
├── prisma/
│   ├── schema.prisma        Database schema (PostgreSQL)
│   └── seed.ts              Demo account, users, clients and projects
├── scripts/
│   └── deploy-prepare.js    Runs before `next build` on deploys (schema push + first-time seed)
└── src/
    ├── app/                 Next.js App Router
    │   ├── api/             API route handlers, one folder per resource
    │   │                    (auth, clients, projects, events, time, proposals, invoices,
    │   │                     employees, settings, mail, screenshots, chat, portal, background …)
    │   ├── dashboard/ clients/ projects/ calendar/ time-sheet/        Staff pages
    │   ├── proposals/ invoices/ employees/ settings/ mail/ screenshot/ Admin-only pages
    │   ├── office-timings/  login/
    │   ├── invoices/[id]/preview/  proposals/[id]/preview/            Staff previews of client documents
    │   ├── portal/[token]/  proposal/[token]/  invoice/[token]/       Public client pages (private links)
    │   ├── layout.tsx       Root layout (app shell + toasts)
    │   └── globals.css      Tailwind v4 theme
    │
    ├── components/
    │   ├── layout/          AppShell (sidebar, guards, timer banners), ChatDrawer, Toaster
    │   ├── forms/           EditEventModal, EditProfileModal, ManualTimeEntryForm
    │   ├── documents/       InvoiceDocument (shared by the client page and the staff preview)
    │   └── ui/              MiniModal, PrintButton, TimePicker12h
    │
    ├── lib/                 Code shared by browser and server
    │   ├── prisma.ts        The one Prisma client
    │   ├── auth/            Sessions, tokens, access rules (index.ts re-exports all)
    │   ├── utils/           Formatters and office-schedule helpers
    │   ├── store.ts         Zustand stores (auth, timer, chat)
    │   ├── apiCache.ts      Browser request cache / de-duplication
    │   ├── toast.ts  mutationToasts.ts   Toast store + "created / updated / deleted" messages
    │   └── sanitizeHtml.ts  simplePdf.ts  invoiceDue.ts  screenshotCapture.ts  deviceId.ts
    │
    ├── services/            Server-only business logic used by the API routes
    │   │                    (invoices, proposals + PDF, calendar + .ics, notifications/email,
    │   │                     timer engine, background jobs, chat, screenshots, client links,
    │   │                     ownership checks, account settings, audit log …)
    │   └── …
    ├── constants/           App-wide constants
    └── generated/           Prisma client output (generated, do not edit)
```

Rules the code follows:
- **Pages and components** live in `app/` and `components/`; **server logic** lives in `services/`
  and is only imported by API routes and server pages.
- **Access control** is checked in one place (`lib/auth/access.ts`): an account never sees another
  account's data, and an employee only sees assigned clients (others return 404).
- Every create / update / delete made from the UI shows a toast (`lib/mutationToasts.ts` maps each
  API call to its message).

### backend/

```text
backend/
├── prisma/schema.prisma     Same database schema (the chat server reads and writes messages)
└── src/
    ├── server.ts            HTTP server: health check, internal broadcast endpoint, Socket.IO
    ├── worker.ts            Scheduler only (alternative to running it inside server.ts)
    ├── chat/socketServer.ts Live chat: rooms, presence, history, send / edit / delete, rate limits
    └── lib/
        ├── cronScheduler.ts Calls the app's /api/background/run every minute
        ├── chatStats.ts     Unread counts per channel in one query
        ├── jwtSecret.ts     Shared signing secret (JWT_SECRET, else derived from the database URL)
        └── prisma.ts
```

All business rules (reminders, cutoffs, retention, emails) run inside the Next.js app; the scheduler
only triggers them, so there is a single source of truth.

---

## Running locally

```bash
# 1. Web app (http://localhost:3000)
cd frontend
npm install          # also generates the Prisma client
npm run dev

# 2. Chat server + scheduler (http://localhost:5001)
cd backend
npm install
npm run dev
```

Seed demo data with `npx tsx prisma/seed.ts` in `frontend/` (accounts and passwords are in that file;
change them before using a shared or public database).

### Environment

Copy `.env.example` to `.env` in each folder.

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | both | PostgreSQL connection string |
| `JWT_SECRET` | both | Session signing secret; **must be the same** in both apps. If unset, both derive it from `DATABASE_URL` |
| `NEXT_PUBLIC_APP_URL` | frontend | Public URL of the web app (used in emails and client links) |
| `NEXT_PUBLIC_CHAT_SERVER_URL` | frontend | URL of the chat server; without it chat falls back to polling |
| `CLIENT_URL` | backend | URL of the web app (allowed origin + scheduler target) |
| `APP_TIMEZONE` | both | Default office timezone |
| `SMTP_*` | frontend | Fallback email settings (each account can save its own in Mail settings) |
| `INTERNAL_API_SECRET` | both, optional | Secret for scheduler → app calls (defaults to one derived from `JWT_SECRET`) |

---

## Building

```bash
cd frontend && npx next build      # production build (npm run build also runs scripts/deploy-prepare.js)
cd backend  && npm run build       # compiles to backend/dist
```

Type checks: `npx tsc --noEmit` in either folder.
