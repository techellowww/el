# QA audit: progress, results and remaining work

Last updated: 2026-12-12. The per-check evidence is in [QA_TEST_LOG.md](QA_TEST_LOG.md), with one row per executed
check, its result and the source line that holds its steps. The suites themselves are in [qa/](qa/README.md).

## How this was tested, and what was not

- **Where:** a production build of the current code (`next build` + `next start`) on `localhost:3100`, against
  `el_app_qa`, a fresh copy of the local `el_app` database made for each full run, with the chat server on
  `localhost:5101`. Emails went to an SMTP address that does not exist, so nothing was sent.
- **Not on the live site.** https://el-ka5y.vercel.app is production. I did not sign in there: entering passwords
  on a live site is off-limits for me, and the tests create, change and delete records and trigger client emails.
  On the live site I only read public pages and public JavaScript files (see BUG-01).
- **Roles in the code:** `ADMIN` and `EMPLOYEE` per company (`Account`), plus clients through private links (portal,
  invoice, proposal). There is no Super Admin, Manager or Client login, so none were tested or invented.
- **Two companies** exist in the data (Acme `account-alpha`, Beta `account-beta`). Every cross-company test uses them.
- **Browser:** installed Google Chrome through Playwright, at desktop (1366), tablet (768) and phone (390) widths.
  Firefox and Safari were not tested.

## Module inventory

| Module | Pages | API | Notes |
|---|---|---|---|
| Sign-in and sessions | `/login` | `auth/login, logout, me, profile, session-status` | httpOnly JWT cookie, lockout, one sign-in per browser while a timer runs |
| Dashboard | `/dashboard` | reads clients, projects, time, invoices, proposals, alerts | Role-specific cards |
| Clients | `/clients` | `clients`, `clients/[id]` | Admin only; active/inactive; employee assignment with per-project access |
| Projects and sub tasks | `/projects` | `projects`, `projects/[id]`, `sub-projects`, `updates` | Team, stage, budget hours, client updates, project chat |
| Employees | `/employees` | `employees`, `employees/[id]` | Admin only; calendar permission; deactivate |
| Timer and time sheet | `/time-sheet`, timer in every page | `time` (START, PAUSE, RESUME, HEARTBEAT, STOP, MANUAL) | Screen share required; heartbeat; inactivity 10 + 5 min; office cutoff |
| Screenshots | `/screenshot` | `screenshots`, `[id]`, `settings`, `cleanup`, `backup` | Captured from the shared screen while a timer runs |
| Calendar | `/calendar` | `events`, `events/[id]` | Meetings with .ics invites, permission per employee |
| Invoices and payments | `/invoices`, `/invoices/[id]/preview`, `/invoice/[token]` | `invoices`, `[id]`, `link`, `invoice/[token]` | Draft, send (number), mark paid (one full payment), void |
| Proposals and signatures | `/proposals`, `/proposals/[id]/preview`, `/proposal/[token]` | `proposals`, `[id]`, `link`, `pdf`, `proposal/[token]` | Versions, signature, PDF with audit page |
| Chat | drawer in every page, client portal | `chat/*`, `portal/[token]/chat`, Socket.IO server | Client and project channels, attachments, unread counts |
| Client portal | `/portal/[token]` | `portal/[token]`, attachments, chat | No login, private link |
| Mail and reports | `/mail` | `mail/*` | Scheduled reports, date-range report, delivery log |
| Office timings | `/office-timings` | `office-timings`, `cutoff-trigger` | Hours per day, days off, timezone, cutoff |
| Settings | `/settings` | `settings`, `settings/branding` | Agency name, currency, logo, reply-to, email types |
| Alerts | dashboard banner | `notifications/alerts` | Failed emails: retry or dismiss |
| Background jobs | none | `background/run`, backend cron | Stale timers, cutoffs, reminders, email queue, proposal expiry |

**Requested but not in the application** (recorded, not built):
- timesheet submit / approve / reject
- partial payments, and editing or deleting payments
- tax and discount
- editing or deleting time entries
- task assignee, priority and deadline (sub tasks have a name, stage and description only)
- Excel or PDF export of reports
- company sign-up
- an in-app notification inbox (alerts cover failed emails only)
- Manager and Super Admin roles

## Results

### Final regression (fresh copy, build with all fixes)

**724 of 724 executed checks passed**: 523 API checks in 18 suites and 201 browser checks in 11 suites. Run summaries are in `qa/results/final-api.txt` and `final-ui.txt`.
Each check is listed in QA_TEST_LOG.md with its role, result and source line.

