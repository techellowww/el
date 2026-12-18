# Bug report

All bugs found in this audit (18 December 2026), and the ones found and fixed earlier in the same QA series
(12–17 December), with their regression checks. "Regression" names the suite and check IDs in
[QA_TEST_CASES.md](QA_TEST_CASES.md) that fail without the fix and pass with it.

Severity: **Critical** (data loss, account takeover, unusable), **High** (core function broken, permissions, money),
**Medium** (wrong workflow, broken interaction), **Low** (minor or cosmetic). Priority follows severity unless noted.

## Found and fixed in this audit

### BUG-14: Every Render deploy resets the live passwords, client links, stages and proposal status
- **Module:** Deployment / sign-in. **Severity:** Critical (if Render's `DATABASE_URL` is the live database). **Priority:** P1.
- **Steps:** deploy the backend on Render (`render.yaml` runs `npx tsx prisma/seed.ts` on every build).
- **Expected:** existing data untouched. **Actual:** the seed's upserts overwrote, on every deploy, the admin and
  employee passwords with `Password@123`, both demo clients' portal links with tokens whose raw values are in the
  source (so anyone reading the code could open those portals), the demo projects' stages and the demo proposal's status.
- **Root cause:** `prisma.*.upsert({ update: {...} })` with the seed values in `update`.
- **Fix:** every `update` is now `{}`: the seed only adds missing records. `backend/prisma/seed.ts`.
- **Retest:** code review of all 14 upserts (no test can run a Render deploy). **Action for you:** check which database
  Render uses; if it is the live one, change the two passwords and re-send both demo clients' portal links.

### BUG-15: Sessions stay valid after the password is changed
- **Module:** Sign-in. **Severity:** High.
- **Steps:** sign in on two browsers; change the password in one; use the other.
- **Expected:** the other browser must sign in again. **Actual:** it stayed signed in for up to 7 days.
- **Root cause:** a session was a signed token checked only for user, role and active status.
- **Fix:** new sessions carry a fingerprint of the password hash (`pv`); a different fingerprint ends the session, in the
  web app and in the chat server. The browser that made the change gets a fresh session. `lib/auth/token.ts`,
  `lib/auth/session.ts`, `lib/auth/requestAuth.ts`, `api/auth/login`, `api/auth/profile`, `backend/src/chat/socketServer.ts`.
- **Regression:** audit AU2–AU4, AU5d; ui authui AUI15–AUI16.

### BUG-16: Signing out did not end the session on the server
- **Module:** Sign-in. **Severity:** High.
- **Steps:** copy the `ch_session` cookie, sign out, use the copied cookie.
- **Expected:** refused. **Actual:** accepted until it expired (7 days).
- **Fix:** each session has an id (`jti`); signing out records it (audit log, action `LOGOUT`, entity `SESSION`), and a
  recorded id is refused by the web app and the chat server. `api/auth/logout`, `lib/auth/session.ts`, `socketServer.ts`.
- **Regression:** audit AU5, AU5c; login G13b; ui authui AUI11–AUI13.
- **Limit:** sessions issued before this release have no id or fingerprint and keep working until they expire (at most
  7 days); a schema change would be needed to end those at once.

### BUG-17: Any password was accepted, including "123456"
- **Module:** Sign-in, employees, settings, profile. **Severity:** High.
- **Fix:** one rule everywhere a password is set: 8–128 characters with letters and numbers, not a very common one.
  Forms show the rule. `lib/validation.ts` (`passwordProblem`), `api/employees`, `api/employees/[id]`, `api/settings`
  POST, `api/auth/profile`, `EditProfileModal.tsx`, `employees/page.tsx`.
- **Regression:** audit AU6a–AU8; ui formsui FU9. (Existing passwords are not affected.)

### BUG-18: A client could be given staff of another company
- **Module:** Clients / permissions. **Severity:** High.
- **Steps:** `POST /api/clients` with `assignedUserIds` holding another company's user id.
- **Expected:** ignored. **Actual:** the assignment was created, linking another company's employee to this client.
- **Fix:** only users of the same company are assigned (editing already checked this). `api/clients/route.ts`.
- **Regression:** audit CF11, CF16.

### BUG-19: Client form saved invalid, padded and duplicate data; quick double clicks made duplicates
- **Module:** Clients. **Severity:** Medium.
- **Actual:** saved `not-an-email`, `a@b`, phone `abc`, a name of spaces, a 5,000-character name, untrimmed values,
  the same email twice; five quick clicks made five clients.
- **Fix:** shared rules (trim; name 1–200; email valid, lower case; phone 7–15 digits; notes up to 5,000); one client
  per email in a company, checked under a lock so simultaneous requests cannot both pass (409 otherwise).
  `lib/validation.ts`, `api/clients`, `api/clients/[id]`, `lib/api.ts` (`errorResponse` answers 400/409 for input errors).
- **Regression:** audit CF1–CF15; ui formsui FU1–FU6.

### BUG-20: Projects accepted blank names, very long names, `javascript:` links and unknown stages
- **Module:** Projects. **Severity:** Medium (a `javascript:` staging link is shown as a link to staff and clients).
- **Fix:** name required (spaces do not count), up to 200; description up to 5,000; staging and live links must be
  http(s); stage must be Discovery, In Progress, Awaiting Review or Live. `api/projects`, `api/projects/[id]`.
- **Regression:** audit PF1–PF7; ui formsui FU7–FU8.

### BUG-21: Tasks accepted 5,000-character names and negative or huge budgets
- **Module:** Tasks. **Severity:** Low. **Fix:** same text rules; budget 0–100,000 hours; stage checked.
  `api/projects/[id]/sub-projects`, `.../[subId]`. **Regression:** audit TF1a–TF1e.

### BUG-22: Employees could be added with an invalid email or a blank name
- **Module:** Employees. **Severity:** Medium. **Fix:** email checked and lower-cased, name required, role must be
  ADMIN or EMPLOYEE. `api/employees`, `api/employees/[id]`, `api/settings` POST. **Regression:** audit EF1–EF7.

### BUG-23: The same manual time sent twice at once was saved twice
- **Module:** Time. **Severity:** Medium (double-counted hours). **Root cause:** overlap check, then insert, without a lock.
- **Fix:** the check and insert run under the same per-person lock as the timer. `api/time/route.ts`.
- **Regression:** audit TM1–TM4.

### BUG-24: Saving office hours with some fields left out reset the others to defaults
- **Module:** Office hours. **Severity:** Medium (working days and cutoff silently changed).
- **Fix:** fields not sent keep their saved values. `api/office-timings/route.ts`. **Regression:** audit SF3, SF4.

### BUG-25: No security headers; pages could be framed by other sites
- **Module:** Security. **Severity:** Medium (clickjacking). **Fix:** `X-Frame-Options: SAMEORIGIN`,
  `Content-Security-Policy: frame-ancestors 'self'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and no
  `X-Powered-By`. `next.config.ts`. **Regression:** audit HD1–HD4.

### BUG-26: A malformed sign-in request returned a server error with internal details
- **Module:** Sign-in. **Severity:** Low. **Fix:** 400 with a plain message; 500s no longer include the error text, code
  or name (they stay in the server log). Malformed bodies to the forms changed in this audit also give 400.
  `api/auth/login`, `lib/validation.ts` (`readJson`). **Regression:** audit AU9, AU10, ER1.

### BUG-27: Screenshot retention deleted screenshots whose backup had failed
- **Module:** Screenshots. **Severity:** Medium (data loss). **Fix:** with automatic backup on, only screenshots that
  were really copied are deleted; the rest wait for the next run. `services/screenshotCleanup.ts`.
- **Retest:** code path reviewed; the backup itself writes to the server's disk and is not exercised by the suites.

### BUG-28: The Time Sheet stopped at 2,000 entries without saying so
- **Module:** Time Sheet. **Severity:** Medium (totals too low for long ranges). **Fix:** the server reports when the list
  is cut, and the page says so above the totals. `api/time/route.ts`, `time-sheet/page.tsx`.
- **Retest:** type check and build; not reachable with the test data (no range has 2,000 entries).

### BUG-29: Invoices showed the app's internal monitoring notes to clients
- **Module:** Invoices. **Severity:** Medium. **Actual:** pulled time used descriptions such as
  "[Auto-stopped: 15 minutes of inactivity - no keyboard or mouse movement]" as the client's line text.
- **Fix:** the app's own tags (`[Overtime]`, `[Auto-stopped: …]`) are left out of invoice lines; the person's notes stay.
  `lib/utils/formatters.ts` (`clientFacingNotes`), `invoices/page.tsx`. **Regression:** ui optionsui I17.

### BUG-30: No way to see the typed password on the sign-in page
- **Module:** Sign-in. **Severity:** Low. **Fix:** show / hide button. `login/page.tsx`. **Regression:** ui authui AUI6.

### BUG-31: Known vulnerability in `ws` (memory exhaustion) in the chat server and client
- **Module:** Dependencies. **Severity:** High (denial of service of the chat server). **Fix:** `npm audit fix` in
  `frontend` and `backend` (ws 8.23.3; no breaking changes). **Remaining:** 4 advisories in Prisma's own build tool
  (`@prisma/config` → `effect`, `deepmerge-ts`), used only at build time; fixing them needs a Prisma upgrade.

## Found and fixed earlier in this QA series

| Bug | Module | Summary | Severity | Regression |
|---|---|---|---|---|
| BUG-01 | Sign-in | Demo password in the live site's public JavaScript, used by live accounts | Critical | security |
| BUG-02, 03 | Reports, mail log | Other companies' time and emails in the report and delivery log | High | gaps RP1–RP3, MA1 |
| BUG-04 | Invoices | The same time could be billed on two invoices | High | gaps IV14 |
| BUG-05, 11 | Tasks, clients | Raw SQL with a fixed schema name broke tasks and client delete | High | subtask, crud CL18 |
| BUG-06, 07, 08 | Invoices | Draft paid by API; double payments; invalid lines | Medium | gaps IV2–IV11 |
| BUG-09, 12 | Office hours, settings | Invalid times, timezones, names and emails saved | Medium | gaps OF2, SE2 |
| BUG-10 | Dashboard | Admin's "today" showed the whole team's time | Medium | dashui |
| BUG-13 | Sign-in | Account enumeration through lockout and timing | Low | security S3 |
| 16 Dec | Timer | A second browser showed the timer as stopped / stoppable | High | deviceui |
| 16 Dec | Dates | Past dates and start-after-end allowed in every module | Medium | dateui |
| 16 Dec | Mail | Report preview crashed; layout gap; Time Sheet button did nothing | High | mailui |
| 17 Dec | Invoices | Quantity 0.27 refused; Send failed on a slow database (5 s transaction limit); drafts could not be opened or edited | High | docui, optionsui, slowdb |
| 17 Dec | Proposals | AI button used a retired model; no retry on a dropped connection; no rich text; editor and price-field bugs | Medium | docui, optionsui, slowdb |
| 17 Dec | Calendar | End time not following the start; meetings created at past times and hidden; failed-invite message lost; multi-day end date not shown | High | caltimeui |
| 17 Dec | Time Sheet | Time by Project & Task layout | Low | timesummaryui |

## Not fixed (needs a decision, a schema change or the live environment)

| Item | Why it is open |
|---|---|
| Sessions issued before this release keep working until they expire (≤ 7 days) | Ending them at once needs a schema change (per-user session version) or rotating `JWT_SECRET`, which signs everyone out once |
| Other API routes still answer a malformed body with 500 (not changed in this audit: events, invoices, proposals, mail, screenshots, chat) | Low impact; the forms always send valid JSON. The same `readJson` helper can be applied route by route |
| Report day boundaries in the Mail date-range report use the server timezone (UTC on Vercel) | Changes which entries fall on a day for India; needs agreement on the expected day boundary |
| Screenshot backup on Vercel writes to temporary storage | Needs real storage (for example S3 or Drive) to be chosen |
| Screenshots, logos and attachments are stored in the database as data URLs | Works; grows the database. Needs file storage to be chosen |
| Live chat on Vercel falls back to polling every ~15 s | `NEXT_PUBLIC_CHAT_SERVER_URL` is not set at build time |
| 4 Prisma build-tool advisories | Prisma upgrade |
| Features listed in APPLICATION_INVENTORY.md as not in the application | Product decisions |
