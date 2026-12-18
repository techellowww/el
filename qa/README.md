# QA suites

End-to-end checks for ClientHub. They run against a **throwaway copy** of the local database (`el_app_qa`), never the
live one, and every script refuses to start unless `DATABASE_URL` points at `el_app_qa`. Emails go to an SMTP server
that does not exist (`127.0.0.1:1`), so nothing is sent.

## Run everything

From Git Bash in the repository root:

```bash
cd qa/api && . ./env.sh
node clone.js drop; node clone.js     # copy el_app -> el_app_qa
node prep.js                          # turn scheduled emails off in the copy
node setpw.js                         # known test passwords in the copy (writes results/qa_users.json)
cd ../../frontend && npx next build && npx next start -p 3100 &      # app on the copy
cd ../qa/api && PORT=5101 CHAT_SERVER_PORT=5101 node chat-only-server.js &   # chat server on the copy
cd ../.. && bash qa/run-api.sh        # 21 API suites
bash qa/run-ui.sh                     # 23 browser suites (Playwright with installed Chrome)
SWEEP_VIEWS=all bash qa/run-ui.sh sweep   # every page at the ten audit screen sizes (320 to 1920 wide)
QA_BROWSER=firefox bash qa/run-ui.sh docui optionsui caltimeui timesummaryui authui formsui publicui   # installed Firefox
node qa/make-docs.js                  # writes qa/docs/QA_TEST_CASES.md, REGRESSION_REPORT.md, RESPONSIVE_AUDIT.md
```

Afterwards: stop both servers, `node qa/api/clone.js drop`, and rebuild `frontend` normally (`npx next build`)
so `.next` is not left pointing at the copy.

Run one suite: `bash qa/run-api.sh timer` or `bash qa/run-ui.sh timerui`.
`docui`, `optionsui` and `caltimeui` also run in the installed Firefox: `QA_BROWSER=firefox bash qa/run-ui.sh docui optionsui caltimeui`.
Logs, JSON results and screenshots go to `qa/results/` (not committed).

## Order matters

`crud` deletes seeded records and `access` deletes `proj-bakery-portal`, so they run after the suites that use them
(`run-api.sh` already orders them). Start from a fresh copy for a full run, and
restart the app on 3100 after replacing the copy: its open connections to the old one no longer work.

## Documents

`qa/docs/` holds the audit documents: APPLICATION_INVENTORY, QA_TEST_CASES, BUG_REPORT, RESPONSIVE_AUDIT,
SECURITY_AUDIT, REGRESSION_REPORT and FINAL_QA_REPORT. Three of them are generated from the run logs by `make-docs.js`;
rerun it after a test run. Firefox logs go to `qa/results/firefox/`.

After replacing the test copy, restart the app on 3100: its open connections to the old copy no longer work.
The chat server runs the compiled backend (`backend/dist`): after changing `backend/src`, run `npx tsc` in `backend`.

## What each suite covers

| Suite | Covers |
|---|---|
| `login` | Sign-in for both roles, cookie flags, wrong/unknown/empty, deactivated users, sign-out, simultaneous sign-in |
| `switch` | One browser holds one sign-in while a timer runs |
| `active` | Active/inactive clients and projects, for both roles and the chat server |
| `subtask` | Sub tasks with the timer and time totals |
| `team`, `access` | Project teams and per-project employee access, by address and through chat |
| `calaccess`, `calaccess2` | Calendar permission (`canManageCalendar`) |
| `timer` | Start, pause, resume, heartbeat, stale stop, parallel starts, office cutoff |
| `security` | Signed-out access, role escalation, other companies, tokens, lockout, account enumeration |
| `links` | Client links for invoices and proposals, staff previews |
| `features` | Client portal, attachments, rate limits, meetings and their emails, proposal PDFs, invoice numbering |
| `meeting`, `chatperf`, `socketconv`, `chatfull` | Meeting invites, chat speed, live chat rules |
| `gaps` | Invoice maths and validation, payments, double billing, reports and mail log per company, manual time, screenshots, alerts, settings, office timings, profile and password, injection |
| `slowdb` | Sending invoices and proposals over a slow database, AI proposal drafts (fake AI server; starts its own app on 3101) |
| `audit` | Sessions and passwords, every create form with bad / long / Unicode / HTML / SQL / duplicate input, other company's records, double submits, security headers, chat server sessions |
| `crud` | Create, read, update and delete in every module for Admin, Employee and another company |
| UI `e2e_admin`, `e2e_emp`, `e2e_proposal` | Main flows through the real pages |
| UI `calui3`, `switchui`, `chatui`, `subui` | Calendar, two-browser sign-in, live chat, sub tasks |
| UI `timerui` | Screen-share rules, refresh, tab close, failed stop, inactivity 10 + 5 minutes |
| UI `dateui` | Date fields: no past dates when planning, start never after end, history filters stop at today |
| UI `caltimeui` | Meeting times: the end follows the start, earlier end times are disabled, create / edit / delete for Admin and Employee |
| UI `timesummaryui` | Time Sheet "Time by Project & Task": totals, tasks, layout at four screen sizes |
| UI `mailui` | Mail page layout, report preview and its link to the Time Sheet |
| UI `docui` | Invoice quantities and prices, editing drafts, the proposal text editor, AI draft after a dropped connection |
| UI `optionsui` | Every button and option of Invoices and Proposals: CRUD, validation, links, filters, paging, bulk delete, editor tools, client signing and declining |
| UI `authui` | Sign-in form, show password, refresh, two tabs, sign-out, back button, forged cookie, password changed elsewhere, Employee on Admin pages |
| UI `formsui` | Client, project and employee forms: empty, invalid, duplicate, Unicode, HTML, double click |
| UI `publicui` | Sign-in page, client portal, invoice and proposal links and staff previews at the ten screen sizes |
| UI `dashui`, `xssui`, `sweep` | Dashboard figures against the database, HTML in names, every page at 3 screen sizes |
