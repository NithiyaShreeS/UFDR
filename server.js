const path = require('path');
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { db, save } = require('./lib-store');
const { parseJson, parseXml } = require('./lib-parser');
const { seed } = require('./lib-seed');
const { createCase, activeCase } = require('./lib-cases');

seed();
if (!db.jwtSecret) { db.jwtSecret = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex'); save(); }
const SECRET = process.env.JWT_SECRET || db.jwtSecret;

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Data of the ACTIVE case only (every record carries a caseId).
const D = {};
['contacts', 'messages', 'calls', 'locations', 'entities'].forEach((t) => Object.defineProperty(D, t, { get: () => db[t].filter((r) => r.caseId === db.activeCaseId) }));

// ---------- helpers ----------
const isForeign = (p) => typeof p === 'string' && p.startsWith('+') && !p.startsWith('+91');
const isSuspect = (s) => String(s || '').toLowerCase() === 'suspect';
const ts = (s) => Date.parse(s);
const wrap = (fn) => (req, res) => { try { fn(req, res); } catch (e) { console.error(e); res.status(500).send(e.message); } };
const SUSPICIOUS = ['drug', 'kill', 'meet', 'transfer', 'crypto', 'bitcoin', 'btc', 'wallet', 'hack', 'wire', 'cash'];
const msgHas = (kw) => D.messages.filter((m) => (m.message || '').toLowerCase().includes(kw));
const peerOf = (a, b) => (isSuspect(a) ? b : a);

const caseInfo = () => { const c = activeCase(); return c ? { id: c.id, caseNumber: c.caseNumber, name: c.name, status: c.status } : null; };

// ---------- auth ----------
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = db.users.find((u) => u.username === username);
  if (!user || !bcrypt.compareSync(String(password || ''), user.password)) return res.status(401).send('Invalid username or password');
  const token = jwt.sign({ sub: user.username, role: user.role }, SECRET, { expiresIn: '24h' });
  res.json({ accessToken: token, token, tokenType: 'Bearer' });
});

function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return res.status(401).send('Missing token');
  try { req.user = jwt.verify(h.slice(7), SECRET); next(); } catch (_) { res.status(401).send('Invalid or expired token'); }
}
app.use('/api', requireAuth);

// ---------- dashboard ----------
app.get('/api/dashboard/stats', wrap((req, res) => {
  const suspiciousKeywords = SUSPICIOUS.reduce((n, kw) => n + msgHas(kw).length, 0);
  const wallets = new Set(D.entities.filter((e) => /wallet/i.test(e.type)).map((e) => e.value));
  const images = D.messages.filter((m) => /\.(jpg|jpeg|png)/i.test(m.message || '')).length;
  const recentActivities = [...D.messages].sort((a, b) => ts(b.timestamp) - ts(a.timestamp)).slice(0, 5).map((m) => ({
    time: m.timestamp, type: 'MESSAGE',
    description: `Msg from ${m.sender}: ${m.message.length > 30 ? m.message.slice(0, 30) + '...' : m.message}`,
  }));
  res.json({
    totalMessages: D.messages.length, totalCalls: D.calls.length, totalContacts: D.contacts.length,
    totalImages: images, suspiciousKeywords, foreignNumbers: D.contacts.filter((c) => isForeign(c.phone)).length,
    cryptoWallets: wallets.size, recentActivities, case: caseInfo(),
    deletedRecords: D.messages.filter((m) => m.deleted).length + D.calls.filter((c) => c.deleted).length + D.contacts.filter((c) => c.deleted).length,
    suspiciousRecords: D.messages.filter((m) => SUSPICIOUS.some((k) => (m.message || '').toLowerCase().includes(k))).length,
  });
}));

// ---------- upload ----------
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
app.post('/api/ufdr/upload', upload.single('file'), wrap((req, res) => {
  const t0 = Date.now();
  if (!req.file || !req.file.size) return res.status(400).send('Please select a file to upload.');
  const name = (req.file.originalname || '').toLowerCase();
  const text = req.file.buffer.toString('utf8').replace(/^﻿/, '');
  try {
    let counts;
    if (name.endsWith('.json')) counts = parseJson(text);
    else if (name.endsWith('.xml')) counts = parseXml(text);
    else return res.status(400).send('Unsupported file format. Please upload JSON or XML.');
    res.json({ message: 'File uploaded and processed successfully.', filename: req.file.originalname, sizeBytes: req.file.size, durationMs: Date.now() - t0, ...counts });
  } catch (e) { res.status(500).send('Error parsing file: ' + e.message); }
}));

