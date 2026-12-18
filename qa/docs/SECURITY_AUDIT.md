# Security audit

Tested on a production build of the code against a copy of the database, through the API (with and without sessions,
with sessions of the other role and of another company, and with forged ones) and through the pages in Chrome and
Firefox. The live site was not attacked: on it only public pages and public JavaScript were read, and the signed-in
checks there were read-only (no saving, sending or deleting).

## Findings

| ID | Finding | Area | Severity | Status | Verified by |
|---|---|---|---|---|---|
| BUG-14 | Render deploy seed resets live passwords to a published value and restores demo client links whose raw tokens are in the source | Deployment | Critical | Fixed (seed only adds missing records). **You:** confirm Render's database; change passwords and re-send portal links if it is the live one | Code review |
| BUG-01 | Demo password in public JavaScript, used by the live admin and employee | Sign-in | Critical | Fixed in code 12 Dec. **You:** the live accounts still use it (it was also pasted in chat on 18 Dec): change both passwords | security |
| BUG-15 | Sessions survived a password change | Sessions | High | Fixed (web app and chat server) | audit AU2–AU5d, authui AUI15 |
| BUG-16 | A copied cookie kept working after signing out | Sessions | High | Fixed for sessions issued from this release | audit AU5, AU5c, login G13b, authui AUI11–13 |
| BUG-17 | Weak passwords accepted (`123456`) | Passwords | High | Fixed (8+ characters, letters and numbers, not common) | audit AU6–AU8, formsui FU9 |
| BUG-18 | Another company's staff could be assigned to a client | Access control | High | Fixed | audit CF11, CF16 |
| BUG-31 | `ws` denial-of-service advisory in the chat server | Dependencies | High | Fixed (ws 8.23.3) | `npm audit` |
| BUG-20 | `javascript:` links accepted as project links | Stored XSS (link) | Medium | Fixed (http/https only) | audit PF6 |
| BUG-25 | No anti-framing or nosniff headers; framework advertised | Headers | Medium | Fixed | audit HD1–HD4 |
| BUG-26 | Internal error details in sign-in errors | Information leakage | Low | Fixed | audit AU9, AU10 |
| BUG-29 | Internal monitoring notes on client invoices | Information leakage | Medium | Fixed | optionsui I17 |
| BUG-02, 03 | Other companies' data in report and mail log | Access control | High | Fixed 12 Dec | gaps RP1–3, MA1 |
| BUG-13 | Account enumeration | Sign-in | Low | Fixed 12 Dec | security S3 |

## Checked with no issue found

| Area | What was tried | Suites |
|---|---|---|
| Signed-out access | Every page address and every data API without a session: sign-in page or 401, no data | security, authui AUI1–2, crud |
| Forged and tampered sessions | Unsigned, wrongly signed, altered and expired tokens; a socket-only token used as a session | security, audit AU11, authui AUI14 |
| Role escalation | Employee calling every Admin API (clients, employees, invoices, proposals, mail, settings, screenshots, office hours) and opening every Admin page | crud, security, audit EF7 SF2, authui AUI17–19 |
| Other company's records (IDOR) | Reading, changing and deleting another company's clients, projects, meetings, invoices, proposals, chat and files by id | crud, access, security, calaccess2 |
| Employee to employee | Another employee's projects, meetings, chat and time | access, team, calaccess2, chatfull |
| Client links | Guessed, old and replaced links; links of other companies; PDF without a link | links, features F31–F34 |
| SQL injection | Quotes and SQL in names, searches and filters: stored and searched as text | gaps IJ1–2, audit CF9 |
| HTML / script injection | Names, chat, proposals, pasted rich text: shown as text or stripped | gaps IJ4, xssui, audit CF8, formsui FU6, docui DC16 |
| Chat sockets | Rooms of other companies and unassigned clients; edits of others' messages; signed-out and old-password cookies | chatfull, access P13, socketconv, audit AU5b–d |
| Uploads | Attachment size and type limits; access to others' attachments | features, chatfull |
| Concurrency | Double payments, double sends, double timers, double clients, double manual time | gaps IV11, slowdb SD6, timer, audit CF12 TM3 |
| CSRF | Sessions are `SameSite=Lax` httpOnly cookies and changes use POST/PUT/PATCH/DELETE with JSON bodies; a form on another site cannot send JSON with the cookie | login G2 (cookie flags) |

## Not covered

- Penetration tests against the live site (not authorised, and not done).
- Rate limiting beyond sign-in (other endpoints have none).
- The Render backend and its environment (not reachable from here).
