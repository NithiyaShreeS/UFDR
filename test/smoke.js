// API smoke test: node test/smoke.js  (uses a throwaway database)
const os = require('os'), path = require('path'), fs = require('fs'), assert = require('assert');
process.env.UFDR_DB = path.join(os.tmpdir(), `ufdr-test-${Date.now()}.json`);
const app = require('../server');
const srv = app.listen(0, async () => {
  const base = `http://localhost:${srv.address().port}`;
  const j = async (p, o = {}) => { const r = await fetch(base + p, o); const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = t; } return { s: r.status, b }; };
  try {
    assert.equal((await j('/api/dashboard/stats')).s, 401);
    assert.equal((await j('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'bad' }) })).s, 401);
    const login = await j('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin123' }) });
    assert.equal(login.s, 200);
    const H = { Authorization: 'Bearer ' + login.b.accessToken, 'Content-Type': 'application/json' };
    const stats = (await j('/api/dashboard/stats', { headers: H })).b;
    assert.equal(stats.totalMessages, 500); assert.equal(stats.totalCalls, 200); assert.equal(stats.totalContacts, 100);
    for (const p of ['/api/search?keyword=btc', '/api/search?foreignOnly=true&deletedOnly=true', '/api/graph', '/api/timeline', '/api/deleted', '/api/reports/summary']) {
      const r = await j(p, { headers: H }); assert.equal(r.s, 200, p);
    }
    const ai = await j('/api/ai/query', { method: 'POST', headers: H, body: JSON.stringify({ query: 'show crypto wallets' }) });
    assert.equal(ai.b.type, 'crypto');
    for (const f of ['sample_ufdr.json', 'sample_ufdr.xml']) {
      const fd = new FormData(); fd.append('file', new Blob([fs.readFileSync(path.join(__dirname, '..', 'sample-data', f))]), f);
      const up = await fetch(base + '/api/ufdr/upload', { method: 'POST', headers: { Authorization: H.Authorization }, body: fd });
      assert.equal(up.status, 200, f + ': ' + await up.clone().text());
    }
    const after = (await j('/api/dashboard/stats', { headers: H })).b;
    assert.equal(after.totalMessages, 504); assert.equal(after.totalContacts, 104);
    for (const p of ['/api/messages?page=2&size=5&keyword=btc', '/api/calls/analysis', '/api/contacts/analysis']) assert.equal((await j(p, { headers: H })).s, 200, p);
    assert.equal((await j('/api/messages?size=5', { headers: H })).b.items.length, 5);
    const cases = (await j('/api/cases', { headers: H })).b; assert.equal(cases.length, 3); assert.ok(cases[0].active);
    const look = (await j('/api/cases/lookup?q=' + encodeURIComponent('555-0101'), { headers: H })).b; assert.ok(look.matches.length >= 2, 'cross-case lookup');
    const g = (await j('/api/graph?limit=5', { headers: H })).b; assert.equal(g.length, 11); assert.equal(g[0].data.shown, 5);
    const nc = (await j('/api/cases', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Test case' }) })).b;
    assert.equal((await j('/api/dashboard/stats', { headers: H })).b.totalMessages, 0);
    await j('/api/cases/' + cases[0].id + '/activate', { method: 'POST', headers: H });
    assert.equal((await j('/api/dashboard/stats', { headers: H })).b.totalMessages, 504);
    assert.equal((await fetch(base + '/api/cases/' + nc.id, { method: 'DELETE', headers: H })).status, 200);
    assert.equal((await j('/api/cases', { headers: H })).b.length, 3);
    console.log('ALL API CHECKS PASSED');
    srv.close(); process.exit(0);
  } catch (e) { console.error('FAILED:', e.message); process.exit(1); }
});
