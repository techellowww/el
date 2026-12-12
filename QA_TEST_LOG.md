# QA test log

Generated from the run logs in `qa/results` (2026-12-12 10:12 UTC).
Every row is a check that was executed. The source line holds the exact steps, the expected result and the database
checks; the log file in `qa/results/<suite>.log` holds the actual output. Screenshots: `qa/results/<suite>/`.

**724 of 724 checks passed.**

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

| Suite | ID | Check (expected result) | Role | Result | Detail on failure | Steps |
|---|---|---|---|---|---|---|
| access | P1 | Employee cannot open client details | Employee | Pass |  | qa/api/access.test.js:19 |
| access | P2 | Employee dropdown list has names only | Employee | Pass |  | qa/api/access.test.js:21 |
| access | P3 | Employee project list has no client email or notes | Employee | Pass |  | qa/api/access.test.js:23 |
| access | P4 | Existing assignment still gives all projects | Admin (API) | Pass |  | qa/api/access.test.js:24 |
| access | P5 | Employee cannot change access | Employee | Pass |  | qa/api/access.test.js:27 |
| access | P6 | Admin gives one project; another client's project is ignored | Admin | Pass |  | qa/api/access.test.js:30 |
| access | P7 | Employee sees only that project | Employee | Pass |  | qa/api/access.test.js:32 |
| access | P8 | Other project cannot be opened by address | Admin (API) | Pass |  | qa/api/access.test.js:33 |
| access | P9 | Time only on the given project | Admin (API) | Pass |  | qa/api/access.test.js:35 |
| access | P10 | No client update on the other project | Admin (API) | Pass |  | qa/api/access.test.js:36 |
| access | P11-page | Chat list (page): client and given project only | Admin (API) | Pass |  | qa/api/access.test.js |
| access | P11-live | Chat list (live): client and given project only | Admin (API) | Pass |  | qa/api/access.test.js |
| access | P12 | Other project's messages are refused | Admin (API) | Pass |  | qa/api/access.test.js:41 |
| access | P13 | Live chat: join and send refused on the other project, allowed on own | Admin (API) | Pass |  | qa/api/access.test.js:42 |
| access | P14 | Unread counts skip the other project | Admin (API) | Pass |  | qa/api/access.test.js:44 |
| access | P15 | Employee cannot book a meeting on the other project | Employee | Pass |  | qa/api/access.test.js:48 |
| access | P16 | Meeting on the other project does not invite or show to the employee | Employee | Pass |  | qa/api/access.test.js:50 |
| access | P17 | Meeting on the given project does | Admin (API) | Pass |  | qa/api/access.test.js:52 |
| access | P18 | Admin: each project lists its own team | Admin | Pass |  | qa/api/access.test.js:55 |
| access | P19 | Saving without a project choice keeps it | Admin (API) | Pass |  | qa/api/access.test.js:61 |
| access | P20 | Employees page shows the choice and the client's projects | Admin (API) | Pass |  | qa/api/access.test.js:64 |
| access | P21 | New project hidden when projects were picked | Admin (API) | Pass |  | qa/api/access.test.js:68 |
| access | P22 | Employee form changes the projects | Employee | Pass |  | qa/api/access.test.js:73 |
| access | P23 | Project moved to another client is no longer visible | Admin (API) | Pass |  | qa/api/access.test.js:77 |
| access | P24 | Deleting a picked project works | Admin (API) | Pass |  | qa/api/access.test.js:79 |
| access | P25 | No project chosen: no projects of that client | Admin (API) | Pass |  | qa/api/access.test.js:80 |
| access | P26 | All projects again | Admin (API) | Pass |  | qa/api/access.test.js:82 |
| access | P27 | New employee can be created with chosen projects | Employee | Pass |  | qa/api/access.test.js:85 |
| active | A1 | Employee cannot change a project's status | Employee | Pass |  | qa/api/active.test.js:19 |
| active | A2 | Employee cannot change a client's status | Employee | Pass |  | qa/api/active.test.js:21 |
| active | A3 | Admin marks a project inactive; nothing else changes | Admin | Pass |  | qa/api/active.test.js:25 |
| active | A4 | Hidden from the normal project list for both roles | Admin (API) | Pass |  | qa/api/active.test.js:26 |
| active | A5 | Projects page: Admin still sees it, Employee does not | Admin + Employee | Pass |  | qa/api/active.test.js:27 |
| active | A6 | The client's other project is not affected | Admin (API) | Pass |  | qa/api/active.test.js:28 |
| active | A7 | Timer cannot start on an inactive project | Admin (API) | Pass |  | qa/api/active.test.js:30 |
| active | A8 | Manual time is refused too | Admin (API) | Pass |  | qa/api/active.test.js:32 |
| active | A9 | Employee cannot open it by address | Employee | Pass |  | qa/api/active.test.js:33 |
| active | A10-admin | Project chat hidden (admin, page and live chat server) | Admin | Pass |  | qa/api/active.test.js |
| active | A10-emp | Project chat hidden (emp, page and live chat server) | Employee | Pass |  | qa/api/active.test.js |
| active | A11 | Client's project list counts active projects only | Admin (API) | Pass |  | qa/api/active.test.js:39 |
| active | A12 | Past time entries are kept in the Time Sheet | Admin (API) | Pass |  | qa/api/active.test.js:41 |
| active | A13 | Marked active again: back in the list | Admin (API) | Pass |  | qa/api/active.test.js:43 |
| active | A14 | Portal works while the client is active | Client link | Pass |  | qa/api/active.test.js:49 |
| active | A15 | Portal is closed while the client is inactive | Client link | Pass |  | qa/api/active.test.js:51 |
| active | A16 | Inactive client hidden from lists, with its projects | Admin (API) | Pass |  | qa/api/active.test.js:54 |
| active | A17 | Clients page: Admin still sees it, Employee does not | Admin + Employee | Pass |  | qa/api/active.test.js:55 |
| active | A18 | Employee cannot open it by address | Employee | Pass |  | qa/api/active.test.js:56 |
| active | A19 | Not shown on the Employees page | Admin (API) | Pass |  | qa/api/active.test.js:58 |
| active | A20 | Saving an employee keeps the hidden assignment | Employee | Pass |  | qa/api/active.test.js:61 |
| active | A21 | Client chat hidden | Admin (API) | Pass |  | qa/api/active.test.js:64 |
| active | A22 | Invoices stay in the Invoices page | Admin (API) | Pass |  | qa/api/active.test.js:66 |
| active | A23 | Active again: everything is back for the Employee | Employee | Pass |  | qa/api/active.test.js:68 |
| calaccess | C1 | Employee without calendar access cannot create a meeting | Employee | Pass |  | qa/api/calaccess.test.js:10 |
| calaccess | C2 | /api/auth/me says no access for that employee | Employee | Pass |  | qa/api/calaccess.test.js:12 |
| calaccess | C3 | Admins always have calendar access | Admin (API) | Pass |  | qa/api/calaccess.test.js:14 |
| calaccess | C4 | Admin can give an employee calendar access | Admin + Employee | Pass |  | qa/api/calaccess.test.js:17 |
| calaccess | C5 | Employees list shows the access | Admin (API) | Pass |  | qa/api/calaccess.test.js:19 |
| calaccess | C6 | Employee with access can create a meeting on their project | Employee | Pass |  | qa/api/calaccess.test.js:22 |
| calaccess | C7 | Employee with access can edit their own meeting | Employee | Pass |  | qa/api/calaccess.test.js:25 |
| calaccess | C8 | Employee cannot change calendar access themselves | Employee | Pass |  | qa/api/calaccess.test.js:28 |
| calaccess | C9 | After access is removed, editing is refused at once | Admin (API) | Pass |  | qa/api/calaccess.test.js:32 |
| calaccess | C10 | After access is removed, deleting is refused | Admin (API) | Pass |  | qa/api/calaccess.test.js:34 |
| calaccess | C11 | Employee without access still sees meetings they are in | Employee | Pass |  | qa/api/calaccess.test.js:36 |
| calaccess | C12 | Admin can still delete it | Admin | Pass |  | qa/api/calaccess.test.js:38 |
| calaccess | C13 | New employee can be created with calendar access ticked | Employee | Pass |  | qa/api/calaccess.test.js:42 |
| calaccess | C14 | New employee without the tick has no calendar access | Employee | Pass |  | qa/api/calaccess.test.js:44 |
| calaccess2 | E1 | With access, a meeting still needs a project | Admin (API) | Pass |  | qa/api/calaccess2.test.js:14 |
| calaccess2 | E2 | With access, cannot create on a project they are not on | Admin (API) | Pass |  | qa/api/calaccess2.test.js:16 |
| calaccess2 | E3 | With access, cannot attach a client they are not on | Admin (API) | Pass |  | qa/api/calaccess2.test.js:18 |
| calaccess2 | E4 | Admin creates a meeting with the employee invited | Admin + Employee | Pass |  | qa/api/calaccess2.test.js:22 |
| calaccess2 | E5 | With access, cannot edit the admin's meeting | Admin | Pass |  | qa/api/calaccess2.test.js:24 |
| calaccess2 | E6 | With access, cannot delete the admin's meeting | Admin | Pass |  | qa/api/calaccess2.test.js:26 |
| calaccess2 | E7 | Employee meeting is created and the project team is invited | Employee | Pass |  | qa/api/calaccess2.test.js:31 |
| calaccess2 | E8 | Another employee cannot edit it | Employee | Pass |  | qa/api/calaccess2.test.js:33 |
| calaccess2 | E9 | Admin of another account cannot edit it | Other company | Pass |  | qa/api/calaccess2.test.js:35 |
| calaccess2 | E10 | Admin of another account cannot delete it | Other company | Pass |  | qa/api/calaccess2.test.js:37 |
| calaccess2 | E11 | Admin of another account cannot change the access | Other company | Pass |  | qa/api/calaccess2.test.js:39 |
| calaccess2 | E12 | Signed out cannot create | Signed out | Pass |  | qa/api/calaccess2.test.js:41 |
| calaccess2 | E13 | Employee cannot grant themselves access | Employee | Pass |  | qa/api/calaccess2.test.js:43 |
| calaccess2 | E14 | Employee sees both meetings in their list | Employee | Pass |  | qa/api/calaccess2.test.js:46 |
| calaccess2 | E15 | Admin can edit the employee's meeting | Admin + Employee | Pass |  | qa/api/calaccess2.test.js:48 |
| calaccess2 | E16 | A non true/false value does not change the access | Admin (API) | Pass |  | qa/api/calaccess2.test.js:52 |
| calaccess2 | E17 | Saving other fields keeps the access | Admin (API) | Pass |  | qa/api/calaccess2.test.js:54 |
| calaccess2 | E18 | Create with "true" as text does not grant access | Admin (API) | Pass |  | qa/api/calaccess2.test.js:59 |
| calaccess2 | E19 | Deactivate then reactivate keeps the access | Admin (API) | Pass |  | qa/api/calaccess2.test.js:63 |
| calaccess2 | E20 | Made admin: shown with calendar access | Admin | Pass |  | qa/api/calaccess2.test.js:66 |
| calaccess2 | E21 | Back to employee with the box unticked: no access | Employee | Pass |  | qa/api/calaccess2.test.js:69 |
| calaccess2 | E22 | A new admin is stored without the flag but listed with access | Admin | Pass |  | qa/api/calaccess2.test.js:74 |
| calaccess2 | E23 | Audit log records access changes | Admin (API) | Pass |  | qa/api/calaccess2.test.js:77 |
| calaccess2 | E24 | Access removed: create refused with a readable message | Admin (API) | Pass |  | qa/api/calaccess2.test.js:82 |
| calaccess2 | E25 | Access removed: /api/auth/me reflects it | Admin (API) | Pass |  | qa/api/calaccess2.test.js:84 |
| chatfull | K1 | Both roles see the same team-wide (General) chat | Admin (API) | Pass |  | qa/api/chatfull.test.js:20 |
| chatfull | K2 | Employee message reaches the admin live | Admin + Employee | Pass |  | qa/api/chatfull.test.js:28 |
| chatfull | K3 | Admin message reaches the employee live | Admin + Employee | Pass |  | qa/api/chatfull.test.js:31 |
| chatfull | K4 | Admin sees the employee typing | Admin + Employee | Pass |  | qa/api/chatfull.test.js:36 |
| chatfull | K5 | Employee edits own message; admin sees the change live | Admin + Employee | Pass |  | qa/api/chatfull.test.js:40 |
| chatfull | K6 | Employee cannot edit the admin's message | Admin + Employee | Pass |  | qa/api/chatfull.test.js:44 |
| chatfull | K7 | Employee cannot delete the admin's message | Admin + Employee | Pass |  | qa/api/chatfull.test.js:47 |
| chatfull | K8 | Employee deletes own message; admin sees it removed live | Admin + Employee | Pass |  | qa/api/chatfull.test.js:50 |
| chatfull | K9 | Admin deletes own message; employee sees it removed live | Admin + Employee | Pass |  | qa/api/chatfull.test.js:53 |
| chatfull | K10 | Employee can send without the live connection (HTTP) | Employee | Pass |  | qa/api/chatfull.test.js:57 |
| chatfull | K11 | Admin reads it through HTTP history | Admin | Pass |  | qa/api/chatfull.test.js:60 |
| chatfull | K12 | Admin cannot rewrite an employee's message over HTTP | Admin + Employee | Pass |  | qa/api/chatfull.test.js:62 |
| chatfull | K13 | Employee edits own message over HTTP | Employee | Pass |  | qa/api/chatfull.test.js:64 |
| chatfull | K14 | Admin can remove an employee's message (moderation) | Admin + Employee | Pass |  | qa/api/chatfull.test.js:66 |
| chatfull | K15 | Admin unread count goes up when the employee writes | Admin + Employee | Pass |  | qa/api/chatfull.test.js:75 |
| chatfull | K16 | Opening the chat clears the admin unread count | Admin | Pass |  | qa/api/chatfull.test.js:77 |
| chatfull | K17 | Employee own message does not count as unread for them | Employee | Pass |  | qa/api/chatfull.test.js:79 |
| chatfull | K18 | Employee chat list has only their projects (admin sees more) | Admin + Employee | Pass |  | qa/api/chatfull.test.js:86 |
| chatfull | K19 | Employee cannot read another project's chat | Employee | Pass |  | qa/api/chatfull.test.js:89 |
| chatfull | K20 | Employee cannot post in another project's chat | Employee | Pass |  | qa/api/chatfull.test.js:91 |
| chatfull | K21 | Employee cannot join another project's chat live | Employee | Pass |  | qa/api/chatfull.test.js:93 |
| chatperf | C1 | Client chat unread = 2 (ignores own, deleted, internal note and already-read messages) | Admin (API) | Pass |  | qa/api/chatperf.test.js:29 |
| chatperf | C2 | Project chat unread = 2 (uses the client's read mark) | Admin (API) | Pass |  | qa/api/chatperf.test.js:30 |
| chatperf | C3 | Client chat total = 5 visible messages; newest is the last client-visible one | Admin (API) | Pass |  | qa/api/chatperf.test.js:34 |
| chatperf | C4 | Project chat total = 3, unread = 2, newest message correct | Admin (API) | Pass |  | qa/api/chatperf.test.js:35 |
| chatperf | C5 | An unassigned employee does not get counts for this client | Employee | Pass |  | qa/api/chatperf.test.js:38 |
| chatperf | C6 | Another account does not get counts for this client | Other company | Pass |  | qa/api/chatperf.test.js:40 |
| chatperf | C7 | Marking the chat read clears the client and project counts | Admin (API) | Pass |  | qa/api/chatperf.test.js:44 |
| crud | CL1 | Admin creates a client (with an assigned employee) | Admin + Employee | Pass |  | qa/api/crud.test.js:22 |
| crud | CL2 | Admin creates a client without a company and without assignees | Admin | Pass |  | qa/api/crud.test.js:25 |
| crud | CL3 | Admin client list includes both clients | Admin | Pass |  | qa/api/crud.test.js:30 |
| crud | CL4 | Admin reads a client by id | Admin | Pass |  | qa/api/crud.test.js:32 |
| crud | CL5 | Admin updates a client | Admin | Pass |  | qa/api/crud.test.js:34 |
| crud | CL6 | Employee list shows only assigned clients | Employee | Pass |  | qa/api/crud.test.js:36 |
| crud | CL7 | Employee cannot open client details (Admin only) | Admin + Employee | Pass |  | qa/api/crud.test.js:38 |
| crud | CL8 | Employee gets 404 for a client not assigned to them | Employee | Pass |  | qa/api/crud.test.js:40 |
| crud | CL9 | Employee cannot create clients | Employee | Pass |  | qa/api/crud.test.js:43 |
| crud | CL10 | Employee cannot edit even an assigned client | Employee | Pass |  | qa/api/crud.test.js:45 |
| crud | CL11 | Employee cannot change client assignments | Employee | Pass |  | qa/api/crud.test.js:47 |
| crud | CL12 | Employee cannot delete clients | Employee | Pass |  | qa/api/crud.test.js:49 |
| crud | CL13 | An unassigned employee gets 404 for the client | Employee | Pass |  | qa/api/crud.test.js:51 |
| crud | CL14 | Another account gets 404 for the client | Other company | Pass |  | qa/api/crud.test.js:53 |
| crud | CL15 | Another account cannot edit the client | Other company | Pass |  | qa/api/crud.test.js:55 |
| crud | CL16 | Another account cannot delete the client | Other company | Pass |  | qa/api/crud.test.js:57 |
| crud | CL17 | Another account's list does not contain our clients | Other company | Pass |  | qa/api/crud.test.js:59 |
| crud | PR1 | Admin creates a project | Admin | Pass |  | qa/api/crud.test.js:63 |
| crud | PR2 | Admin reads a project | Admin | Pass |  | qa/api/crud.test.js:68 |
| crud | PR3 | Admin updates a project stage | Admin | Pass |  | qa/api/crud.test.js:70 |
| crud | PR4 | Awaiting review is refused without a staging URL | Admin (API) | Pass |  | qa/api/crud.test.js:72 |
| crud | PR5 | Employee project list shows only assigned clients' projects | Employee | Pass |  | qa/api/crud.test.js:74 |
| crud | PR6 | Employee can open an assigned project | Employee | Pass |  | qa/api/crud.test.js:76 |
| crud | PR7 | Employee gets 404 for an unassigned project | Employee | Pass |  | qa/api/crud.test.js:78 |
| crud | PR8 | Employee cannot create projects | Employee | Pass |  | qa/api/crud.test.js:80 |
| crud | PR9 | Employee cannot edit projects | Employee | Pass |  | qa/api/crud.test.js:82 |
| crud | PR10 | Employee cannot delete projects | Employee | Pass |  | qa/api/crud.test.js:84 |
| crud | PR11 | Another account gets 404 for the project | Other company | Pass |  | qa/api/crud.test.js:86 |
| crud | PR12 | Another account cannot delete the project | Other company | Pass |  | qa/api/crud.test.js:88 |
| crud | SP1 | Admin creates a sub-project | Admin | Pass |  | qa/api/crud.test.js:92 |
| crud | SP2 | Admin updates a sub-project | Admin | Pass |  | qa/api/crud.test.js:95 |
| crud | SP3 | Employee can list sub-projects of an assigned project | Employee | Pass |  | qa/api/crud.test.js:97 |
| crud | SP4 | Employee gets 404 for sub-projects of an unassigned project | Employee | Pass |  | qa/api/crud.test.js:99 |
| crud | SP5 | Employee cannot create sub-projects | Employee | Pass |  | qa/api/crud.test.js:101 |
| crud | SP6 | Employee cannot edit sub-projects | Employee | Pass |  | qa/api/crud.test.js:103 |
| crud | SP7 | Employee cannot delete sub-projects | Employee | Pass |  | qa/api/crud.test.js:105 |
| crud | SP8 | Another account cannot edit the sub-project | Other company | Pass |  | qa/api/crud.test.js:107 |
| crud | SP9 | Admin deletes a sub-project | Admin | Pass |  | qa/api/crud.test.js:109 |
| crud | SU1 | Admin posts a status update | Admin | Pass |  | qa/api/crud.test.js:113 |
| crud | SU2 | Employee cannot post updates on an unassigned project | Employee | Pass |  | qa/api/crud.test.js:115 |
| crud | SU3 | Another account cannot post updates | Other company | Pass |  | qa/api/crud.test.js:117 |
| crud | EV1 | Admin creates an event | Admin | Pass |  | qa/api/crud.test.js:123 |
| crud | EV2 | Admin edits an event | Admin | Pass |  | qa/api/crud.test.js:126 |
| crud | EV3 | Employee sees the event on an assigned client | Employee | Pass |  | qa/api/crud.test.js:128 |
| crud | EV4 | Employee cannot edit someone else's event | Employee | Pass |  | qa/api/crud.test.js:130 |
| crud | EV5 | Employee cannot delete someone else's event | Employee | Pass |  | qa/api/crud.test.js:132 |
| crud | EV6a | Employee without calendar access cannot create a meeting | Employee | Pass |  | qa/api/crud.test.js:134 |
| crud | EV6 | Employee creates an event for an assigned client | Employee | Pass |  | qa/api/crud.test.js:137 |
| crud | EV7 | Employee edits their own event | Employee | Pass |  | qa/api/crud.test.js:140 |
| crud | EV8 | Employee cannot create an event for an unassigned client | Employee | Pass |  | qa/api/crud.test.js:143 |
| crud | EV14 | Another account cannot create an event linked to this account's client | Other company | Pass |  | qa/api/crud.test.js:146 |
| crud | PR14 | Another account cannot create a project under this account's client | Other company | Pass |  | qa/api/crud.test.js:149 |
| crud | EV9 | An unassigned employee does not see the client event | Employee | Pass |  | qa/api/crud.test.js:151 |
| crud | EV10 | Another account cannot edit the event | Other company | Pass |  | qa/api/crud.test.js:153 |
| crud | EV11 | Another account's calendar does not contain the event | Other company | Pass |  | qa/api/crud.test.js:155 |
| crud | EV12 | Employee deletes their own event | Employee | Pass |  | qa/api/crud.test.js:157 |
| crud | EV13 | Admin deletes an event | Admin | Pass |  | qa/api/crud.test.js:160 |
| crud | TI1 | Employee adds manual time on an assigned project | Employee | Pass |  | qa/api/crud.test.js:165 |
| crud | TI2 | Employee cannot log time on an unassigned project | Employee | Pass |  | qa/api/crud.test.js:167 |
| crud | TI3 | Employee cannot start a timer on an unassigned project | Employee | Pass |  | qa/api/crud.test.js:170 |
| crud | TI4 | Employee asking for the Admin's entries only gets their own | Admin + Employee | Pass |  | qa/api/crud.test.js:172 |
| crud | TI5 | Admin sees the employee's entry | Admin + Employee | Pass |  | qa/api/crud.test.js:174 |
| crud | TI6 | Another account sees none of this project's time | Other company | Pass |  | qa/api/crud.test.js:176 |
| crud | TI7 | Another account cannot log time on this project | Other company | Pass |  | qa/api/crud.test.js:178 |
| crud | PP1 | Admin creates a proposal | Admin | Pass |  | qa/api/crud.test.js:182 |
| crud | PP2 | Admin reads a proposal | Admin | Pass |  | qa/api/crud.test.js:185 |
| crud | PP3 | Admin edits a draft proposal | Admin | Pass |  | qa/api/crud.test.js:187 |
| crud | PP-emp-list | Employee cannot list proposals (or sees none of ours) | Employee | Pass |  | qa/api/crud.test.js |
| crud | PP-emp-get | Employee cannot open the proposal | Employee | Pass |  | qa/api/crud.test.js |
| crud | PP-emp-edit | Employee cannot edit the proposal | Employee | Pass |  | qa/api/crud.test.js |
| crud | PP-emp-create | Employee cannot create a proposal for this client | Employee | Pass |  | qa/api/crud.test.js |
| crud | PP-emp-del | Employee cannot delete the proposal | Employee | Pass |  | qa/api/crud.test.js |
| crud | PP-emp-pdf | Employee cannot download the proposal PDF | Employee | Pass |  | qa/api/crud.test.js |
| crud | PP-beta-list | Another account cannot list proposals (or sees none of ours) | Other company | Pass |  | qa/api/crud.test.js |
| crud | PP-beta-get | Another account cannot open the proposal | Other company | Pass |  | qa/api/crud.test.js |
| crud | PP-beta-edit | Another account cannot edit the proposal | Other company | Pass |  | qa/api/crud.test.js |
| crud | PP-beta-create | Another account cannot create a proposal for this client | Other company | Pass |  | qa/api/crud.test.js |
| crud | PP-beta-del | Another account cannot delete the proposal | Other company | Pass |  | qa/api/crud.test.js |
| crud | PP-beta-pdf | Another account cannot download the proposal PDF | Other company | Pass |  | qa/api/crud.test.js |
| crud | PP4 | Admin deletes a proposal | Admin | Pass |  | qa/api/crud.test.js:204 |
| crud | IN1 | Admin creates an invoice | Admin | Pass |  | qa/api/crud.test.js:208 |
| crud | IN2 | Admin reads an invoice | Admin | Pass |  | qa/api/crud.test.js:211 |
| crud | IN-emp-list | Employee cannot list invoices (or sees none of ours) | Employee | Pass |  | qa/api/crud.test.js |
| crud | IN-emp-get | Employee cannot open the invoice | Employee | Pass |  | qa/api/crud.test.js |
| crud | IN-emp-edit | Employee cannot change the invoice | Employee | Pass |  | qa/api/crud.test.js |
| crud | IN-emp-create | Employee cannot create an invoice for this client | Employee | Pass |  | qa/api/crud.test.js |
| crud | IN-emp-del | Employee cannot delete the invoice | Employee | Pass |  | qa/api/crud.test.js |
| crud | IN-emp-del2 | Employee cannot delete the invoice by id | Employee | Pass |  | qa/api/crud.test.js |
| crud | IN-beta-list | Another account cannot list invoices (or sees none of ours) | Other company | Pass |  | qa/api/crud.test.js |
| crud | IN-beta-get | Another account cannot open the invoice | Other company | Pass |  | qa/api/crud.test.js |
| crud | IN-beta-edit | Another account cannot change the invoice | Other company | Pass |  | qa/api/crud.test.js |
| crud | IN-beta-create | Another account cannot create an invoice for this client | Other company | Pass |  | qa/api/crud.test.js |
| crud | IN-beta-del | Another account cannot delete the invoice | Other company | Pass |  | qa/api/crud.test.js |
| crud | IN-beta-del2 | Another account cannot delete the invoice by id | Other company | Pass |  | qa/api/crud.test.js |
| crud | IN4 | Admin sends the invoice | Admin | Pass |  | qa/api/crud.test.js:228 |
| crud | IN5 | A sent invoice cannot be edited | Admin (API) | Pass |  | qa/api/crud.test.js:230 |
| crud | IN6 | Admin marks the invoice paid | Admin | Pass |  | qa/api/crud.test.js:232 |
| crud | IN7 | A paid invoice cannot be deleted (409) - numbers stay gapless | Admin (API) | Pass |  | qa/api/crud.test.js:235 |
| crud | IN9 | Bulk delete keeps sent/paid invoices and reports them as skipped | Admin (API) | Pass |  | qa/api/crud.test.js:237 |
| crud | IN8 | Admin deletes a draft invoice | Admin | Pass |  | qa/api/crud.test.js:241 |
| crud | EM1 | Admin creates an employee (with a client assignment) | Admin + Employee | Pass |  | qa/api/crud.test.js:245 |
| crud | EM2 | Admin lists employees with emails | Admin | Pass |  | qa/api/crud.test.js:248 |
| crud | EM3 | Admin edits an employee and their assignments | Admin + Employee | Pass |  | qa/api/crud.test.js:250 |
| crud | EM4 | A duplicate email is refused | Admin (API) | Pass |  | qa/api/crud.test.js:252 |
| crud | EM5 | Employee only gets a minimal teammate list (no emails, no clients) | Employee | Pass |  | qa/api/crud.test.js:254 |
| crud | EM6 | Employee cannot create users | Employee | Pass |  | qa/api/crud.test.js:257 |
| crud | EM7 | Employee cannot promote themselves to Admin | Admin + Employee | Pass |  | qa/api/crud.test.js:260 |
| crud | EM8 | Employee cannot deactivate a teammate | Employee | Pass |  | qa/api/crud.test.js:262 |
| crud | EM9 | Employee cannot delete a teammate | Employee | Pass |  | qa/api/crud.test.js:264 |
| crud | EM10 | Profile update cannot change role, account or login email | Admin (API) | Pass |  | qa/api/crud.test.js:267 |
| crud | EM11 | Another account cannot edit this account's employee | Other company | Pass |  | qa/api/crud.test.js:269 |
| crud | EM12 | Another account cannot delete this account's employee | Other company | Pass |  | qa/api/crud.test.js:271 |
| crud | EM13 | Admin deactivates an employee | Admin + Employee | Pass |  | qa/api/crud.test.js:273 |
| crud | EM14 | The only Admin cannot demote themselves (account keeps an Admin) | Admin | Pass |  | qa/api/crud.test.js:277 |
| crud | EM16 | An unknown role is refused | Admin (API) | Pass |  | qa/api/crud.test.js:279 |
| crud | EM17 | The only Admin cannot deactivate themselves | Admin | Pass |  | qa/api/crud.test.js:283 |
| crud | EM15 | Admin deletes (removes) an employee | Admin + Employee | Pass |  | qa/api/crud.test.js:285 |
| crud | ST1 | Admin reads settings | Admin | Pass |  | qa/api/crud.test.js:289 |
| crud | ST2 | Employee cannot read agency settings | Employee | Pass |  | qa/api/crud.test.js:291 |
| crud | ST3 | Employee cannot change agency settings | Employee | Pass |  | qa/api/crud.test.js:293 |
| crud | ST4 | Employee cannot create users through settings | Employee | Pass |  | qa/api/crud.test.js:296 |
| crud | ST5 | Employee cannot delete the agency logo | Employee | Pass |  | qa/api/crud.test.js:298 |
| crud | ST6 | Employee can read public branding (name/logo for the sidebar) | Employee | Pass |  | qa/api/crud.test.js:300 |
| crud | ST7 | Another account's settings are its own | Other company | Pass |  | qa/api/crud.test.js:302 |
| crud | OT1 | Employee can read office timings (needed for the timer) | Employee | Pass |  | qa/api/crud.test.js:306 |
| crud | OT2 | Employee cannot change office timings | Employee | Pass |  | qa/api/crud.test.js:308 |
| crud | OT3 | Employee cannot trigger the office cutoff | Employee | Pass |  | qa/api/crud.test.js:310 |
| crud | AD GET /api/mail/settings | Employee is refused GET /api/mail/settings | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD PUT /api/mail/settings | Employee is refused PUT /api/mail/settings | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD GET /api/mail/audit | Employee is refused GET /api/mail/audit | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD POST /api/mail/send-now | Employee is refused POST /api/mail/send-now | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD POST /api/mail/generate-report | Employee is refused POST /api/mail/generate-report | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD POST /api/mail/send-report | Employee is refused POST /api/mail/send-report | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD POST /api/mail/test-connection | Employee is refused POST /api/mail/test-connection | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD GET /api/notifications/alerts | Employee is refused GET /api/notifications/alerts | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD POST /api/notifications/alerts | Employee is refused POST /api/notifications/alerts | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD DELETE /api/notifications/alerts | Employee is refused DELETE /api/notifications/alerts | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD PUT /api/screenshots/settings | Employee is refused PUT /api/screenshots/settings | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD POST /api/screenshots/cleanup | Employee is refused POST /api/screenshots/cleanup | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD GET /api/screenshots/backup | Employee is refused GET /api/screenshots/backup | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD POST /api/screenshots/backup | Employee is refused POST /api/screenshots/backup | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD DELETE /api/screenshots | Employee is refused DELETE /api/screenshots | Employee | Pass |  | qa/api/crud.test.js |
| crud | AD POST /api/background/run | Employee is refused POST /api/background/run | Employee | Pass |  | qa/api/crud.test.js |
| crud | SS1 | Employee cannot see other people's screenshots | Employee | Pass |  | qa/api/crud.test.js:324 |
| crud | CH1 | Employee can open the chat of an assigned client | Employee | Pass |  | qa/api/crud.test.js:328 |
| crud | CH2 | Employee cannot open the chat of an unassigned client | Employee | Pass |  | qa/api/crud.test.js:330 |
| crud | CH3 | Employee cannot post in an unassigned client chat | Employee | Pass |  | qa/api/crud.test.js:332 |
| crud | CH4 | Admin posts in a client chat (client has no company) | Admin | Pass |  | qa/api/crud.test.js:334 |
| crud | CH5 | Employee cannot edit someone else's message | Employee | Pass |  | qa/api/crud.test.js:338 |
| crud | CH6 | Employee cannot delete someone else's message | Employee | Pass |  | qa/api/crud.test.js:340 |
| crud | CH7 | Another account cannot open this client's chat | Other company | Pass |  | qa/api/crud.test.js:342 |
| crud | NA /api/clients | Signed-out request to /api/clients is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/projects | Signed-out request to /api/projects is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/events | Signed-out request to /api/events is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/time | Signed-out request to /api/time is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/proposals | Signed-out request to /api/proposals is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/invoices | Signed-out request to /api/invoices is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/employees | Signed-out request to /api/employees is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/settings | Signed-out request to /api/settings is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/office-timings | Signed-out request to /api/office-timings is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/mail/settings | Signed-out request to /api/mail/settings is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/screenshots | Signed-out request to /api/screenshots is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/chat/conversations | Signed-out request to /api/chat/conversations is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/clients/84b19628-cc5c-4453-83cf-828b8bdd3aa1 | Signed-out request to /api/clients/84b19628-cc5c-4453-83cf-828b8bdd3aa1 is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA /api/projects/85fc6f88-4913-4de9-8916-70a908ad3c22 | Signed-out request to /api/projects/85fc6f88-4913-4de9-8916-70a908ad3c22 is refused | Signed out | Pass |  | qa/api/crud.test.js |
| crud | NA-post | Signed-out user cannot create a client | Signed out | Pass |  | qa/api/crud.test.js:350 |
| crud | PG emp /invoices/db24c74b-f549-4c1b-97e4-717a788f1987/preview | emp gets no invoice data from the staff preview URL | Employee | Pass |  | qa/api/crud.test.js |
| crud | PG emp2 /invoices/db24c74b-f549-4c1b-97e4-717a788f1987/preview | emp2 gets no invoice data from the staff preview URL | Admin (API) | Pass |  | qa/api/crud.test.js |
| crud | PR13 | Admin deletes a project | Admin | Pass |  | qa/api/crud.test.js:361 |
| crud | CL18 | Admin deletes a client | Admin | Pass |  | qa/api/crud.test.js:363 |
| features | F1 | QA client created with a one-time portal link | Client link | Pass |  | qa/api/features.test.js:47 |
| features | F2 | QA project created | Admin (API) | Pass |  | qa/api/features.test.js:50 |
| features | F3 | Project cannot move to Awaiting review without a staging URL | Admin (API) | Pass |  | qa/api/features.test.js:52 |
| features | F4 | Assigning an employee to a client queues the "assigned to a client" email | Employee | Pass |  | qa/api/features.test.js:59 |
| features | F5 | Turning the email off in Settings stops it | Admin (API) | Pass |  | qa/api/features.test.js:65 |
| features | F6 | Staff can send a message with a file attachment | Admin (API) | Pass |  | qa/api/features.test.js:71 |
| features | F7 | Attachment downloads for staff with the right file type | Admin (API) | Pass |  | qa/api/features.test.js:73 |
| features | F8 | Assigned employee can download the attachment | Employee | Pass |  | qa/api/features.test.js:75 |
| features | F9 | Another account cannot download the attachment | Other company | Pass |  | qa/api/features.test.js:77 |
| features | F10 | Attachment download requires a login | Admin (API) | Pass |  | qa/api/features.test.js:79 |
| features | F11 | External attachment URLs are refused | Admin (API) | Pass |  | qa/api/features.test.js:81 |
| features | F12 | Disallowed file types (HTML) are refused | Admin (API) | Pass |  | qa/api/features.test.js:83 |
| features | F13 | Files over 10 MB are refused | Admin (API) | Pass |  | qa/api/features.test.js:86 |
| features | F14 | Staff can post an internal note in a client chat | Admin (API) | Pass |  | qa/api/features.test.js:91 |
| features | F15 | Staff chat history shows the internal note, flagged | Admin (API) | Pass |  | qa/api/features.test.js:93 |
| features | F16 | The client portal never shows internal notes | Client link | Pass |  | qa/api/features.test.js:95 |
| features | F17 | Portal shows staff attachments through the portal-token route | Client link | Pass |  | qa/api/features.test.js:96 |
| features | F18 | Opening the portal chat records that the client has read it | Client link | Pass |  | qa/api/features.test.js:101 |
| features | F19 | Client can send a file and tag the message to one of their projects | Admin (API) | Pass |  | qa/api/features.test.js:105 |
| features | F20 | Client can download attachments with their link | Admin (API) | Pass |  | qa/api/features.test.js:107 |
| features | F21 | A wrong portal link cannot download attachments | Client link | Pass |  | qa/api/features.test.js:109 |
| features | F22 | A client cannot tag a message to another client's project | Admin (API) | Pass |  | qa/api/features.test.js:112 |
| features | F23 | Client cannot attach external/script URLs | Admin (API) | Pass |  | qa/api/features.test.js:114 |
| features | F24 | Portal link is rate limited (20 messages a minute, counting earlier ones) | Client link | Pass |  | qa/api/features.test.js:118 |
| features | F25 | Wrong or guessed portal links are refused (404) | Client link | Pass |  | qa/api/features.test.js:120 |
| features | F26 | Creating a meeting sends invites to the employee and the client | Employee | Pass |  | qa/api/features.test.js:134 |
| features | F27 | An employee cannot change someone else's meeting | Employee | Pass |  | qa/api/features.test.js:136 |
| features | F28 | Changing a meeting emails every attendee an updated .ics | Admin (API) | Pass |  | qa/api/features.test.js:140 |
| features | F29 | Meeting update rejects an end time before the start | Admin (API) | Pass |  | qa/api/features.test.js:142 |
| features | F30 | Deleting an upcoming meeting emails a cancellation .ics | Admin (API) | Pass |  | qa/api/features.test.js:146 |
| features | F31 | Admin can download the signed proposal PDF with its audit page | Admin | Pass |  | qa/api/features.test.js:152 |
| features | F32 | Employees cannot download proposal PDFs | Admin (API) | Pass |  | qa/api/features.test.js:154 |
| features | F33 | Another account cannot download the PDF | Other company | Pass |  | qa/api/features.test.js:156 |
| features | F34 | A guessed proposal link cannot download a PDF | Admin (API) | Pass |  | qa/api/features.test.js:158 |
| features | F35 | Proposal HTML is stored without scripts, event handlers or javascript: links | Admin (API) | Pass |  | qa/api/features.test.js:167 |
| features | F36 | Employees cannot open proposals | Admin (API) | Pass |  | qa/api/features.test.js:169 |
| features | F37 | 4 invoices sent at the same moment get consecutive numbers with no gaps or duplicates | Admin (API) | Pass |  | qa/api/features.test.js:181 |
| features | F38 | Sending copies the logo onto the invoice (snapshot field present) | Admin (API) | Pass |  | qa/api/features.test.js:183 |
| features | F40 | With meeting emails off in Settings, no invite is queued | Admin (API) | Pass |  | qa/api/features.test.js:191 |
| gaps | IV1 | Totals: 2 x 150.00 + 1 x 25.50 = 325.50, saved the same in the database | Admin (API) | Pass |  | qa/api/gaps.test.js:23 |
| gaps | IV2 | Negative price is refused and nothing is saved | Admin (API) | Pass |  | qa/api/gaps.test.js:31 |
| gaps | IV3 | Fractional cents are refused | Admin (API) | Pass |  | qa/api/gaps.test.js:32 |
| gaps | IV4 | A line without a description is refused with a clear message | Admin (API) | Pass |  | qa/api/gaps.test.js:33 |
| gaps | IV5 | An invalid due date is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:34 |
| gaps | IV6 | An absurdly large amount is refused (no database overflow) | Admin (API) | Pass |  | qa/api/gaps.test.js:35 |
| gaps | IV7 | A negative quantity is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:36 |
| gaps | IV7b | A price that is not a number is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:37 |
| gaps | IV8 | A malformed request body gets 400, not a server error | Admin (API) | Pass |  | qa/api/gaps.test.js:39 |
| gaps | IV9 | A draft cannot be marked paid (it has no invoice number yet) | Admin (API) | Pass |  | qa/api/gaps.test.js:44 |
| gaps | IV10 | Sending gives the next invoice number and status SENT | Admin (API) | Pass |  | qa/api/gaps.test.js:49 |
| gaps | IV11 | Three "Mark paid" clicks at once record exactly one payment of the full amount | Admin (API) | Pass |  | qa/api/gaps.test.js:53 |
| gaps | IV12a | A paid invoice cannot be voided | Admin (API) | Pass |  | qa/api/gaps.test.js:56 |
| gaps | IV12b | A void invoice cannot be paid or sent again | Admin (API) | Pass |  | qa/api/gaps.test.js:63 |
| gaps | IV13 | An unknown action is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:65 |
| gaps | IV14 | Time already on a sent invoice cannot be billed on a second one | Admin (API) | Pass |  | qa/api/gaps.test.js:79 |
| gaps | IV14b | Of two drafts holding the same time, only the first can be sent | Admin (API) | Pass |  | qa/api/gaps.test.js:89 |
| gaps | IV15 | Another company cannot invoice this company's client | Other company | Pass |  | qa/api/gaps.test.js:91 |
| gaps | RP1 | Report total equals the database total for this company only | Admin (API) | Pass |  | qa/api/gaps.test.js:101 |
| gaps | RP2 | Report lists no other company's employees | Other company | Pass |  | qa/api/gaps.test.js:102 |
| gaps | RP3 | The other company's report has none of this company's people | Other company | Pass |  | qa/api/gaps.test.js:105 |
| gaps | RP4 | Report refuses bad dates, reversed ranges, missing dates and employees | Admin (API) | Pass |  | qa/api/gaps.test.js:112 |
| gaps | MA1 | Mail log shows only this company's emails | Admin (API) | Pass |  | qa/api/gaps.test.js:117 |
| gaps | TM1 | Manual time refuses zero, negative, fractional, future, invalid-date and over-24h entries | Admin (API) | Pass |  | qa/api/gaps.test.js:131 |
| gaps | TM2 | A valid entry is saved with matching start, end and duration | Admin (API) | Pass |  | qa/api/gaps.test.js:134 |
| gaps | TM3 | An entry overlapping your own time is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:136 |
| gaps | TM4 | Another person's time at the same hour does not count as overlap | Admin (API) | Pass |  | qa/api/gaps.test.js:138 |
| gaps | TM5 | Unknown project is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:140 |
| gaps | TM6 | Time on another company's project is refused | Other company | Pass |  | qa/api/gaps.test.js:144 |
| gaps | TM7 | Employee time list holds only their own entries | Employee | Pass |  | qa/api/gaps.test.js:148 |
| gaps | SC1 | A screenshot for a stopped entry is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:153 |
| gaps | SC2 | Employee uploads a screenshot for their running timer; saved against them and that entry | Employee | Pass |  | qa/api/gaps.test.js:159 |
| gaps | SC3 | The same interval uploaded twice keeps one record | Admin (API) | Pass |  | qa/api/gaps.test.js:161 |
| gaps | SC4 | A colleague cannot add screenshots to someone else's timer | Employee | Pass |  | qa/api/gaps.test.js:163 |
| gaps | SC5 | Admin sees it; a colleague and another company do not | Other company | Pass |  | qa/api/gaps.test.js:167 |
| gaps | SC6 | Employees and other companies cannot delete it | Admin (API) | Pass |  | qa/api/gaps.test.js:170 |
| gaps | SC7 | Admin deletes it and it leaves the list | Admin | Pass |  | qa/api/gaps.test.js:173 |
| gaps | NT1 | Failed emails show as alerts for this company only | Admin (API) | Pass |  | qa/api/gaps.test.js:181 |
| gaps | NT2 | Dismiss clears the alerts and they stay cleared after reload | Admin (API) | Pass |  | qa/api/gaps.test.js:184 |
| gaps | SE1 | Agency name and currency save and come back on reload | Admin (API) | Pass |  | qa/api/gaps.test.js:193 |
| gaps | SE2 | An invalid reply-to email is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:195 |
| gaps | SE3 | An empty agency name is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:197 |
| gaps | OF1 | Office hours, working days and timezone save and come back on reload | Admin (API) | Pass |  | qa/api/gaps.test.js:205 |
| gaps | OF2 | Invalid time, unknown timezone and no working days are refused | Admin (API) | Pass |  | qa/api/gaps.test.js:211 |
| gaps | OF3 | A refused change leaves the saved hours unchanged | Admin (API) | Pass |  | qa/api/gaps.test.js:213 |
| gaps | PR1 | Profile changes save to the database | Admin (API) | Pass |  | qa/api/gaps.test.js:219 |
| gaps | PR2 | Password change refuses a wrong current password, a too-short one and a missing current one | Admin (API) | Pass |  | qa/api/gaps.test.js:225 |
| gaps | PR2b | After those refusals the old password still works | Admin (API) | Pass |  | qa/api/gaps.test.js:226 |
| gaps | PR3 | Password change works: the new one signs in, the old one does not | Admin (API) | Pass |  | qa/api/gaps.test.js:228 |
| gaps | IJ1 | SQL in a search box is treated as text | Admin (API) | Pass |  | qa/api/gaps.test.js:236 |
| gaps | IJ2 | A client name with SQL and HTML is stored exactly as typed; nothing runs | Admin (API) | Pass |  | qa/api/gaps.test.js:240 |
| gaps | IJ4 | Scripts, event handlers and javascript: links are stripped from a proposal, saved and as the client sees it | Admin (API) | Pass |  | qa/api/gaps.test.js:252 |
| gaps | IJ3 | An unsigned ("alg: none") token is refused | Admin (API) | Pass |  | qa/api/gaps.test.js:255 |
| links | L1 | A draft invoice has no client link to reissue (400) | Client link | Pass |  | qa/api/links.test.js:13 |
| links | L2 | The link created at send time opens the invoice | Admin (API) | Pass |  | qa/api/links.test.js:17 |
| links | L3 | The old button URL (built from the stored hash) does not work - the bug being fixed | Admin (API) | Pass |  | qa/api/links.test.js:20 |
| links | L4 | Employees cannot create invoice links | Admin (API) | Pass |  | qa/api/links.test.js:22 |
| links | L5 | Another account cannot create a link for this invoice | Other company | Pass |  | qa/api/links.test.js:24 |
| links | L6 | Copy link issues a new invoice link that works | Admin (API) | Pass |  | qa/api/links.test.js:29 |
| links | L7 | The previous invoice link stops working | Admin (API) | Pass |  | qa/api/links.test.js:30 |
| links | L8 | Reissuing a link is written to the audit log | Admin (API) | Pass |  | qa/api/links.test.js:32 |
| links | L9 | Proposal sends and returns its one-time link | Admin (API) | Pass |  | qa/api/links.test.js:39 |
| links | L10 | Copy link issues a new proposal link that works | Admin (API) | Pass |  | qa/api/links.test.js:44 |
| links | L11 | The previous proposal link stops working | Admin (API) | Pass |  | qa/api/links.test.js:45 |
| links | L12 | Employees cannot create proposal links | Admin (API) | Pass |  | qa/api/links.test.js:47 |
| links | L13 | Admin can open the invoice staff preview | Admin | Pass |  | qa/api/links.test.js:51 |
| links | L14 | Admin can open the proposal staff preview | Admin | Pass |  | qa/api/links.test.js:53 |
| links | L15 | Employees cannot open the proposal preview (not-found page, no proposal data) | Admin (API) | Pass |  | qa/api/links.test.js:57 |
| links | L16 | Another account cannot open this invoice's preview (not-found page, no invoice data) | Other company | Pass |  | qa/api/links.test.js:59 |
| login | G1 | Admin signs in | Admin | Pass |  | qa/api/login.test.js:19 |
| login | G2 | Session cookie is httpOnly and not readable by scripts | Admin (API) | Pass |  | qa/api/login.test.js:20 |
| login | G3 | Sign-in response does not return the password hash | Admin (API) | Pass |  | qa/api/login.test.js:21 |
| login | G4 | Employee signs in | Employee | Pass |  | qa/api/login.test.js:22 |
| login | G5 | Email is not case sensitive | Admin (API) | Pass |  | qa/api/login.test.js:23 |
| login | G6 | Wrong password refused | Admin (API) | Pass |  | qa/api/login.test.js:24 |
| login | G7 | Unknown email refused with the same message | Admin (API) | Pass |  | qa/api/login.test.js:25 |
| login | G8 | Empty fields refused | Admin (API) | Pass |  | qa/api/login.test.js:26 |
| login | G9 | Admin session works | Admin | Pass |  | qa/api/login.test.js:27 |
| login | G10 | Employee session cannot use admin-only API (create staff); staff list has names only | Admin + Employee | Pass |  | qa/api/login.test.js:28 |
| login | G11 | Deactivated employee cannot sign in | Employee | Pass |  | qa/api/login.test.js:31 |
| login | G12 | Deactivating ends an open session at once | Admin (API) | Pass |  | qa/api/login.test.js:35 |
| login | G13 | Sign out clears the cookie | Admin (API) | Pass |  | qa/api/login.test.js:38 |
| login | G14 | Same employee can be signed in on two browsers | Employee | Pass |  | qa/api/login.test.js:44 |
| login | G15 | Timer starts on browser 1 | Admin (API) | Pass |  | qa/api/login.test.js:46 |
| login | G16 | Same person cannot start a second timer on browser 2 | Admin (API) | Pass |  | qa/api/login.test.js:48 |
| login | G17 | Browser 2 sees the timer running on browser 1 | Admin (API) | Pass |  | qa/api/login.test.js:50 |
| login | G18 | Admin and employee timers run at the same time on different browsers | Admin + Employee | Pass |  | qa/api/login.test.js:53 |
| login | G19 | Admin sees the employee as currently tracking | Admin + Employee | Pass |  | qa/api/login.test.js:55 |
| login | G20 | Employee cannot sign in on top of another employee's running timer | Employee | Pass |  | qa/api/login.test.js:59 |
| login | G21 | Admin cannot sign in on top of an employee's running timer | Admin + Employee | Pass |  | qa/api/login.test.js:61 |
| login | G22 | Employee cannot sign in on top of the admin's running timer | Admin + Employee | Pass |  | qa/api/login.test.js:63 |
| login | G23 | Admin can sign in again as themselves | Admin | Pass |  | qa/api/login.test.js:65 |
| login | G24 | After the timer stops, the next person can sign in | Admin (API) | Pass |  | qa/api/login.test.js:68 |
| meeting | F26 | Creating a meeting sends the invite (setting on) | Admin (API) | Pass |  | qa/api/meeting.test.js:15 |
| meeting | F28 | Changing a meeting emails attendees an updated .ics | Admin (API) | Pass |  | qa/api/meeting.test.js:20 |
| meeting | F30 | Deleting an upcoming meeting emails a cancellation .ics | Admin (API) | Pass |  | qa/api/meeting.test.js:25 |
| security | S1 | /api/auth/me no longer returns the JWT | Admin (API) | Pass |  | qa/api/security.test.js:19 |
| security | S2 | Login response does not contain the JWT | Admin (API) | Pass |  | qa/api/security.test.js:22 |
| security | S3 | Login is locked (429) after 5 failed attempts | Admin (API) | Pass |  | qa/api/security.test.js:28 |
| security | S3b | A real account locks exactly like an unknown email (no account enumeration) | Admin (API) | Pass |  | qa/api/security.test.js:32 |
| security | S4 | socket-token endpoint issues a short-lived token | Admin (API) | Pass |  | qa/api/security.test.js:37 |
| security | S5 | A socket token is rejected as a login session | Admin (API) | Pass |  | qa/api/security.test.js:39 |
| security | S6 | socket-token requires a session | Admin (API) | Pass |  | qa/api/security.test.js:41 |
| security | S7 | Background run without credentials returns 401 | Admin (API) | Pass |  | qa/api/security.test.js:45 |
| security | S8 | Background run as Employee returns 403 | Employee | Pass |  | qa/api/security.test.js:47 |
| security | S9 | Background run with a wrong internal secret returns 401 | Admin (API) | Pass |  | qa/api/security.test.js:49 |
| security | S10 | Mail dispatch-check requires a session or the internal secret | Admin (API) | Pass |  | qa/api/security.test.js:51 |
| security | S11 | Chat broadcast endpoint without the secret returns 401 (no spoofing) | Admin (API) | Pass |  | qa/api/security.test.js:56 |
| security | S12 | Chat broadcast endpoint with a wrong secret returns 401 | Admin (API) | Pass |  | qa/api/security.test.js:58 |
| security | S13 | Chat server CORS does not allow arbitrary origins | Admin (API) | Pass |  | qa/api/security.test.js:60 |
| security | S14 | Mail settings never return the SMTP password | Admin (API) | Pass |  | qa/api/security.test.js:64 |
| security | S15 | Another account cannot read account-alpha's mail/SMTP settings | Other company | Pass |  | qa/api/security.test.js:66 |
| security | S16 | Office timings are per account | Admin (API) | Pass |  | qa/api/security.test.js:70 |
| security | S17 | Another account's admin sees none of account-alpha's screenshots | Other company | Pass |  | qa/api/security.test.js:74 |
| security | S18 | Another account cannot delete account-alpha's screenshot | Other company | Pass |  | qa/api/security.test.js:78 |
| security | S19 | Employee cannot open mail settings | Employee | Pass |  | qa/api/security.test.js:82 |
| security | S20 | A user from another account cannot be assigned to a client | Other company | Pass |  | qa/api/security.test.js:89 |
| security | S21 | Socket rejects a normal session JWT passed as auth.token | Admin (API) | Pass |  | qa/api/security.test.js:94 |
| security | S22 | Socket rejects an invalid token | Admin (API) | Pass |  | qa/api/security.test.js:97 |
| security | S23 | Socket accepts a socket token | Admin (API) | Pass |  | qa/api/security.test.js:106 |
| security | S24 | Presence list has no emails and no users from other accounts | Admin (API) | Pass |  | qa/api/security.test.js:115 |
| security | S25 | Another account does not receive account-alpha's General chat messages | Other company | Pass |  | qa/api/security.test.js:130 |
| security | S26 | Another account does not see account-alpha's typing indicator | Other company | Pass |  | qa/api/security.test.js:131 |
| security | S27 | Same-account employee receives General chat messages live | Employee | Pass |  | qa/api/security.test.js:132 |
| security | S28 | Assigned employee receives client-channel messages live | Employee | Pass |  | qa/api/security.test.js:139 |
| security | S29 | Employee cannot join an unassigned client chat | Employee | Pass |  | qa/api/security.test.js:143 |
| security | S30 | A burst of 10 messages is stored in send order | Admin (API) | Pass |  | qa/api/security.test.js:150 |
| security | S31 | History returns the newest messages, in chronological order | Admin (API) | Pass |  | qa/api/security.test.js:156 |
| security | S32 | Editing a message to empty text is refused | Admin (API) | Pass |  | qa/api/security.test.js:161 |
| security | S33 | Admin cannot edit someone else's message | Admin | Pass |  | qa/api/security.test.js:164 |
| security | S34 | Editing after 5 minutes is refused (socket) | Admin (API) | Pass |  | qa/api/security.test.js:167 |
| security | S35 | Editing after 5 minutes is refused (REST) | Admin (API) | Pass |  | qa/api/security.test.js:169 |
| security | S36 | Own message can be edited within 5 minutes | Admin (API) | Pass |  | qa/api/security.test.js:171 |
| socketconv | S-admin | Socket and HTTP conversation lists match for admin (ids, totals, unread, newest message) | Admin | Pass |  | qa/api/socketconv.test.js |
| socketconv | S-nocompany | A client with no company now appears in chat with its unread count | Admin (API) | Pass |  | qa/api/socketconv.test.js:29 |
| socketconv | S-emp | Socket and HTTP conversation lists match for emp (ids, totals, unread, newest message) | Employee | Pass |  | qa/api/socketconv.test.js |
| subtask | ST1 | Employee cannot create a sub task | Employee | Pass |  | qa/api/subtask.test.js:8 |
| subtask | ST2 | Sub task of another project is refused | Admin (API) | Pass |  | qa/api/subtask.test.js:14 |
| subtask | ST3 | Employee timer starts on a sub task | Employee | Pass |  | qa/api/subtask.test.js:16 |
| subtask | ST4 | Running timer reports its sub task | Admin (API) | Pass |  | qa/api/subtask.test.js:18 |
| subtask | ST5 | Stopped entry keeps its sub task | Admin (API) | Pass |  | qa/api/subtask.test.js:21 |
| subtask | ST6 | Manual time on a sub task | Admin (API) | Pass |  | qa/api/subtask.test.js:24 |
| subtask | ST7 | Time without a sub task still works | Admin (API) | Pass |  | qa/api/subtask.test.js:26 |
| subtask | ST8 | Admin sees the whole team's time on the sub task | Admin | Pass |  | qa/api/subtask.test.js:30 |
| subtask | ST9 | Employee sees only their own time | Employee | Pass |  | qa/api/subtask.test.js:31 |
| subtask | ST10 | General time is separate and totals add up | Admin (API) | Pass |  | qa/api/subtask.test.js:32 |
| subtask | ST11 | Renaming a sub task updates its past entries | Admin (API) | Pass |  | qa/api/subtask.test.js:36 |
| subtask | ST12 | Deleting a sub task keeps its time and name | Admin (API) | Pass |  | qa/api/subtask.test.js:40 |
| switch | W1 | Status: signed in, no timer | Admin (API) | Pass |  | qa/api/switch.test.js:19 |
| switch | W2 | Status when nobody is signed in | Admin (API) | Pass |  | qa/api/switch.test.js:21 |
| switch | W3 | No timer running: another person may sign in | Admin (API) | Pass |  | qa/api/switch.test.js:23 |
| switch | W4 | Alex starts a timer | Admin (API) | Pass |  | qa/api/switch.test.js:27 |
| switch | W5 | Status shows Alex timer running | Admin (API) | Pass |  | qa/api/switch.test.js:29 |
| switch | W6 | Another person is blocked while Alex timer runs | Admin (API) | Pass |  | qa/api/switch.test.js:31 |
| switch | W7 | Alex timer still running after the blocked attempt | Admin (API) | Pass |  | qa/api/switch.test.js:32 |
| switch | W8 | Alex himself can sign in again on the same browser | Admin (API) | Pass |  | qa/api/switch.test.js:34 |
| switch | W9 | Another browser (no cookie) is not affected | Admin (API) | Pass |  | qa/api/switch.test.js:36 |
| switch | W10 | Wrong password still says wrong password (no timer info leaked) | Admin (API) | Pass |  | qa/api/switch.test.js:38 |
| switch | W11 | A paused (not stopped) timer also blocks | Admin (API) | Pass |  | qa/api/switch.test.js:43 |
| switch | W12 | Abandoned timer does not block the next person | Admin (API) | Pass |  | qa/api/switch.test.js:51 |
| switch | W13 | Abandoned timer is closed at the last heartbeat, not now | Admin (API) | Pass |  | qa/api/switch.test.js:52 |
| switch | W14 | Someone else's normal request closes Alex's abandoned timer (no scheduler) | Admin (API) | Pass |  | qa/api/switch.test.js:61 |
| switch | W15 | A live timer (fresh heartbeat) is never closed by the sweep | Admin (API) | Pass |  | qa/api/switch.test.js:65 |
| team | TM1 | New project with a team member adds them with this project only | Admin (API) | Pass |  | qa/api/team.test.js:10 |
| team | TM2 | Employee sees the project they are on, not the other | Employee | Pass |  | qa/api/team.test.js:12 |
| team | TM3 | Assignment email queued for the new client | Admin (API) | Pass |  | qa/api/team.test.js:13 |
| team | TM4 | Edit project adds them to another project | Admin (API) | Pass |  | qa/api/team.test.js:15 |
| team | TM5 | Unticking removes the project only | Admin (API) | Pass |  | qa/api/team.test.js:17 |
| team | TM6 | An employee who sees all projects is not removed from the project form | Employee | Pass |  | qa/api/team.test.js:20 |
| team | TM7 | Admins and unknown ids are ignored | Admin (API) | Pass |  | qa/api/team.test.js:22 |
| team | TM8 | Employee cannot set a team | Employee | Pass |  | qa/api/team.test.js:23 |
| timer | T1 | GET /api/time returns server state | Admin (API) | Pass |  | qa/api/timer.test.js:17 |
| timer | T2 | START without screenShared is refused and creates no record | Admin (API) | Pass |  | qa/api/timer.test.js:23 |
| timer | T3 | START with declined/cancelled share (screenShared:false) is refused | Admin (API) | Pass |  | qa/api/timer.test.js:26 |
| timer | T4 | START on an unassigned client project returns 404 | Admin (API) | Pass |  | qa/api/timer.test.js:30 |
| timer | T5 | 6 parallel STARTs create exactly one running timer | Admin (API) | Pass |  | qa/api/timer.test.js:37 |
| timer | T6 | HEARTBEAT with an active share refreshes lastActivityAt | Admin (API) | Pass |  | qa/api/timer.test.js:44 |
| timer | T7 | HEARTBEAT without a share does not keep an unpaused timer alive | Admin (API) | Pass |  | qa/api/timer.test.js:49 |
| timer | T8 | PAUSE sent as a sendBeacon body (text/plain) pauses the timer | Admin (API) | Pass |  | qa/api/timer.test.js:60 |
| timer | T9 | Paused timer does not accumulate time | Admin (API) | Pass |  | qa/api/timer.test.js:68 |
| timer | T10 | HEARTBEAT keeps a paused timer alive (tab open, waiting for re-share) | Admin (API) | Pass |  | qa/api/timer.test.js:74 |
| timer | T11 | RESUME without a successful re-share is refused; timer stays paused | Admin (API) | Pass |  | qa/api/timer.test.js:79 |
| timer | T12 | RESUME after re-share continues the timer and adds the paused time | Admin (API) | Pass |  | qa/api/timer.test.js:84 |
| timer | T13 | STOP finalizes with paused time excluded | Admin (API) | Pass |  | qa/api/timer.test.js:91 |
| timer | T14 | A second STOP reports alreadyStopped and changes nothing | Admin (API) | Pass |  | qa/api/timer.test.js:94 |
| timer | T15 | RESUME with no timer returns 409 | Admin (API) | Pass |  | qa/api/timer.test.js:97 |
| timer | T16 | Timer with heartbeat stale >3 min is finalized at the last heartbeat | Admin (API) | Pass |  | qa/api/timer.test.js:106 |
| timer | T17 | A missed heartbeat (90 s gap) does not stop the timer | Admin (API) | Pass |  | qa/api/timer.test.js:113 |
| timer | T18 | A stale paused timer is finalized at its pause time | Admin (API) | Pass |  | qa/api/timer.test.js:121 |
| timer | T19 | MANUAL entry in the future (incl. year 2030) is refused | Admin (API) | Pass |  | qa/api/timer.test.js:126 |
| timer | T19b | MANUAL entry dated 2030 is refused | Admin (API) | Pass |  | qa/api/timer.test.js:128 |
| timer | T20 | MANUAL with a non-integer duration is refused | Admin (API) | Pass |  | qa/api/timer.test.js:130 |
| timer | T21 | MANUAL over 24 h is refused | Admin (API) | Pass |  | qa/api/timer.test.js:132 |
| timer | T22 | A valid past MANUAL entry is saved | Admin (API) | Pass |  | qa/api/timer.test.js:136 |
| timer | T23 | An overlapping MANUAL entry is refused | Admin (API) | Pass |  | qa/api/timer.test.js:138 |
| ui-calui3 | U1 | Alex card has no Calendar badge at first | Admin (API) | Pass |  | qa/ui/calui3.js:33 |
| ui-calui3 | U2 | Admin cards show no Calendar badge (admins always have it) | Admin | Pass |  | qa/ui/calui3.js:35 |
| ui-calui3 | U3 | Editing an admin: box ticked and locked | Admin | Pass |  | qa/ui/calui3.js:38 |
| ui-calui3 | U4 | Employee without access: no New Meeting button | Employee | Pass |  | qa/ui/calui3.js:44 |
| ui-calui3 | U5 | Employee without access: explanation shown | Employee | Pass |  | qa/ui/calui3.js:45 |
| ui-calui3 | U6 | Employee without access: no edit/delete icons | Employee | Pass |  | qa/ui/calui3.js:46 |
| ui-calui3 | U7 | Employee without access still sees meetings (past list) | Employee | Pass |  | qa/ui/calui3.js:48 |
| ui-calui3 | U8 | Alex edit form: box unticked | Admin (API) | Pass |  | qa/ui/calui3.js:54 |
| ui-calui3 | U9 | Alex card shows the Calendar badge after saving | Admin (API) | Pass |  | qa/ui/calui3.js:56 |
| ui-calui3 | U10 | After reload the employee sees New Meeting | Employee | Pass |  | qa/ui/calui3.js:63 |
| ui-calui3 | U13 | Admin meeting shows for the employee without edit/delete icons | Admin + Employee | Pass |  | qa/ui/calui3.js:64 |
| ui-calui3 | U11 | Employee creates a meeting with the form | Employee | Pass |  | qa/ui/calui3.js:69 |
| ui-calui3 | U12 | Own meeting has edit and delete icons | Admin (API) | Pass |  | qa/ui/calui3.js:70 |
| ui-calui3 | U14 | Employee edits their meeting | Employee | Pass |  | qa/ui/calui3.js:76 |
| ui-calui3 | U15 | Stale page: delete refused with a message | Admin (API) | Pass |  | qa/ui/calui3.js:84 |
| ui-calui3 | U16 | Stale page: create refused with a message in the form | Admin (API) | Pass |  | qa/ui/calui3.js:88 |
| ui-calui3 | U17 | After reload the button is gone again | Admin (API) | Pass |  | qa/ui/calui3.js:91 |
| ui-calui3 | U18 | New member form: box unticked by default | Admin (API) | Pass |  | qa/ui/calui3.js:96 |
| ui-calui3 | U19 | New member saved with the Calendar badge | Admin (API) | Pass |  | qa/ui/calui3.js:103 |
| ui-calui3 | U20-admin/calendar | Phone admin /calendar fits the screen | Admin | Pass |  | qa/ui/calui3.js |
| ui-calui3 | U20-admin/employees | Phone admin /employees fits the screen | Admin | Pass |  | qa/ui/calui3.js |
| ui-calui3 | U20-emp/calendar | Phone emp /calendar fits the screen | Employee | Pass |  | qa/ui/calui3.js |
| ui-calui3 | U21 | No page errors | Admin (API) | Pass |  | qa/ui/calui3.js:115 |
| ui-chatui | U1 | Employee's message appears in the admin's open chat within 10s | Admin + Employee | Pass |  | qa/ui/chatui.js:20 |
| ui-chatui | U2 | Admin's reply appears in the employee's open chat within 10s | Admin + Employee | Pass |  | qa/ui/chatui.js:23 |
| ui-chatui | U3 | Chat shows as connected (live) | Admin (API) | Pass |  | qa/ui/chatui.js:24 |
| ui-chatui | U4 | Admin's chat button shows a new-message badge | Admin | Pass | 1 Chat 1 new | qa/ui/chatui.js:31 |
| ui-chatui | U5 | Admin starts the timer | Admin | Pass |  | qa/ui/chatui.js:36 |
| ui-chatui | U6 | Admin stops the timer | Admin | Pass |  | qa/ui/chatui.js:41 |
| ui-chatui | U7 | No page errors | Admin (API) | Pass |  | qa/ui/chatui.js:42 |
| ui-dashui | DB-admin-1 | admin: "Today's Hours" is the person's own time today | Admin | Pass |  | qa/ui/dashui.js |
| ui-dashui | DB-admin-2 | admin: "Today's logged time" next to the timer matches | Admin | Pass |  | qa/ui/dashui.js |
| ui-dashui | DB-admin-3 | admin: Active Clients count matches the database | Admin | Pass |  | qa/ui/dashui.js |
| ui-dashui | DB-admin-4 | admin: Active Projects count matches the database | Admin | Pass |  | qa/ui/dashui.js |
| ui-dashui | DB-admin-5 | Unpaid invoices listed = sent invoices in the database | Admin | Pass |  | qa/ui/dashui.js:67 |
| ui-dashui | DB-emp-1 | emp: "Today's Hours" is the person's own time today | Employee | Pass |  | qa/ui/dashui.js |
| ui-dashui | DB-emp-2 | emp: "Today's logged time" next to the timer matches | Employee | Pass |  | qa/ui/dashui.js |
| ui-dashui | DB-emp-3 | Employee dashboard has no agency-wide client and project counts | Employee | Pass |  | qa/ui/dashui.js:48 |
| ui-dashui | DB-emp-5 | Employee dashboard shows no invoice or proposal money | Employee | Pass |  | qa/ui/dashui.js:70 |
| ui-e2e_admin | A1 | Create a client with Alex assigned | Admin (API) | Pass |  | qa/ui/e2e_admin.js:26 |
| ui-e2e_admin | A2 | Create a project for that client | Admin (API) | Pass |  | qa/ui/e2e_admin.js:36 |
| ui-e2e_admin | A3 | Add a sub task | Admin (API) | Pass |  | qa/ui/e2e_admin.js:46 |
| ui-e2e_admin | A4 | Post a client update | Admin (API) | Pass |  | qa/ui/e2e_admin.js:53 |
| ui-e2e_admin | A5 | Edit the project name | Admin (API) | Pass |  | qa/ui/e2e_admin.js:61 |
| ui-e2e_admin | A6 | Stage dropdown changes the stage | Admin (API) | Pass |  | qa/ui/e2e_admin.js:73 |
| ui-e2e_admin | A7 | Create a draft invoice | Admin (API) | Pass |  | qa/ui/e2e_admin.js:81 |
| ui-e2e_admin | A8 | Send the invoice (email is off in the copy: must fail gracefully) | Admin (API) | Pass | row now:  INV-1140 QA E2E 17186 Client General Account $300.00 SENT Upon Receipt Mark Paid | qa/ui/e2e_admin.js:95 |
| ui-e2e_admin | A9 | Mark the invoice paid | Admin (API) | Pass |  | qa/ui/e2e_admin.js:103 |
| ui-e2e_admin | A10 | Invoice preview opens | Admin (API) | Pass |  | qa/ui/e2e_admin.js:112 |
| ui-e2e_admin | A11 | Create a manual proposal draft | Admin (API) | Pass |  | qa/ui/e2e_admin.js:120 |
| ui-e2e_admin | A12 | Proposal preview opens | Admin (API) | Pass |  | qa/ui/e2e_admin.js:134 |
| ui-e2e_admin | A13 | Admin schedules a meeting | Admin | Pass |  | qa/ui/e2e_admin.js:141 |
| ui-e2e_admin | A14 | Save button works on /office-timings | Admin (API) | Pass |  | qa/ui/e2e_admin.js:151 |
| ui-e2e_admin | A15 | Save button works on /settings | Admin (API) | Pass |  | qa/ui/e2e_admin.js:151 |
| ui-e2e_admin | A16 | Save button works on /mail | Admin (API) | Pass |  | qa/ui/e2e_admin.js:151 |
| ui-e2e_admin | A17 | Save button works on /screenshot | Admin (API) | Pass |  | qa/ui/e2e_admin.js:151 |
| ui-e2e_admin | A18 | Edit own profile | Admin (API) | Pass |  | qa/ui/e2e_admin.js:159 |
| ui-e2e_admin | A19 | Search and filters on Projects find the new project | Admin (API) | Pass |  | qa/ui/e2e_admin.js:168 |
| ui-e2e_admin | A20 | Global chat opens and loads channels | Admin (API) | Pass |  | qa/ui/e2e_admin.js:176 |
| ui-e2e_admin | A21 | Delete flows: proposal, invoice, meeting, project, client | Admin (API) | Pass | proposal still there | qa/ui/e2e_admin.js:182 |
| ui-e2e_admin | A22 | Sign out, then protected pages send you to sign-in | Admin (API) | Pass |  | qa/ui/e2e_admin.js:199 |
| ui-e2e_emp | E1 | Navigation shows only employee pages | Employee | Pass |  | qa/ui/e2e_emp.js:34 |
| ui-e2e_emp | E2 | New project and its sub task appear in the timer list | Admin (API) | Pass |  | qa/ui/e2e_emp.js:39 |
| ui-e2e_emp | E3 | Start the timer on the sub task | Admin (API) | Pass |  | qa/ui/e2e_emp.js:44 |
| ui-e2e_emp | E4 | Timer keeps running across pages | Admin (API) | Pass |  | qa/ui/e2e_emp.js:53 |
| ui-e2e_emp | E5 | Stop the timer: time saved on the sub task | Admin (API) | Pass |  | qa/ui/e2e_emp.js:58 |
| ui-e2e_emp | E6 | Add time manually on the sub task | Admin (API) | Pass |  | qa/ui/e2e_emp.js:67 |
| ui-e2e_emp | E7 | Overlapping manual time is refused with a message | Admin (API) | Pass |  | qa/ui/e2e_emp.js:80 |
| ui-e2e_emp | E8 | Time Sheet shows time by project and sub task | Admin (API) | Pass |  | qa/ui/e2e_emp.js:91 |
| ui-e2e_emp | E9 | Project chat: send a message, admin receives it | Admin | Pass |  | qa/ui/e2e_emp.js:96 |
| ui-e2e_emp | E10 | Employee cannot open admin pages by URL | Admin + Employee | Pass |  | qa/ui/e2e_emp.js:108 |
| ui-e2e_emp | E11 | Office Timings is view-only | Admin (API) | Pass |  | qa/ui/e2e_emp.js:114 |
| ui-e2e_emp | E12 | Edit own profile | Admin (API) | Pass |  | qa/ui/e2e_emp.js:118 |
| ui-e2e_emp | E13 | Phone: menu opens and navigates | Admin (API) | Pass |  | qa/ui/e2e_emp.js:125 |
| ui-e2e_emp | P1 | Client portal link opens without signing in and shows the project | Client link | Pass |  | qa/ui/e2e_emp.js:137 |
| ui-e2e_emp | P2 | Client sends a chat message from the portal | Client link | Pass |  | qa/ui/e2e_emp.js:142 |
| ui-e2e_emp | P3 | A wrong portal link shows a not-found page | Client link | Pass |  | qa/ui/e2e_emp.js:149 |
| ui-e2e_emp | P4 | Signed-out visitor is sent to sign-in | Signed out | Pass |  | qa/ui/e2e_emp.js:153 |
| ui-e2e_emp | E14 | Sign out | Admin (API) | Pass |  | qa/ui/e2e_emp.js:158 |
| ui-e2e_proposal | R1 | Draft saved and listed | Admin (API) | Pass |  | qa/ui/e2e_proposal.js:23 |
| ui-e2e_proposal | R2 | Draft row has Edit and Preview | Admin (API) | Pass |  | qa/ui/e2e_proposal.js:24 |
| ui-e2e_proposal | R3 | Edit form loads the current title and content | Admin (API) | Pass |  | qa/ui/e2e_proposal.js:28 |
| ui-e2e_proposal | R4 | Edited title shows in the list | Admin (API) | Pass |  | qa/ui/e2e_proposal.js:32 |
| ui-e2e_proposal | R5 | Preview of the draft shows the edited content | Admin (API) | Pass |  | qa/ui/e2e_proposal.js:35 |
| ui-e2e_proposal | R6 | Empty title is refused in the edit form | Admin (API) | Pass |  | qa/ui/e2e_proposal.js:41 |
| ui-e2e_proposal | R7 | Send locks the proposal (status SENT, no Edit button) | Admin (API) | Pass |  QA PROP 12611 v2 Bright Bakery orders@brightbakery.com SENT v1 12/12/2026  | qa/ui/e2e_proposal.js:45 |
| ui-e2e_proposal | R8 | A client link can be created | Client link | Pass | {"url":"http://localhost:3100/proposal/ch_prop_d70baa7636f42930464f1a7407bd9291a | qa/ui/e2e_proposal.js:49 |
| ui-e2e_proposal | R9 | Client opens the proposal without signing in | Admin (API) | Pass |  | qa/ui/e2e_proposal.js:52 |
| ui-e2e_proposal | R10 | Client signs the proposal | Admin (API) | Pass | inputs: text:e.g. Jane Doe,email:jane@yourcompany.com,text:/s/ Jane Doe,checkbox: | qa/ui/e2e_proposal.js:64 |
| ui-e2e_proposal | R11 | Admin list shows SIGNED with the signed PDF | Admin | Pass |  | qa/ui/e2e_proposal.js:66 |
| ui-e2e_proposal | R12 | No page errors | Admin (API) | Pass |  | qa/ui/e2e_proposal.js:67 |
| ui-subui | SUB-1366-0 | Add a sub task from the Projects page (modal closes, task listed) | Admin (API) | Pass |  | qa/ui/subui.js |
| ui-subui | SUB-1366-1 | Add a sub task from the Projects page (modal closes, task listed) | Admin (API) | Pass |  | qa/ui/subui.js |
| ui-subui | SUB-1366-2 | Add a sub task from the Projects page (modal closes, task listed) | Admin (API) | Pass |  | qa/ui/subui.js |
| ui-subui | SUB-390-0 | Add a sub task from the Projects page (modal closes, task listed) | Admin (API) | Pass |  | qa/ui/subui.js |
| ui-subui | SUB-390-1 | Add a sub task from the Projects page (modal closes, task listed) | Admin (API) | Pass |  | qa/ui/subui.js |
| ui-subui | SUB-390-2 | Add a sub task from the Projects page (modal closes, task listed) | Admin (API) | Pass |  | qa/ui/subui.js |
| ui-sweep | admin-desk-/dashboard | Admin opens /dashboard on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/projects | Admin opens /projects on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/clients | Admin opens /clients on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/employees | Admin opens /employees on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/calendar | Admin opens /calendar on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/time-sheet | Admin opens /time-sheet on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/screenshot | Admin opens /screenshot on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/invoices | Admin opens /invoices on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/proposals | Admin opens /proposals on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/mail | Admin opens /mail on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/office-timings | Admin opens /office-timings on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-desk-/settings | Admin opens /settings on desk: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/dashboard | Admin opens /dashboard on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/projects | Admin opens /projects on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/clients | Admin opens /clients on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/employees | Admin opens /employees on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/calendar | Admin opens /calendar on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/time-sheet | Admin opens /time-sheet on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/screenshot | Admin opens /screenshot on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/invoices | Admin opens /invoices on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/proposals | Admin opens /proposals on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/mail | Admin opens /mail on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/office-timings | Admin opens /office-timings on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-tab-/settings | Admin opens /settings on tab: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/dashboard | Admin opens /dashboard on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/projects | Admin opens /projects on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/clients | Admin opens /clients on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/employees | Admin opens /employees on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/calendar | Admin opens /calendar on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/time-sheet | Admin opens /time-sheet on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/screenshot | Admin opens /screenshot on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/invoices | Admin opens /invoices on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/proposals | Admin opens /proposals on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/mail | Admin opens /mail on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/office-timings | Admin opens /office-timings on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | admin-phone-/settings | Admin opens /settings on phone: loads without errors or overflow | Admin | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/dashboard | Employee opens /dashboard on desk: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/projects | Employee opens /projects on desk: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/clients | Employee opens /clients on desk -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/employees | Employee opens /employees on desk -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/calendar | Employee opens /calendar on desk: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/time-sheet | Employee opens /time-sheet on desk: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/screenshot | Employee opens /screenshot on desk -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/invoices | Employee opens /invoices on desk -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/proposals | Employee opens /proposals on desk -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/mail | Employee opens /mail on desk -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/office-timings | Employee opens /office-timings on desk: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-desk-/settings | Employee opens /settings on desk -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/dashboard | Employee opens /dashboard on tab: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/projects | Employee opens /projects on tab: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/clients | Employee opens /clients on tab -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/employees | Employee opens /employees on tab -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/calendar | Employee opens /calendar on tab: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/time-sheet | Employee opens /time-sheet on tab: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/screenshot | Employee opens /screenshot on tab -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/invoices | Employee opens /invoices on tab -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/proposals | Employee opens /proposals on tab -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/mail | Employee opens /mail on tab -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/office-timings | Employee opens /office-timings on tab: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-tab-/settings | Employee opens /settings on tab -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/dashboard | Employee opens /dashboard on phone: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/projects | Employee opens /projects on phone: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/clients | Employee opens /clients on phone -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/employees | Employee opens /employees on phone -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/calendar | Employee opens /calendar on phone: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/time-sheet | Employee opens /time-sheet on phone: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/screenshot | Employee opens /screenshot on phone -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/invoices | Employee opens /invoices on phone -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/proposals | Employee opens /proposals on phone -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/mail | Employee opens /mail on phone -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/office-timings | Employee opens /office-timings on phone: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-sweep | emp-phone-/settings | Employee opens /settings on phone -> /dashboard: loads without errors or overflow | Employee | Pass |  | qa/ui/sweep.js |
| ui-switchui | B1 | Alex's timer runs in tab A | Admin (API) | Pass |  | qa/ui/switchui.js:22 |
| ui-switchui | B2 | Sign-in page warns that Alex's timer is running | Admin (API) | Pass |  | qa/ui/switchui.js:28 |
| ui-switchui | B3 | Sign-in refused with a clear message | Admin (API) | Pass |  | qa/ui/switchui.js:33 |
| ui-switchui | B4 | Tab A is untouched: still Alex, timer still running | Admin (API) | Pass |  | qa/ui/switchui.js:36 |
| ui-switchui | B5 | Server: Alex timer still running | Admin (API) | Pass |  | qa/ui/switchui.js:37 |
| ui-switchui | B6 | Alex stopped his timer | Admin (API) | Pass |  | qa/ui/switchui.js:42 |
| ui-switchui | B7 | Sign-in page now says who is signed in, without the warning | Admin (API) | Pass |  | qa/ui/switchui.js:44 |
| ui-switchui | B8 | Second person signs in and lands on their dashboard | Admin (API) | Pass |  | qa/ui/switchui.js:47 |
| ui-switchui | B9 | Tab A moved to the sign-in page with an explanation | Admin (API) | Pass | http://localhost:3100/login?switched=1 | qa/ui/switchui.js:52 |
| ui-switchui | B10 | Sign-in page fits a phone screen | Admin (API) | Pass |  | qa/ui/switchui.js:58 |
| ui-switchui | B11 | No page errors | Admin (API) | Pass |  | qa/ui/switchui.js:60 |
| ui-timerui | TU1 | Declining screen sharing does not start the timer (nothing saved) | Admin (API) | Pass |  | qa/ui/timerui.js:44 |
| ui-timerui | TU2 | After sharing the screen the timer starts on the server | Admin (API) | Pass |  | qa/ui/timerui.js:59 |
| ui-timerui | TU3 | Timer keeps running across pages (same entry, time keeps counting) | Admin (API) | Pass |  | qa/ui/timerui.js:64 |
| ui-timerui | TU4 | Refreshing the page pauses the timer until the screen is shared again | Admin (API) | Pass |  | qa/ui/timerui.js:72 |
| ui-timerui | TU5 | Sharing again resumes the same timer and keeps the paused time out | Admin (API) | Pass |  | qa/ui/timerui.js:80 |
| ui-timerui | TU5b | If the stop request fails, the timer and screen share stay as they were | Admin (API) | Pass |  | qa/ui/timerui.js:89 |
| ui-timerui | TU6 | Stopping saves one finished entry with matching start, end and duration | Admin (API) | Pass |  | qa/ui/timerui.js:107 |
| ui-timerui | TU7 | No page errors during the timer flow | Admin (API) | Pass |  | qa/ui/timerui.js:117 |
| ui-timerui | TU8 | Closing the tab pauses the timer on the server straight away | Admin (API) | Pass |  | qa/ui/timerui.js:130 |
| ui-timerui | TU9 | With no heartbeat the server stops the timer by itself | Admin (API) | Pass |  | qa/ui/timerui.js:136 |
| ui-timerui | TU10 | No warning before 10 minutes without input | Admin (API) | Pass |  | qa/ui/timerui.js:151 |
| ui-timerui | TU11 | A warning appears after 10 minutes without keyboard or mouse input | Admin (API) | Pass |  | qa/ui/timerui.js:155 |
| ui-timerui | TU12 | Answering the warning keeps the timer and restarts the count | Admin (API) | Pass |  | qa/ui/timerui.js:159 |
| ui-timerui | TU13 | With no answer, the timer is stopped 5 minutes after the warning | Admin (API) | Pass |  | qa/ui/timerui.js:166 |
| ui-xssui | XSS-admin-clients | admin /clients: the HTML in a name is shown as text and does not run | Admin | Pass |  | qa/ui/xssui.js |
| ui-xssui | XSS-admin-projects | admin /projects: the HTML in a name is shown as text and does not run | Admin | Pass |  | qa/ui/xssui.js |
| ui-xssui | XSS-admin-dashboard | admin /dashboard: the HTML in a name is shown as text and does not run | Admin | Pass |  | qa/ui/xssui.js |
| ui-xssui | XSS-admin-time-sheet | admin /time-sheet: the HTML in a name is shown as text and does not run | Admin | Pass |  | qa/ui/xssui.js |
| ui-xssui | XSS-admin-employees | admin /employees: the HTML in a name is shown as text and does not run | Admin | Pass |  | qa/ui/xssui.js |
| ui-xssui | XSS-emp-projects | emp /projects: the HTML in a name is shown as text and does not run | Employee | Pass |  | qa/ui/xssui.js |
| ui-xssui | XSS-emp-dashboard | emp /dashboard: the HTML in a name is shown as text and does not run | Employee | Pass |  | qa/ui/xssui.js |
