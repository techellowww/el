// Chat, attachments, portal, notifications, calendar, PDF, sanitizer, invoice numbering.
// Everything runs on a dedicated QA client with a .local email; all QA rows are removed at the end.
const { call, p, check, raw, done, sleep } = require('./lib');
const ACC = 'account-alpha';
const EMP = 'user-employee-alpha';
const PDF_B64 = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');
const PDF_DATA = `data:application/pdf;base64,${PDF_B64}`;
const startTime = new Date();
let qaClientId = null;
const createdEventIds = [];
const createdProposalIds = [];

async function cleanup() {
  const accountBefore = global.__origEmailSettings;
  if (accountBefore !== undefined) await p.account.update({ where: { id: ACC }, data: { emailSettings: accountBefore } });
  if (createdEventIds.length) await p.event.deleteMany({ where: { id: { in: createdEventIds } } });
  if (createdProposalIds.length) await p.proposal.deleteMany({ where: { id: { in: createdProposalIds } } });
  if (qaClientId) {
    const invs = await p.invoice.findMany({ where: { clientId: qaClientId }, select: { id: true } });
    const invIds = invs.map((i) => i.id);
    if (invIds.length) {
      await p.timeEntry.updateMany({ where: { invoiceId: { in: invIds } }, data: { invoiceId: null, isLocked: false } });
      await p.payment?.deleteMany?.({ where: { invoiceId: { in: invIds } } }).catch(() => {});
      await p.invoiceItem.deleteMany({ where: { invoiceId: { in: invIds } } });
      await p.invoice.deleteMany({ where: { id: { in: invIds } } });
    }
    await p.message.deleteMany({ where: { clientId: qaClientId } });
    await p.messageRead.deleteMany({ where: { clientId: qaClientId } });
    await p.timeEntry.deleteMany({ where: { clientId: qaClientId } });
    await p.event.deleteMany({ where: { clientId: qaClientId } });
    const projs = await p.project.findMany({ where: { clientId: qaClientId }, select: { id: true } });
    await p.statusUpdate?.deleteMany?.({ where: { projectId: { in: projs.map((x) => x.id) } } }).catch(() => {});
    await p.project.deleteMany({ where: { clientId: qaClientId } });
    await p.clientAssignment.deleteMany({ where: { clientId: qaClientId } });
    await p.client.delete({ where: { id: qaClientId } }).catch((e) => console.log('client delete:', e.message));
  }
  // QA notifications created during this run go only to .local addresses; remove them so the queue never tries them
  const n = await p.notification.deleteMany({ where: { createdAt: { gte: startTime }, recipientEmail: { endsWith: '.local' } } });
  console.log('cleanup: removed QA client data and', n.count, '.local notifications');
}