| Suite | Passed | Failed |
|---|---:|---:|
| access | 28 | 0 |
| active | 24 | 0 |
| calaccess | 14 | 0 |
| calaccess2 | 25 | 0 |
| chatfull | 21 | 0 |
| chatperf | 7 | 0 |
| crud | 170 | 0 |
| features | 39 | 0 |
| gaps | 53 | 0 |
| links | 16 | 0 |
| login | 24 | 0 |
| meeting | 3 | 0 |
| security | 37 | 0 |
| socketconv | 3 | 0 |
| subtask | 12 | 0 |
| switch | 15 | 0 |
| team | 8 | 0 |
| timer | 24 | 0 |
| ui-calui3 | 23 | 0 |
| ui-chatui | 7 | 0 |
| ui-dashui | 9 | 0 |
| ui-e2e_admin | 22 | 0 |
| ui-e2e_emp | 18 | 0 |
| ui-e2e_proposal | 12 | 0 |
| ui-subui | 6 | 0 |
| ui-sweep | 72 | 0 |
| ui-switchui | 11 | 0 |
| ui-timerui | 14 | 0 |
| ui-xssui | 7 | 0 |

Blocked or not tested: see "Remaining issues and limits" below. Nothing that ran was skipped or marked blocked.

## Bugs found

| Bug | Module | Description | Severity | Root cause | Status | Regression check |
|---|---|---|---|---|---|---|
| BUG-01 | Security / sign-in | The demo password `Password@123` is in the live site's public JavaScript (`/_next/static/immutable/chunks/2_xlml2i548h3.js`), and the live admin and employee accounts use it, so anyone can sign in as your admin | Critical | The quick-login helper kept the literal in production builds even though its buttons are hidden | **Fixed in code**; you still need to change both live passwords | Build output searched: string absent |
| BUG-02 | Reports | The date-range report (Mail page) included every company's time, employee names and emails | High | `getCustomReport` had no company filter | Fixed | `gaps` RP1–RP3 |
| BUG-03 | Mail log | The delivery log listed every company's emails and recipients | High | Query had no company filter | Fixed | `gaps` MA1 |
| BUG-04 | Invoices | The same time entry could be billed on two invoices | High | No check that time was already invoiced or locked | Fixed | `gaps` IV14, IV14b |
| BUG-05 | Sub tasks | Creating, editing and deleting sub tasks failed on a database whose schema is not named `clienthub` | High | Raw SQL with a hard-coded schema | Fixed | `subtask`, `subui`, run on a renamed schema |
| BUG-06 | Invoices | A draft could be marked paid through the API, giving a paid invoice with no number | Medium | No status check before paying | Fixed | `gaps` IV9 |
| BUG-07 | Invoices | Several "Mark paid" requests at once could each record a payment | Medium | Read-then-write without a conditional update | Fixed (found in code review, not reproduced before the fix) | `gaps` IV11 |
| BUG-08 | Invoices | Negative prices and quantities and fractional cents were accepted; a missing description, bad date, non-numeric price or huge amount returned raw database errors | Medium | No validation of line items | Fixed | `gaps` IV2–IV7b |
| BUG-09 | Office timings | Invalid times and unknown timezones were saved (e.g. `Mars/Olympus`), which breaks the timezone maths for timers and cutoffs | Medium | No validation | Fixed | `gaps` OF2, OF3 |
| BUG-10 | Dashboard | For an Admin, "Today's Hours" and "Today's logged time" showed the whole team's time (1:31:32) instead of their own (0:30:06) | Medium | The time list holds the whole team for Admins and was summed as-is | Fixed | UI `dashui` DB-admin-1/2 |
| BUG-11 | Client delete | Removing a client's sub tasks used raw SQL inside the delete transaction; on a failure the whole delete would abort | Medium | Same hard-coded schema; a failed statement aborts a Postgres transaction | Fixed | `crud` CL18 |
| BUG-12 | Settings | An empty agency name and an invalid reply-to email were saved | Low | No validation | Fixed | `gaps` SE2, SE3 |
| BUG-13 | Security / sign-in | Only existing emails locked after 5 failures, and unknown emails answered faster, which revealed which emails have accounts | Low | Failures recorded only for existing accounts; no password check for unknown emails | Fixed | `security` S3, S3b |