// ---------- search ----------
app.get('/api/search', wrap((req, res) => {
  const { keyword, phone, contactName, startDate, endDate } = req.query;
  const foreignOnly = req.query.foreignOnly === 'true';
  const deletedOnly = req.query.deletedOnly === 'true';
  const start = startDate ? ts(startDate) : null; const end = endDate ? ts(endDate) : null;
  const kw = (keyword || '').toLowerCase(); const nm = (contactName || '').toLowerCase();
  const inRange = (t) => (!start || ts(t) >= start) && (!end || ts(t) <= end);
  const del = (x) => (deletedOnly ? x.deleted : !x.deleted);
  const has = (v, q) => String(v || '').includes(q);

  const messages = D.messages.filter((m) => del(m) && (!kw || (m.message || '').toLowerCase().includes(kw))
    && (!phone || has(m.sender, phone) || has(m.receiver, phone)) && inRange(m.timestamp)
    && (!foreignOnly || isForeign(m.sender) || isForeign(m.receiver)));
  const calls = D.calls.filter((c) => del(c) && (!phone || has(c.caller, phone) || has(c.receiver, phone)) && inRange(c.callTime)
    && (!foreignOnly || isForeign(c.caller) || isForeign(c.receiver)));
  const contacts = D.contacts.filter((c) => del(c) && (!nm || (c.name || '').toLowerCase().includes(nm))
    && (!phone || has(c.phone, phone)) && (!foreignOnly || isForeign(c.phone)));
  res.json({ messages, calls, contacts });
}));

// ---------- AI assistant (rule-based) ----------
app.post('/api/ai/query', wrap((req, res) => {
  const q = String((req.body || {}).query || '').trim();
  if (!q) return res.status(400).send('Query is empty');
  const l = q.toLowerCase();
  const out = {};
  if (/crypto|bitcoin|wallet|\beth\b|btc/.test(l)) {
    const seen = new Set();
    const data = ['btc', 'crypto', 'wallet', 'bitcoin'].flatMap((k) => msgHas(k)).filter((m) => !seen.has(m.id) && seen.add(m.id)).slice(0, 15);
    Object.assign(out, { type: 'crypto', data, summary: `AI Analysis: Identified ${data.length} messages discussing cryptocurrency, wallets, or transfers. These may indicate financial transactions of interest.` });
  } else if (/foreign|international/.test(l)) {
    const data = D.contacts.filter((c) => isForeign(c.phone)).slice(0, 10);
    Object.assign(out, { type: 'foreign', data, summary: `AI Analysis: Detected ${data.length} contacts with foreign/international phone country codes. Recommended to check call records for these contacts.` });
  } else if (/deleted/.test(l)) {
    const messages = D.messages.filter((m) => m.deleted).slice(0, 10); const calls = D.calls.filter((c) => c.deleted).slice(0, 10);
    Object.assign(out, { type: 'deleted', messages, calls, summary: `AI Analysis: Found ${messages.length + calls.length} deleted communications (showing up to 10 of each). Review the timestamps for deletion patterns.` });
  } else if (/most|frequent|communicated/.test(l)) {
    const counts = {};
    D.messages.forEach((m) => { const p = peerOf(m.sender, m.receiver); counts[p] = (counts[p] || 0) + 1; });
    const calls = {};
    D.calls.forEach((c) => { const p = peerOf(c.caller, c.receiver); calls[p] = (calls[p] || 0) + 1; });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const name = top ? (D.contacts.find((c) => c.phone === top[0]) || {}).name : null;
    Object.assign(out, { type: 'stats', summary: top
      ? `AI Analysis: ${name ? name + ' ' : ''}(${top[0]}) has the highest communication frequency, with ${top[1]} messages and ${calls[top[0]] || 0} calls in the analyzed data.`
      : 'AI Analysis: No communication data available yet.' });
  } else {
    Object.assign(out, { type: 'general', data: D.messages.slice(0, 5), summary: 'AI Analysis: Processed query. Showing general activity records. Try asking about crypto, foreign contacts, deleted data, or the most frequent contact.' });
  }
  res.json(out);
}));

