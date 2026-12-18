# Final QA report: ClientHub

18 December 2026. Code at commit `24db316` plus the changes listed in section G (not committed or deployed yet).

## How this was tested

- **Where:** a production build of the code (`next build`, `next start`) on `localhost:3100`, against `el_app_qa`, a fresh copy
  of the local database made for each run, with the real chat server (`backend/dist`) on `localhost:5101`. Emails went to an
  SMTP address that does not exist, so nothing was sent.
- **The live site** (https://el-ka5y.vercel.app) was not used for testing that changes data: I don't enter passwords on
  live sites, and the tests create, send, pay and delete. On 17 December the live pages were checked read-only, signed in
  by you; that check found the 17 December fixes live. The fixes in this report are not deployed yet.
- **Browsers:** installed Google Chrome for all browser suites; installed Firefox 163 for the 7 newer suites. Safari
  was not available.
- **Roles:** Admin, Employee, an employee without access, another company's Admin and Employee, client links, and
  signed-out visitors. There are no other roles in the application.

## A. Application discovery

| | Count |
|---|---:|
| Modules | 15 (sign-in, dashboard, clients, projects and tasks, employees, timer and time sheet, screenshots, calendar, invoices, proposals, chat, client portal, mail and reports, office hours, settings) |
| Pages | 18 (13 staff pages, 3 client-link pages, 2 staff previews) |
| Routes | 18 page routes and 54 API route files (about 100 method handlers) |
| Forms | 23 |
| Interactive elements (declarations in the source) | 399: 239 buttons, 113 inputs, 36 drop-downs, 11 text areas |

Details: [APPLICATION_INVENTORY.md](APPLICATION_INVENTORY.md).

## B. Testing statistics

| Metric | Result |
|---|---|
| Total test cases (executed checks) | 1,364 (1,208 in Chrome and API, 156 in Firefox) |
| Passed | 1,364 |
| Failed | 0 |
| Blocked | See H: email delivery, the live site, real AI writing, Safari, cross-application input |
| Not tested | Features the application does not have (see inventory) |
| Bugs identified in this audit | 18 (BUG-14 to BUG-31) |
| Bugs fixed | 18 (BUG-31 partly: 4 build-tool advisories remain) |
| Bugs remaining open | 0 in the code; open items needing a decision are in H |
| Regression tests passed | 1,364 of 1,364 in the final run |

Earlier in this QA series (12–17 December) 13 further bugs and about 20 issues you reported were fixed; their checks are
part of the 1,364. Every check is listed in [QA_TEST_CASES.md](QA_TEST_CASES.md) with its steps and evidence.

## C. Module results

| Module | Admin | Employee | Other roles | Screen sizes | Issues found in this audit | Retest |
|---|---|---|---|---|---|---|
| Sign-in and sessions | Pass | Pass | Signed out, forged: pass | Pass | BUG-15, 16, 17, 26, 30 | Pass |
| Dashboard | Pass | Pass | n/a | Pass | none | Pass |
| Clients | Pass | Assigned only: pass | Other company: pass | Pass | BUG-18, 19 | Pass |
| Projects and tasks | Pass | Pass | Pass | Pass | BUG-20, 21 | Pass |
| Employees | Pass | Refused: pass | Pass | Pass | BUG-17, 22 | Pass |
| Timer and time sheet | Pass | Pass | Pass | Pass | BUG-23, 28 | Pass |
| Screenshots | Pass | Refused: pass | Pass | Pass | BUG-27 | Code review |
| Calendar | Pass | Pass | Pass | Pass | none | Pass |
| Invoices | Pass | Refused: pass | Client link: pass | Pass | BUG-29 | Pass |
| Proposals | Pass | Refused: pass | Client link: pass | Pass | none | Pass |
| Chat | Pass | Pass | Pass | Pass | BUG-15, 16 (chat server) | Pass |
| Client portal | n/a | n/a | Client link: pass | Pass | none | Pass |
| Mail and reports | Pass | Refused: pass | Pass | Pass | none | Pass |
| Office hours | Pass | Read only: pass | Pass | Pass | BUG-24 | Pass |
| Settings and security | Pass | Refused: pass | Pass | Pass | BUG-14, 25, 31 | Pass |

## D. Responsive testing

Every staff page as Admin and as Employee at 320, 375, 390, 430, 768, 1024, 1280, 1366, 1440 and 1920 pixels wide (240
page checks, with each page's New / Add forms opened), and the sign-in page, client portal, invoice and proposal links and
staff previews at the same ten sizes in Chrome and Firefox: **no failures**. No responsive fixes were needed in this
audit. Matrix: [RESPONSIVE_AUDIT.md](RESPONSIVE_AUDIT.md).

## E. Security

Critical: BUG-14 (deploy reset passwords and client links) fixed in code; BUG-01 (published password) needs your action
on the live accounts. High: BUG-15, 16, 17, 18, 31 fixed. Medium and low: BUG-20, 25, 26, 29 fixed. Nothing found in
access control between roles and companies, injection, client links or chat rooms. Details: [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

## F. Performance

| Finding | Status |
|---|---|
| Live API answers took 1.1–4.3 s each (17 Dec): the app runs in Vercel `iad1` (US East); the database region is unknown | Open: put the app and the database in the same region |
| Sending an invoice failed when the database was slow (5 s transaction limit) | Fixed 17 Dec: limit 30 s, less work inside the transaction; tested with 450 ms added to every query (`slowdb`) |
| Chat history and conversation lists (`chatperf`) | Within limits in the suite |
| Time Sheet loads up to 2,000 entries per request | Notice added when the limit is reached (BUG-28) |
| Duplicate requests from double clicks | Clients, employees, manual time, payments and sends are now safe (audit CF12, EF6, TM3; gaps IV11; slowdb SD6) |

Page load timings were not measured systematically (a local server is not comparable to Vercel).

## G. Code changes in this audit

| File | Why |
|---|---|
| `backend/prisma/seed.ts` | BUG-14: seed only adds missing records |
| `backend/src/chat/socketServer.ts` | BUG-15, 16: chat server refuses ended sessions |
| `frontend/src/lib/auth/token.ts`, `session.ts`, `requestAuth.ts`, `app/api/auth/login`, `logout`, `profile` | BUG-15, 16, 17, 26: password fingerprint and session id, sign-out recorded, password rule, no internal error details |
| `frontend/src/lib/validation.ts` (new), `lib/api.ts` | Shared input rules and 400 / 409 answers |
| `frontend/src/app/api/clients/route.ts`, `clients/[id]/route.ts` | BUG-18, 19 |
| `frontend/src/app/api/projects/route.ts`, `projects/[id]/route.ts`, `sub-projects/route.ts`, `sub-projects/[subId]/route.ts`, `projects/[id]/updates/route.ts` | BUG-20, 21 |
| `frontend/src/app/api/employees/route.ts`, `employees/[id]/route.ts`, `settings/route.ts` | BUG-17, 22 |
| `frontend/src/app/api/time/route.ts`, `app/time-sheet/page.tsx` | BUG-23, 28 |
| `frontend/src/app/api/office-timings/route.ts` | BUG-24 |
| `frontend/next.config.ts` | BUG-25 |
| `frontend/src/services/screenshotCleanup.ts` | BUG-27 |
| `frontend/src/lib/utils/formatters.ts`, `app/invoices/page.tsx` | BUG-29 |
| `frontend/src/app/login/page.tsx` | BUG-30 |
| `frontend/src/components/forms/EditProfileModal.tsx`, `app/employees/page.tsx` | Password rule shown in the forms |
| `frontend/package-lock.json`, `backend/package-lock.json` | BUG-31 |
| `qa/api/audit.test.js`, `qa/ui/authui.js`, `formsui.js`, `publicui.js` (new) | Regression tests for this audit |
| `qa/api/login.test.js`, `qa/ui/optionsui.js`, `sweep.js`, `run-ui.sh`, `run-api.sh`, `README.md`, `make-docs.js` (new), `make-log.js` (removed) | Sign-out now ends the session; invoice notes check; ten screen sizes; Firefox logs; documents |
| `QA_PROGRESS.md`, `QA_TEST_LOG.md` (removed) | Replaced by `qa/docs/` |

No database schema changes. API changes: new 400 / 409 answers for invalid or duplicate input; `GET /api/time` adds
`truncated`; `PATCH /api/office-timings` no longer resets fields that are not sent.

## H. Remaining issues and blocked tests

**Needs your action**
1. Change the live `admin@clienthub.local` and `employee@clienthub.local` passwords: the current one is published
   (BUG-01) and was pasted in chat on 18 December.
2. Find out which database Render's backend uses. If it is the live one, every past Render deploy reset those passwords
   and the demo clients' portal links (BUG-14): re-send those clients' links after deploying this fix.
3. Deploy these changes; everyone signed in before the deploy stays signed in until their session expires (at most 7 days).

**Blocked (not possible here)**
- Real email delivery (meeting invites, invoices, proposals, reports): no test mailbox; email content is tested, sending is not.
- The live site with saving actions; real AI writing (needs `ANTHROPIC_API_KEY`); Safari.
- Keyboard and mouse activity in other applications: a web page only sees its own tab; the server stops timers whose
  tab stops sending heartbeats (3 minutes). A desktop helper would be needed for true cross-application detection.
- A person clicking Cancel in the browser's screen-share picker (simulated by refusing the share).

**Open, needs a decision** (from BUG_REPORT.md): pre-release sessions until expiry; malformed bodies on some other
routes give 500; report day boundaries in UTC; screenshot backup and file storage on Vercel; chat server address on
Vercel; Prisma build-tool advisories; features the application does not have.

## I. Final application status

**INCOMPLETE.** Every test that could run here passed: 1,364 checks, 0 failures, after 18 fixes. No critical or high
issue is known to remain in the code. The status is not PASS because some required testing could not be done (section
H: email delivery, the live site, Safari, real AI). Also, the live accounts still use a published password until you
change them. This is not 100% coverage of everything a user can do; it covers the full inventory of modules, pages,
forms and roles listed in APPLICATION_INVENTORY.md.
