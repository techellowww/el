# Application inventory

ClientHub, as found in the code and the running application on 2026-12-18 (commit `24db316` plus this audit's changes).

## Architecture

| Part | What it is |
|---|---|
| Web app (`frontend/`) | Next.js 16 App Router, React 19, Tailwind v4, Zustand 5 for client state. Pages and API route handlers in one app, deployed on Vercel. |
| Database | PostgreSQL through Prisma 6 (26 tables, schema `frontend/prisma/schema.prisma`). Schema is applied with `prisma db push` during the Vercel build (`scripts/deploy-prepare.js`); there are no migration files. |
| Sign-in | Email and password (bcrypt). A signed JWT in an httpOnly cookie `ch_session`, 7 days. Every request checks the user in the database (active, role, account) with a 15-second cache; since this audit a session also ends when the password changes or when it signs out. Lockout after 5 failures in 15 minutes. |
| Roles | `ADMIN` and `EMPLOYEE` per company (`Account`). Clients have no login: they use private links (portal, invoice, proposal). Two companies exist in the data, used for cross-company tests. |
| Chat | Socket.IO server in `backend/` (Render), with an HTTP fallback in the web app (`/api/chat/*`) that polls every ~15 s when no chat server is configured. |
| Background jobs | `backend/src/lib/cronScheduler.ts` and `/api/background/run` (Admin or internal secret): stale timers, office cutoff, reminders, email queue, proposal expiry, screenshot retention. |
| Email | Nodemailer with each company's SMTP settings (Mail page) or the server's environment; a queue table with 3 retries; failed emails raise a dashboard alert. |
| Files | Chat attachments, logos and screenshots are stored in the database as data URLs. Screenshot backup writes to a folder on the server (on Vercel, temporary storage). |
| AI | Proposal drafts through the Anthropic API (`claude-opus-5-5`) when `ANTHROPIC_API_KEY` is set; otherwise a built-in template. 50 drafts per company per month. |
| Tests | `qa/`: 21 API suites (Node, real HTTP against a production build, database checks) and 23 browser suites (Playwright with the installed Chrome, 7 of them also in Firefox). No unit-test framework is installed in the project. |

## Pages (18)

| Route | Module | Who | Main actions |
|---|---|---|---|
| `/login` | Sign-in | Everyone | Sign in, show/hide password, demo accounts (development builds only) |
| `/dashboard` | Dashboard | Admin, Employee | Stopwatch and project start, today's time, stage counts, recent time, alerts for failed emails (Admin), invoice and proposal figures (Admin) |
| `/projects` | Projects and tasks | Admin (all), Employee (assigned) | Create, edit, delete, stage, team, tasks (create/edit/delete/stage/budget), client updates, start timer on a project or task, search, filters, paging |
| `/clients` | Clients | Admin | Create, edit, activate/deactivate, delete, assign staff with per-project access, portal link, chat link, search, paging |
| `/employees` | Employees | Admin | Add, edit, reset password, role, calendar permission, client access, deactivate, delete |
| `/calendar` | Meetings | Admin, Employee (with calendar permission to create) | Create, edit, delete meetings with attendees and .ics invites, upcoming / past, search, client filter |
| `/time-sheet` | Timer and time sheet | Admin (team), Employee (own) | Stopwatch, manual time, date range and quick ranges, project and person filters, time by project and task, history with paging |
| `/screenshot` | Screenshots | Admin | Browse by date, person and project, preview, delete, bulk delete, retention cleanup, backup, capture settings |
| `/invoices` | Invoices | Admin | Create, edit and delete drafts, pull unbilled time, send (number), mark paid, void, client link, preview, status and client filters, search, bulk delete |
| `/invoices/[id]/preview` | Invoices | Admin | What the client sees |
| `/invoice/[token]` | Invoices | Client link | View, print |
| `/proposals` | Proposals | Admin | AI or manual draft, rich text editor, price table, edit draft, send (locks version), client link, preview, signed PDF, filters, bulk delete |
| `/proposals/[id]/preview` | Proposals | Admin | What the client sees |
| `/proposal/[token]` | Proposals | Client link | Read, sign (once), decline with reason, print |
| `/portal/[token]` | Client portal | Client link | Projects, stages, updates, chat with the team, attachments |
| `/mail` | Mail and reports | Admin | Automatic report schedule and recipients, SMTP settings and test, date-range report preview, link to the Time Sheet, send now, delivery log |
| `/office-timings` | Office hours | Admin (edit), Employee (read) | Hours per day, days off, timezone, automatic stop at closing time |
| `/settings` | Settings | Admin | Agency name, currency, logo, reply-to email, which emails are sent |

Every staff page also has the chat drawer, the timer bar, the profile editor (name, photo, password) and sign-out.

## API (54 route files)

| Area | Routes |
|---|---|
| Sign-in | `auth/login` POST, `auth/logout` POST, `auth/me` GET, `auth/profile` GET PATCH, `auth/session-status` GET |
| Clients | `clients` GET POST, `clients/[id]` GET PATCH DELETE (Admin) |
| Projects | `projects` GET POST, `projects/[id]` GET PATCH DELETE, `projects/[id]/sub-projects` GET POST, `.../[subId]` PATCH DELETE, `projects/[id]/updates` POST |
| Employees | `employees` GET POST, `employees/[id]` PATCH DELETE (Admin) |
| Time | `time` GET POST (START, PAUSE, RESUME, HEARTBEAT, STOP, MANUAL) |
| Meetings | `events` GET POST, `events/[id]` PUT DELETE |
| Invoices | `invoices` GET POST DELETE, `invoices/[id]` GET PATCH (UPDATE, SEND, PAY, VOID) DELETE, `invoices/[id]/link` POST, `invoice/[token]` GET |
| Proposals | `proposals` GET POST (incl. AI_DRAFT) DELETE, `proposals/[id]` GET PATCH DELETE, `proposals/[id]/link` POST, `proposals/[id]/pdf` GET, `proposal/[token]` GET POST PATCH, `proposal/[token]/pdf` GET |
| Chat | `chat/conversations` GET, `chat/messages` GET POST PATCH DELETE, `chat/unread` GET POST, `chat/socket-token` GET, `chat/attachments/[id]` GET |
| Portal | `portal/[token]` GET, `portal/[token]/chat` GET POST, `portal/[token]/attachments/[id]` GET |
| Screenshots | `screenshots` GET POST DELETE, `screenshots/[id]` DELETE, `screenshots/settings` GET PUT, `screenshots/cleanup` POST, `screenshots/backup` GET POST |
| Mail | `mail/settings` GET POST PUT, `mail/audit` GET, `mail/generate-report` POST, `mail/send-now` POST, `mail/send-report` POST, `mail/test-connection` POST, `mail/dispatch-check` GET POST |
| Settings and other | `settings` GET PATCH DELETE POST, `settings/branding` GET, `office-timings` GET PUT, `office-timings/cutoff-trigger` POST, `notifications/alerts` GET POST DELETE, `background/run` GET POST |

## Database (26 tables)

Account, User, Client, ClientAssignment, Project, SubProject (tasks), StatusUpdate, TimeEntry, Event, EventAttendee,
Proposal, ProposalVersion, ProposalSignature, AiGeneration, Invoice, InvoiceItem, Payment, Message, MessageRead,
Notification, AuditLog, OfficeSchedule, ScreenshotSetting, ScreenshotRecord, EmailScheduleSetting, EmailDeliveryLog.

## Interactive elements (counted in the source)

| Kind | In the source |
|---|---:|
| Buttons (`<button`) | 239 |
| Text and other inputs (`<input`) | 113 |
| Drop-downs (`<select`) | 36 |
| Multi-line fields (`<textarea`) | 11 |
| Forms (`<form`) | 23 |

Counts are of declarations; lists render some of them many times (a row of buttons per invoice, for example).
Forms that are opened from buttons (modals) are included.

## Forms (23)

Sign-in; New / Edit client (2); New / Edit project, New / Edit task, client update (4); Add / Edit employee;
New meeting, Edit meeting; Manual time; New / Edit invoice; New proposal, Edit proposal; Mail schedule and SMTP;
Office hours; Settings; Edit profile and password; Chat message; Portal chat; Proposal signing and decline (2).

## Features asked for in the audit brief that the application does not have

Not built, so not tested (none were invented): timesheet submit / approve / reject; partial payments; tax and discount
on invoices; editing or deleting a time entry; Excel or PDF export of reports (invoices and proposals print to PDF
from the browser; signed proposals download as PDF); a notification inbox; charts on the dashboard; task assignee,
priority and deadline; company sign-up; Manager and Super Admin roles; Google Meet link generation (a meeting link
is typed in).

## Test status per module

| Module | Admin | Employee | Other company / signed out | Suites |
|---|---|---|---|---|
| Sign-in and sessions | Tested | Tested | Tested | login, switch, security, audit, ui authui, switchui |
| Dashboard | Tested | Tested | n/a | ui dashui, e2e_admin, e2e_emp, sweep |
| Clients | Tested | Read of assigned only | Tested | crud, active, audit, ui formsui, addclientui, e2e_admin |
| Projects and tasks | Tested | Tested | Tested | crud, subtask, team, access, audit, ui subui, formsui |
| Employees | Tested | Refused | Tested | crud, audit, ui formsui, authui |
| Timer and time sheet | Tested | Tested | Tested | timer, gaps, audit, ui timerui, deviceui, timesummaryui, dateui |
| Screenshots | Tested | Refused | Tested | gaps, crud, ui sweep |
| Meetings | Tested | Tested | Tested | calaccess, calaccess2, meeting, ui calui3, caltimeui |
| Invoices | Tested | Refused | Tested | gaps, crud, slowdb, links, ui docui, optionsui, publicui |
| Proposals | Tested | Refused | Tested | features, crud, slowdb, links, ui e2e_proposal, docui, optionsui, publicui |
| Chat | Tested | Tested | Tested | chatfull, chatperf, socketconv, access, ui chatui |
| Client portal | n/a | n/a | Client link tested | features, links, ui publicui, e2e_emp |
| Mail and reports | Tested | Refused | Tested | gaps, ui mailui |
| Office hours | Tested | Read only | Tested | gaps, audit, ui authui |
| Settings | Tested | Refused | Tested | gaps, audit, ui sweep |