// ---------- graph (simplified: top contacts only) ----------
app.get('/api/graph', wrap((req, res) => {
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const foreignOnly = req.query.foreignOnly === 'true';
  const mc = {}; const cc = {}; const last = {};
  D.messages.forEach((m) => { const p = peerOf(m.sender, m.receiver); if (!p) return; mc[p] = (mc[p] || 0) + 1; if (!last[p] || ts(m.timestamp) > ts(last[p])) last[p] = m.timestamp; });
  D.calls.forEach((c) => { const p = peerOf(c.caller, c.receiver); if (!p) return; cc[p] = (cc[p] || 0) + 1; if (!last[p] || ts(c.callTime) > ts(last[p])) last[p] = c.callTime; });
  const seen = new Set(); const people = [];
  for (const c of D.contacts) {
    if (!c.phone || seen.has(c.phone)) continue; seen.add(c.phone);
    const msgs = mc[c.phone] || 0; const calls = cc[c.phone] || 0;
    if (msgs + calls === 0 || (foreignOnly && !isForeign(c.phone))) continue;
    people.push({ phone: c.phone, name: c.name || c.phone, msgs, calls, weight: msgs + calls, foreign: isForeign(c.phone), deleted: c.deleted, last: last[c.phone] || null });
  }
  people.sort((a, b) => b.weight - a.weight);
  const top = people.slice(0, limit);
  const elements = [{ data: { id: 'suspect', label: 'Device Owner', center: true, totalContacts: people.length, shown: top.length } }];
  top.forEach((p, i) => {
    elements.push({ data: { id: p.phone, label: p.name, rank: i + 1, ...p } });
    elements.push({ data: { id: 'e-' + p.phone, source: 'suspect', target: p.phone, weight: p.weight, label: `${p.msgs} msgs · ${p.calls} calls` } });
  });
  res.json(elements);
}));

// ---------- timeline ----------
app.get('/api/timeline', wrap((req, res) => {
  const start = req.query.startDate ? ts(req.query.startDate) : null; const end = req.query.endDate ? ts(req.query.endDate) : null;
  const ev = [
    ...D.messages.map((m) => ({ type: 'MESSAGE', timestamp: m.timestamp, title: `Message from ${m.sender} to ${m.receiver}`, details: m.message })),
    ...D.calls.map((c) => ({ type: 'CALL', timestamp: c.callTime, title: `Call between ${c.caller} and ${c.receiver}`, details: `Duration: ${c.duration} seconds` })),
    ...D.locations.map((x) => ({ type: 'LOCATION', timestamp: x.timestamp, title: 'Device Location Pinged', details: `Lat: ${x.latitude}, Long: ${x.longitude}` })),
  ].filter((e) => e.timestamp && (!start || ts(e.timestamp) >= start) && (!end || ts(e.timestamp) <= end))
    .sort((a, b) => ts(b.timestamp) - ts(a.timestamp));
  res.json(ev);
}));

// ---------- deleted evidence ----------
app.get('/api/deleted', wrap((req, res) => {
  const messages = D.messages.filter((m) => m.deleted); const calls = D.calls.filter((c) => c.deleted);
  const contacts = D.contacts.filter((c) => c.deleted);
  const total = messages.length + calls.length + contacts.length; const sus = total > 10;
  res.json({ messages, calls, contacts, suspiciousDeletionDetected: sus, totalDeletedCount: total,
    warningMessage: sus ? 'Suspicious Deletion Detected: Large deletion event detected. Investigate timestamps immediately.' : null });
}));

// ---------- report ----------
app.get('/api/reports/summary', wrap((req, res) => {
  const counts = {};
  D.messages.forEach((m) => { const p = peerOf(m.sender, m.receiver); if (p) counts[p] = (counts[p] || 0) + 1; });
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const topPhone = top ? top[0] : 'None';
  const topName = (D.contacts.find((c) => c.phone === topPhone) || {}).name || topPhone;
  const foreign = D.contacts.filter((c) => isForeign(c.phone));
  const seen = new Set();
  const cryptoMsgs = ['btc', 'wallet', 'crypto'].flatMap((k) => msgHas(k)).filter((m) => !seen.has(m.id) && seen.add(m.id));
  const keyFindings = [`Identified ${foreign.length} international communication links.`, `Found ${cryptoMsgs.length} financial transactions/wallets indicators.`];
  if (D.messages.filter((m) => m.deleted).length + D.calls.filter((c) => c.deleted).length > 10) keyFindings.push('Alert: High volume of deleted records detected. Possible anti-forensics activity.');
  res.json({ caseNumber: (activeCase() || {}).caseNumber || 'N/A', caseName: (activeCase() || {}).name || '', analyst: (activeCase() || {}).investigator || 'Investigator Admin', extractionDate: new Date().toString(),
    sourceDevice: 'Android/iOS Extraction Dump (UFDR)', mostContactedPerson: `${topName} (${topPhone})`,
    foreignContactsCount: foreign.length, foreignContacts: foreign, cryptoMessagesCount: cryptoMsgs.length,
    cryptoMessages: cryptoMsgs.slice(0, 5), keyFindings });
}));