(async () => {
  // --- QA client + project ---
  let r = await call('admin', 'POST', '/api/clients', { name: '[QA] Feature Client', company: 'QA Co', email: 'qa-client@clienthub.local' });
  qaClientId = r.b.client?.id;
  const portalToken = r.b.rawPortalToken;
  check('F1', 'QA client created with a one-time portal link', r.s === 200 && qaClientId && portalToken, r.s);
  r = await call('admin', 'POST', '/api/projects', { clientId: qaClientId, name: '[QA] Project', stage: 'DISCOVERY' });
  const qaProjectId = r.b.project?.id;
  check('F2', 'QA project created', !!qaProjectId, r);
  r = await call('admin', 'PATCH', `/api/projects/${qaProjectId}`, { stage: 'AWAITING_REVIEW' });
  check('F3', 'Project cannot move to Awaiting review without a staging URL', r.s === 400, r.s);

  // --- Assignment email + Settings toggle ---
  const acc = await p.account.findUnique({ where: { id: ACC }, select: { emailSettings: true } });
  global.__origEmailSettings = acc.emailSettings;
  r = await call('admin', 'PATCH', `/api/clients/${qaClientId}`, { assignedUserIds: [EMP] });
  let notif = await p.notification.findFirst({ where: { type: 'CLIENT_ASSIGNED', recipientEmail: 'employee@clienthub.local', createdAt: { gte: startTime } } });
  check('F4', 'Assigning an employee to a client queues the "assigned to a client" email', r.s === 200 && !!notif, { s: r.s, notif: !!notif });
  const settings = { ...(acc.emailSettings ? JSON.parse(acc.emailSettings) : {}), ASSIGNED_TO_CLIENT: false };
  await call('admin', 'PATCH', '/api/settings', { emailSettings: settings });
  await call('admin', 'PATCH', `/api/clients/${qaClientId}`, { assignedUserIds: [] });
  await call('admin', 'PATCH', `/api/clients/${qaClientId}`, { assignedUserIds: [EMP] });
  const count = await p.notification.count({ where: { type: 'CLIENT_ASSIGNED', createdAt: { gte: startTime } } });
  check('F5', 'Turning the email off in Settings stops it', count === 1, { count });
  await p.account.update({ where: { id: ACC }, data: { emailSettings: acc.emailSettings } });

  // --- Staff attachments ---
  r = await call('admin', 'POST', '/api/chat/messages', { conversationId: qaClientId, content: '[QA] with file', attachmentUrl: PDF_DATA, attachmentName: 'spec.pdf' });
  const fileMsg = r.b.message;
  check('F6', 'Staff can send a message with a file attachment', r.s === 200 && fileMsg?.attachmentUrl === `/api/chat/attachments/${fileMsg.id}` && !fileMsg.attachmentUrl.startsWith('data:'), r);
  let d = await raw('GET', fileMsg.attachmentUrl, { cookie: 'admin' });
  check('F7', 'Attachment downloads for staff with the right file type', d.s === 200 && d.h.get('content-type') === 'application/pdf' && d.buf.toString('latin1').startsWith('%PDF') && /attachment/.test(d.h.get('content-disposition')), { s: d.s, ct: d.h.get('content-type') });
  d = await raw('GET', fileMsg.attachmentUrl, { cookie: 'emp' });
  check('F8', 'Assigned employee can download the attachment', d.s === 200, d.s);
  d = await raw('GET', fileMsg.attachmentUrl, { cookie: 'beta' });
  check('F9', 'Another account cannot download the attachment', d.s === 404, d.s);
  d = await raw('GET', fileMsg.attachmentUrl);
  check('F10', 'Attachment download requires a login', d.s === 401, d.s);
  r = await call('admin', 'POST', '/api/chat/messages', { conversationId: qaClientId, content: 'x', attachmentUrl: 'https://evil.example/x.exe' });
  check('F11', 'External attachment URLs are refused', r.s === 400, r);
  r = await call('admin', 'POST', '/api/chat/messages', { conversationId: qaClientId, content: 'x', attachmentUrl: 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64') });
  check('F12', 'Disallowed file types (HTML) are refused', r.s === 400, r);
  const big = 'data:application/pdf;base64,' + Buffer.alloc(10 * 1024 * 1024 + 10).toString('base64');
  r = await call('admin', 'POST', '/api/chat/messages', { conversationId: qaClientId, content: 'x', attachmentUrl: big });
  check('F13', 'Files over 10 MB are refused', r.s === 400, r.s);

  // --- Internal notes ---
  r = await call('admin', 'POST', '/api/chat/messages', { conversationId: qaClientId, content: '[QA] secret internal note', isInternalNote: true });
  const noteId = r.b.message?.id;
  check('F14', 'Staff can post an internal note in a client chat', r.s === 200 && r.b.message?.isInternalNote === true, r);
  r = await call('emp', 'GET', `/api/chat/messages?conversationId=${qaClientId}`);
  check('F15', 'Staff chat history shows the internal note, flagged', r.b.messages?.some((m) => m.id === noteId && m.isInternalNote), r.s);
  r = await call(null, 'GET', `/api/portal/${portalToken}/chat`);
  check('F16', 'The client portal never shows internal notes', r.s === 200 && !r.b.messages.some((m) => m.id === noteId || /secret internal/.test(m.content)), r.s);
  check('F17', 'Portal shows staff attachments through the portal-token route', r.b.messages.some((m) => m.attachmentUrl === `/api/portal/${encodeURIComponent(portalToken)}/attachments/${fileMsg.id}`), r.b.messages.map((m) => m.attachmentUrl));

  // --- Portal ---
  r = await call(null, 'GET', `/api/portal/${portalToken}/chat?read=1`);
  const clientRead = await p.messageRead.findFirst({ where: { clientId: qaClientId, isClient: true, userId: null } });
  check('F18', 'Opening the portal chat records that the client has read it', r.s === 200 && !!clientRead, !!clientRead);
  r = await call(null, 'POST', `/api/portal/${portalToken}/chat`, { content: '[QA] client file', attachmentUrl: PDF_DATA, attachmentName: 'brief.pdf', projectId: qaProjectId });
  const clientMsgId = r.b.message?.id;
  const stored = clientMsgId && (await p.message.findUnique({ where: { id: clientMsgId } }));
  check('F19', 'Client can send a file and tag the message to one of their projects', r.s === 200 && stored?.projectId === qaProjectId && stored?.clientSenderName === '[QA] Feature Client', { s: r.s, projectId: stored?.projectId });
  d = await raw('GET', `/api/portal/${portalToken}/attachments/${clientMsgId}`);
  check('F20', 'Client can download attachments with their link', d.s === 200 && d.h.get('content-type') === 'application/pdf', d.s);
  d = await raw('GET', `/api/portal/wrong-token/attachments/${clientMsgId}`);
  check('F21', 'A wrong portal link cannot download attachments', d.s === 404, d.s);
  r = await call(null, 'POST', `/api/portal/${portalToken}/chat`, { content: 'x', projectId: 'proj-apex-fleet' });
  const cross = r.b.message?.id && (await p.message.findUnique({ where: { id: r.b.message.id } }));
  check('F22', "A client cannot tag a message to another client's project", r.s === 200 && cross?.projectId === null, cross?.projectId);
  r = await call(null, 'POST', `/api/portal/${portalToken}/chat`, { content: 'x', attachmentUrl: 'javascript:alert(1)' });
  check('F23', 'Client cannot attach external/script URLs', r.s === 400, r.s);
  const statuses = [];
  for (let i = 0; i < 20; i++) statuses.push((await call(null, 'POST', `/api/portal/${portalToken}/chat`, { content: `[QA] flood ${i}` })).s);
  const firstLimited = statuses.indexOf(429), earlier = await p.message.count({ where: { clientId: qaClientId, senderType: 'CLIENT', createdAt: { gte: new Date(Date.now() - 60000) }, NOT: { content: { startsWith: '[QA] flood' } } } }).catch(() => null);
  check('F24', 'Portal link is rate limited (20 messages a minute, counting earlier ones)', firstLimited > 0 && statuses.slice(firstLimited).every((s) => s === 429) && (earlier === null || firstLimited + earlier === 20), { ok: statuses.filter((s) => s === 200).length, limited: statuses.filter((s) => s === 429).length });
  r = await call(null, 'GET', '/api/portal/not-a-real-token');
  check('F25', 'Wrong or guessed portal links are refused (404)', r.s === 404, r.s);

  // --- Calendar --- (meeting emails may be off in the copied Settings: switch them on in the QA copy; its SMTP points nowhere)
  const acct = await p.account.findUnique({ where: { id: 'account-alpha' }, select: { emailSettings: true } });
  const emailSettings = (() => { try { return JSON.parse(acct.emailSettings || '{}'); } catch { return {}; } })();
  await p.account.update({ where: { id: 'account-alpha' }, data: { emailSettings: JSON.stringify({ ...emailSettings, MEETING_INVITE: true }) } });
  const start = new Date(Date.now() + 3 * 24 * 3600 * 1000);
  r = await call('admin', 'POST', '/api/events', {
    title: '[QA] Review meeting', startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600000).toISOString(),
    clientId: qaClientId, projectId: qaProjectId, locationUrl: 'meet.example.com/qa', selectedEmployeeIds: [EMP], inviteClient: true,
  });
  const ev = r.b.event;
  if (ev) createdEventIds.push(ev.id);
  const invite = await p.notification.findFirst({ where: { type: 'MEETING_INVITE', createdAt: { gte: startTime }, recipientEmail: 'employee@clienthub.local' } });
  check('F26', 'Creating a meeting sends invites to the employee and the client', r.s === 200 && ev?.attendees?.length >= 2 && !!invite, { s: r.s, attendees: ev?.attendees?.length, b: r.s !== 200 ? r.b : undefined });
  r = await call('emp', 'PUT', `/api/events/${ev.id}`, { title: 'hijack' });
  check('F27', "An employee cannot change someone else's meeting", r.s === 403, r.s);
  r = await call('admin', 'PUT', `/api/events/${ev.id}`, { title: '[QA] Review meeting (moved)', startTime: new Date(start.getTime() + 7200000).toISOString(), endTime: new Date(start.getTime() + 10800000).toISOString() });
  const upd = await p.notification.findMany({ where: { type: 'MEETING_UPDATED', createdAt: { gte: startTime } } });
  const updMeta = upd[0] && JSON.parse(upd[0].metadata);
  check('F28', 'Changing a meeting emails every attendee an updated .ics', r.s === 200 && r.b.notified === upd.length && upd.length >= 2 && /METHOD:REQUEST/.test(updMeta.icsContent) && /SEQUENCE:[1-9]/.test(updMeta.icsContent) && /Review meeting \(moved\)/.test(updMeta.icsContent), { s: r.s, notified: r.b.notified, n: upd.length });
  r = await call('admin', 'PUT', `/api/events/${ev.id}`, { endTime: new Date(start.getTime() - 3600000).toISOString() });
  check('F29', 'Meeting update rejects an end time before the start', r.s === 400, r.s);
  r = await call('admin', 'DELETE', `/api/events/${ev.id}`);
  const canc = await p.notification.findMany({ where: { type: 'MEETING_CANCELLED', createdAt: { gte: startTime } } });
  const cMeta = canc[0] && JSON.parse(canc[0].metadata);
  check('F30', 'Deleting an upcoming meeting emails a cancellation .ics', r.s === 200 && canc.length >= 2 && /METHOD:CANCEL/.test(cMeta.icsContent) && /STATUS:CANCELLED/.test(cMeta.icsContent) && cMeta.icsMethod === 'CANCEL', { s: r.s, n: canc.length });

  // --- Signed proposal PDF ---
  const signed = await p.proposal.findFirst({ where: { status: 'SIGNED', accountId: ACC, signature: { isNot: null } }, select: { id: true } });
  d = await raw('GET', `/api/proposals/${signed.id}/pdf`, { cookie: 'admin' });
  const pdfText = d.buf.toString('latin1');
  check('F31', 'Admin can download the signed proposal PDF with its audit page', d.s === 200 && d.h.get('content-type') === 'application/pdf' && pdfText.startsWith('%PDF-1.4') && pdfText.includes('Signature Audit Record') && pdfText.includes('IP address'), { s: d.s, len: d.buf.length });
  d = await raw('GET', `/api/proposals/${signed.id}/pdf`, { cookie: 'emp' });
  check('F32', 'Employees cannot download proposal PDFs', d.s === 404, d.s);
  d = await raw('GET', `/api/proposals/${signed.id}/pdf`, { cookie: 'beta' });
  check('F33', 'Another account cannot download the PDF', d.s === 404, d.s);
  d = await raw('GET', `/api/proposal/not-a-token/pdf`);
  check('F34', 'A guessed proposal link cannot download a PDF', d.s === 404, d.s);
  const pdfFile = __dirname + '/signed-sample.pdf';
  require('fs').writeFileSync(pdfFile, (await raw('GET', `/api/proposals/${signed.id}/pdf`, { cookie: 'admin' })).buf);

  // --- Proposal HTML sanitizing ---
  r = await call('admin', 'POST', '/api/proposals', { clientId: qaClientId, title: '[QA] Sanitize', contentHtml: '<h2>Scope</h2><p onclick="steal()">Hello</p><script>alert(1)</script><a href="javascript:alert(2)">x</a><img src=x onerror=alert(3)>' });
  const prop = r.b.proposal;
  if (prop) createdProposalIds.push(prop.id);
  const ver = prop && (await p.proposalVersion.findFirst({ where: { proposalId: prop.id } }));
  check('F35', 'Proposal HTML is stored without scripts, event handlers or javascript: links', r.s === 200 && ver && !/script|onclick|onerror|javascript:/i.test(ver.contentHtml) && ver.contentHtml.includes('<h2>Scope</h2>'), { s: r.s, html: ver?.contentHtml });
  r = await call('emp', 'GET', '/api/proposals');
  check('F36', 'Employees cannot open proposals', r.s === 403 || r.s === 404 || r.s === 401, r.s);

  // --- Invoice numbering under concurrency ---
  const drafts = [];
  for (let i = 0; i < 4; i++) {
    const c = await call('admin', 'POST', '/api/invoices', { clientId: qaClientId, items: [{ description: `[QA] item ${i}`, quantity: 1, unitPriceCents: 1000 }], dueDate: new Date(Date.now() + 14 * 86400000).toISOString() });
    drafts.push(c.b.invoice?.id);
  }
  const highestBefore = await p.invoice.findFirst({ where: { accountId: ACC, invoiceNumber: { not: null } }, orderBy: { invoiceNumber: 'desc' }, select: { invoiceNumber: true } });
  const sends = await Promise.all(drafts.map((id) => call('admin', 'PATCH', `/api/invoices/${id}`, { action: 'SEND' })));
  const nums = (await p.invoice.findMany({ where: { id: { in: drafts } }, select: { invoiceNumber: true } })).map((x) => x.invoiceNumber).sort((a, b) => a - b);
  const base = highestBefore?.invoiceNumber || 1000;
  check('F37', '4 invoices sent at the same moment get consecutive numbers with no gaps or duplicates', sends.every((s) => s.s === 200) && nums.join() === [1, 2, 3, 4].map((k) => base + k).join(), { statuses: sends.map((s) => s.s), nums, base });
  const inv0 = await call('admin', 'GET', `/api/invoices/${drafts[0]}`);
  check('F38', 'Sending copies the logo onto the invoice (snapshot field present)', inv0.s === 200 && 'logoSnapshotUrl' in (inv0.b.invoice || {}), inv0.s);

  await cleanup();
  // Switched off again: no invite is queued
  await p.account.update({ where: { id: 'account-alpha' }, data: { emailSettings: JSON.stringify({ ...emailSettings, MEETING_INVITE: false }) } });
  const offFrom = new Date();
  const off = await call('admin', 'POST', '/api/events', { title: '[QA] No invite', startTime: new Date(Date.now() + 4 * 86400000).toISOString(), endTime: new Date(Date.now() + 4 * 86400000 + 3600000).toISOString(), clientId: 'client-bright-bakery', projectId: 'proj-bakery-redesign', selectedEmployeeIds: [EMP], inviteClient: true });
  if (off.b.event) await call('admin', 'DELETE', '/api/events/' + off.b.event.id);
  check('F40', 'With meeting emails off in Settings, no invite is queued', off.s === 200 && (await p.notification.count({ where: { type: 'MEETING_INVITE', createdAt: { gte: offFrom } } })) === 0, off.s);
  await p.account.update({ where: { id: 'account-alpha' }, data: { emailSettings: acct.emailSettings } });
  await done(__dirname + '/../results/features.results.json');
})().catch(async (e) => {
  console.error('CRASH', e);
  await cleanup().catch((x) => console.error('cleanup failed', x));
  await p.$disconnect();
});
