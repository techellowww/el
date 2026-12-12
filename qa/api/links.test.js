// Client-link reissue + staff previews, on a QA client with a .local email (removed at the end).
const { call, p, check, raw, done } = require('./lib');
const startTime = new Date();
let clientId;
(async () => {
  let r = await call('admin', 'POST', '/api/clients', { name: '[QA] Link Client', email: 'qa-links@clienthub.local' });
  clientId = r.b.client.id;

  // Invoice: draft -> no link yet
  r = await call('admin', 'POST', '/api/invoices', { clientId, items: [{ description: '[QA] work', quantity: 2, unitPriceCents: 5000 }] });
  const invId = r.b.invoice.id;
  r = await call('admin', 'POST', `/api/invoices/${invId}/link`);
  check('L1', 'A draft invoice has no client link to reissue (400)', r.s === 400, r);
  r = await call('admin', 'PATCH', `/api/invoices/${invId}`, { action: 'SEND' });
  const firstInvUrl = r.b.invoiceUrl;
  let page = await raw('GET', firstInvUrl);
  check('L2', 'The link created at send time opens the invoice', r.s === 200 && firstInvUrl && page.s === 200, { s: r.s, url: !!firstInvUrl, page: page.s });
  const hashRow = await p.invoice.findUnique({ where: { id: invId }, select: { tokenHash: true } });
  page = await raw('GET', `/invoice/${hashRow.tokenHash}`);
  check('L3', 'The old button URL (built from the stored hash) does not work - the bug being fixed', page.s === 404, page.s);
  r = await call('emp', 'POST', `/api/invoices/${invId}/link`);
  check('L4', 'Employees cannot create invoice links', r.s === 403, r.s);
  r = await call('beta', 'POST', `/api/invoices/${invId}/link`);
  check('L5', "Another account cannot create a link for this invoice", r.s === 404, r.s);
  r = await call('admin', 'POST', `/api/invoices/${invId}/link`);
  const newInv = r.b.url ? new URL(r.b.url, 'http://localhost:3100').pathname : null;
  const pNew = newInv && (await raw('GET', newInv));
  const pOld = await raw('GET', firstInvUrl);
  check('L6', 'Copy link issues a new invoice link that works', r.s === 200 && pNew?.s === 200 && pNew.buf.toString().includes('[QA] Link Client'), { s: r.s, page: pNew?.s });
  check('L7', 'The previous invoice link stops working', pOld.s === 404, pOld.s);
  const audit = await p.auditLog.findFirst({ where: { action: 'LINK_REISSUED', entityId: invId } });
  check('L8', 'Reissuing a link is written to the audit log', !!audit, !!audit);

  // Proposal
  r = await call('admin', 'POST', '/api/proposals', { clientId, title: '[QA] Link Proposal', contentHtml: '<p>Scope</p>' });
  const propId = r.b.proposal.id;
  r = await call('admin', 'PATCH', `/api/proposals/${propId}`, { action: 'SEND', ownerReviewed: true });
  const firstPropToken = r.b.rawToken;
  check('L9', 'Proposal sends and returns its one-time link', r.s === 200 && !!firstPropToken, { s: r.s, b: r.s !== 200 ? r.b : undefined });
  r = await call('admin', 'POST', `/api/proposals/${propId}/link`);
  const newPropToken = r.b.url && r.b.url.split('/proposal/')[1];
  const apiNew = await raw('GET', `/api/proposal/${newPropToken}`);
  const apiOld = await raw('GET', `/api/proposal/${firstPropToken}`);
  check('L10', 'Copy link issues a new proposal link that works', r.s === 200 && apiNew.s === 200 && apiNew.b?.proposal?.id === propId, { s: r.s, api: apiNew.s });
  check('L11', 'The previous proposal link stops working', apiOld.s === 404, apiOld.s);
  r = await call('emp', 'POST', `/api/proposals/${propId}/link`);
  check('L12', 'Employees cannot create proposal links', r.s === 403, r.s);

  // Staff previews
  page = await raw('GET', `/invoices/${invId}/preview`, { cookie: 'admin' });
  check('L13', 'Admin can open the invoice staff preview', page.s === 200 && page.buf.toString().includes('[QA] Link Client') && page.buf.toString().includes('Staff preview'), page.s);
  page = await raw('GET', `/proposals/${propId}/preview`, { cookie: 'admin' });
  check('L14', 'Admin can open the proposal staff preview', page.s === 200 && page.buf.toString().includes('[QA] Link Proposal') && page.buf.toString().includes('Scope'), page.s);
  page = await raw('GET', `/proposals/${propId}/preview`, { cookie: 'emp' });
  const hiddenPage = (pg, words) => { const h = pg.buf.toString(); return h.includes('NEXT_HTTP_ERROR_FALLBACK;404') && words.every((w) => !h.includes(w)); };
  // Next.js keeps status 200 once a page streams; the not-found page is what matters (no data)
  check('L15', 'Employees cannot open the proposal preview (not-found page, no proposal data)', hiddenPage(page, ['[QA] Link Proposal', 'Scope']), page.s);
  page = await raw('GET', `/invoices/${invId}/preview`, { cookie: 'beta' });
  check('L16', "Another account cannot open this invoice's preview (not-found page, no invoice data)", hiddenPage(page, ['[QA] Link Client', 'Staff preview']), page.s);
})()
  .catch((e) => console.error('CRASH', e))
  .finally(async () => {
    if (clientId) {
      const invs = await p.invoice.findMany({ where: { clientId }, select: { id: true } });
      await p.invoiceItem.deleteMany({ where: { invoiceId: { in: invs.map((i) => i.id) } } });
      await p.invoice.deleteMany({ where: { clientId } });
      await p.proposal.deleteMany({ where: { clientId } });
      await p.client.delete({ where: { id: clientId } }).catch((e) => console.log('client delete:', e.message));
    }
    const n = await p.notification.deleteMany({ where: { createdAt: { gte: startTime }, recipientEmail: { endsWith: '.local' } } });
    console.log('cleanup: QA client removed; removed', n.count, '.local notifications');
    await done(__dirname + '/../results/links.results.json');
  });