// ---------- messages (paged) ----------
app.get('/api/messages', wrap((req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const size = Math.min(100, Math.max(1, parseInt(req.query.size, 10) || 10));
  const kw = String(req.query.keyword || '').toLowerCase();
  const rows = D.messages.filter((m) => !kw || (m.message || '').toLowerCase().includes(kw)
    || String(m.sender).toLowerCase().includes(kw) || String(m.receiver).toLowerCase().includes(kw))
    .sort((a, b) => ts(b.timestamp) - ts(a.timestamp));
  res.json({ total: rows.length, page, size, pages: Math.max(1, Math.ceil(rows.length / size)), items: rows.slice((page - 1) * size, page * size) });
}));

// ---------- call analysis ----------
app.get('/api/calls/analysis', wrap((req, res) => {
  const per = {};
  let outgoing = 0, incoming = 0, missed = 0;
  for (const c of D.calls) {
    if (isSuspect(c.caller)) outgoing++; else incoming++;
    if (!c.duration) missed++;
    const p = peerOf(c.caller, c.receiver);
    per[p] = per[p] || { phone: p, calls: 0, totalDuration: 0 };
    per[p].calls++; per[p].totalDuration += c.duration || 0;
  }
  const nameOf = (p) => (D.contacts.find((c) => c.phone === p) || {}).name || '';
  const ranked = Object.values(per).sort((a, b) => b.calls - a.calls);
  const top = ranked[0] ? { ...ranked[0], name: nameOf(ranked[0].phone) } : null;
  const foreign = ranked.filter((r) => isForeign(r.phone)).slice(0, 6).map((r) => ({ ...r, name: nameOf(r.phone) }));
  const recent = [...D.calls].sort((a, b) => ts(b.callTime) - ts(a.callTime)).slice(0, 25);
  res.json({ total: D.calls.length, outgoing, incoming, missed, mostContacted: top, foreign, recent });
}));

// ---------- contact analysis ----------
app.get('/api/contacts/analysis', wrap((req, res) => {
  const stat = {};
  const touch = (p, t, kind) => {
    const x = (stat[p] = stat[p] || { calls: 0, messages: 0, last: null });
    x[kind]++; if (t && (!x.last || ts(t) > ts(x.last))) x.last = t;
  };
  D.messages.forEach((m) => touch(peerOf(m.sender, m.receiver), m.timestamp, 'messages'));
  D.calls.forEach((c) => touch(peerOf(c.caller, c.receiver), c.callTime, 'calls'));
  const rows = D.contacts.map((c) => {
    const x = stat[c.phone] || { calls: 0, messages: 0, last: null };
    return { id: c.id, name: c.name, phone: c.phone, calls: x.calls, messages: x.messages, lastContact: x.last, deleted: c.deleted, foreign: isForeign(c.phone) };
  }).sort((a, b) => (b.calls + b.messages) - (a.calls + a.messages));
  res.json(rows);
}));

// ---------- settings ----------
app.post('/api/auth/change-password', wrap((req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const user = db.users.find((u) => u.username === req.user.sub);
  if (!user || !bcrypt.compareSync(String(currentPassword || ''), user.password)) return res.status(400).send('Current password is incorrect.');
  if (!newPassword || String(newPassword).length < 6) return res.status(400).send('New password must be at least 6 characters.');
  user.password = bcrypt.hashSync(String(newPassword), 10); save();
  res.send('Password changed.');
}));
app.delete('/api/data', wrap((req, res) => {
  ['contacts', 'messages', 'calls', 'locations', 'entities'].forEach((t) => { db[t] = db[t].filter((r) => r.caseId !== db.activeCaseId); });
  save(); res.send('All data of the active case cleared.');
}));