Test-side problems found and corrected along the way (not app bugs):
- **Suite order:** `crud` and `access` delete seeded projects that `active` relies on, so the run order changed.
- **Wrong expectations:** G10, T12, F24 and L15/L16 expected the wrong thing.
- **Stale data:** F26–F30 and S2 relied on settings and a password that the copy didn't have.

## Fixes implemented

| File | Change |
|---|---|
| `frontend/src/app/login/page.tsx` | The demo password exists only in development builds; production uses `NEXT_PUBLIC_DEMO_PASSWORD` if demo accounts are deliberately shown |
| `frontend/src/services/reportEngine.ts`, `app/api/mail/generate-report/route.ts` | Report takes the company id and filters by it |
| `frontend/src/app/api/mail/audit/route.ts` | Delivery log filtered by company |
| `frontend/src/services/invoiceService.ts` | Line validation (description, whole non-negative cents, quantity range, size limit, due date); time already invoiced cannot be added or sent again (checked under the per-company send lock); pay only a SENT invoice, claimed with a conditional update so it happens once |
| `frontend/src/app/api/office-timings/route.ts` | HH:MM and timezone validation |
| `frontend/src/app/api/settings/route.ts` | Body, name, currency and reply-to validation |
| `frontend/src/app/dashboard/page.tsx` | Today's time counts the signed-in person only |
| `frontend/src/app/api/auth/login/route.ts` | Unknown emails lock like real ones and take the same time to answer |
| `frontend/src/services/subProjectService.ts`, `app/api/clients/[id]/route.ts` | Prisma calls instead of raw SQL with a fixed schema name |
| `qa/` (new) | 18 API suites, 11 browser suites, runners, log generator |

No schema changes, no API contract changes beyond new 400 responses for invalid input.

## Security findings

| Finding | Status |
|---|---|
| BUG-01 demo password in public JS + used by live accounts | Code fixed. **Action for you:** change the live `admin@clienthub.local` and `employee@clienthub.local` passwords, then redeploy |
| BUG-02, BUG-03 cross-company data in report and mail log | Fixed |
| BUG-13 account enumeration through lockout and timing | Fixed (memory-based count for unknown emails, per server instance) |
| Signed-out access, role escalation, IDs of other companies, unsigned tokens, tampered tokens | Tested, no issue (`security`, `crud`, `access`, `gaps` IJ3) |
| SQL injection in search and names | Tested, stored as text (`gaps` IJ1, IJ2) |
| HTML/script in names, chat, proposals | Shown as text / stripped (`gaps` IJ4, UI `xssui`) |
| WebSocket auth and room access | Tested (`chatfull`, `access` P13, `socketconv`) |
| Not-found pages for staff previews return HTTP 200 | Next.js keeps 200 once a page streams; the page shows not-found and no data. Not changed |

## Remaining issues and limits

- **Live site not tested signed in** (see above). The same code was tested locally.
- **Inactivity in other applications:** a web page only sees keyboard and mouse input inside its own tab. The app
  detects input on its pages; it cannot see typing in other programs. The server cannot see input at all; it
  independently stops timers whose tab stops sending heartbeats (3 minutes) and at office closing time.
- **Screen-share "decline"** was simulated by making the browser refuse the share; a human clicking Cancel in
  Chrome's picker was not automated.
- **Report day boundaries** in the date-range report use the server's timezone (`setHours`) rather than the office
  timezone; on Vercel (UTC) a day starts 5½ hours later than in India. Low severity, not changed.
- **Office timings PUT** replaces the whole schedule; fields left out return to defaults. The page always sends all
  fields, so users are not affected.
- **Live chat on Vercel** falls back to checking every ~15 seconds because `NEXT_PUBLIC_CHAT_SERVER_URL` was not set
  at build time and no chat server is deployed.
- **Not covered:** Firefox and Safari, very large datasets (only chat speed was measured), real email delivery, the
  scheduler's screenshot retention purge.
- **Features listed above as not in the application** have no tests.

## Final status

Every module that exists was exercised for Admin, Employee, another company and signed-out visitors, through the API
and the real pages, with database checks. 13 bugs were found and fixed, 3 of them security issues (one critical).
After the fixes, all 724 checks in the final regression pass.
This is not 100% coverage: see the remaining issues and the requested features the application does not have.

## Next steps

1. Change the two live passwords (BUG-01) and redeploy with these fixes.
2. Decide whether to build the missing features (timesheet approvals, partial payments, time entry edit/delete).
3. Optional: the report timezone and the Vercel chat server address.