// ---------- cases (past cases) ----------
const caseStats = (c) => {
  const inCase = (t) => db[t].filter((r) => r.caseId === c.id);
  const msgs = inCase('messages'), calls = inCase('calls'), contacts = inCase('contacts');
  return { ...c, active: c.id === db.activeCaseId, counts: { messages: msgs.length, calls: calls.length, contacts: contacts.length,
    foreign: contacts.filter((x) => isForeign(x.phone)).length, deleted: msgs.filter((x) => x.deleted).length + calls.filter((x) => x.deleted).length + contacts.filter((x) => x.deleted).length } };
};
app.get('/api/cases', wrap((req, res) => {
  const q = String(req.query.q || '').toLowerCase(); const status = req.query.status;
  const list = db.cases.filter((c) => (!q || `${c.caseNumber} ${c.name} ${c.notes} ${c.investigator}`.toLowerCase().includes(q)) && (!status || status === 'all' || c.status === status))
    .map(caseStats).sort((a, b) => (b.active - a.active) || (Date.parse(b.createdAt) - Date.parse(a.createdAt)));
  res.json(list);
}));
app.post('/api/cases', wrap((req, res) => {
  const { name, investigator, notes } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).send('Case name is required.');
  res.json(caseStats(createCase({ name, investigator: investigator || req.user.sub, notes })));
}));
app.get('/api/cases/lookup', wrap((req, res) => {
  const q = String(req.query.q || '').trim(); if (q.length < 3) return res.status(400).send('Enter at least 3 characters.');
  const ql = q.toLowerCase(); const digits = q.replace(/\D/g, '');
  const samePhone = (p) => digits.length >= 5 && String(p || '').replace(/\D/g, '').includes(digits);
  const out = [];
  for (const c of db.cases) {
    const own = (t) => db[t].filter((r) => r.caseId === c.id);
    const contacts = own('contacts').filter((x) => x.name.toLowerCase().includes(ql) || samePhone(x.phone));
    const messages = own('messages').filter((m) => (m.message || '').toLowerCase().includes(ql) || samePhone(m.sender) || samePhone(m.receiver));
    const calls = own('calls').filter((x) => samePhone(x.caller) || samePhone(x.receiver));
    const ents = own('entities').filter((e) => String(e.value).toLowerCase().includes(ql));
    if (contacts.length + messages.length + calls.length + ents.length === 0) continue;
    out.push({ case: { id: c.id, caseNumber: c.caseNumber, name: c.name, status: c.status, active: c.id === db.activeCaseId, createdAt: c.createdAt },
      contacts: contacts.slice(0, 5), messages: messages.slice(0, 5), calls: calls.slice(0, 5),
      totals: { contacts: contacts.length, messages: messages.length, calls: calls.length, entities: ents.length } });
  }
  res.json({ query: q, matches: out });
}));
app.post('/api/cases/:id/activate', wrap((req, res) => {
  const c = db.cases.find((x) => x.id === +req.params.id); if (!c) return res.status(404).send('Case not found.');
  db.activeCaseId = c.id; save(); res.json(caseStats(c));
}));
app.put('/api/cases/:id', wrap((req, res) => {
  const c = db.cases.find((x) => x.id === +req.params.id); if (!c) return res.status(404).send('Case not found.');
  const { name, notes, status } = req.body || {};
  if (name !== undefined && String(name).trim()) c.name = String(name).trim();
  if (notes !== undefined) c.notes = String(notes);
  if (status === 'open' || status === 'closed') c.status = status;
  save(); res.json(caseStats(c));
}));
app.delete('/api/cases/:id', wrap((req, res) => {
  const id = +req.params.id; const c = db.cases.find((x) => x.id === id); if (!c) return res.status(404).send('Case not found.');
  ['contacts', 'messages', 'calls', 'locations', 'entities'].forEach((t) => { db[t] = db[t].filter((r) => r.caseId !== id); });
  db.cases = db.cases.filter((x) => x.id !== id);
  if (db.activeCaseId === id) { const next = [...db.cases].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]; if (next) db.activeCaseId = next.id; else createCase({ name: 'New case' }); }
  save(); res.send('Case deleted.');
}));

app.use('/api', (req, res) => res.status(404).send('Not found'));

const PORT = process.env.PORT || 8080;
if (require.main === module) {
  app.listen(PORT, () => console.log(`\nUFDR Analyzer running:  http://localhost:${PORT}\nLogin: admin / admin123\n`));
}
module.exports = app;
