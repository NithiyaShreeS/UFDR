// Creates the default admin user and a demo forensic dataset on first run.
const bcrypt = require('bcryptjs');
const { db, insert } = require('./lib-store');
const { addMessage, addCall, addLocation, isoLocal } = require('./lib-parser');
const { createCase } = require('./lib-cases');

let s = 12345; // seeded PRNG so the demo data is repeatable
const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const int = (n) => Math.floor(rnd() * n);
const pick = (a) => a[int(a.length)];

function seed() {
  if (!db.users.find((u) => u.username === 'admin')) {
    insert('users', { username: 'admin', password: bcrypt.hashSync('admin123', 10), role: 'INVESTIGATOR' });
  }
  // Migrate data created before cases existed: wrap it in one case.
  if (db.cases.length === 0 && db.contacts.length > 0) {
    const c = createCase({ name: 'Imported case' });
    ['contacts', 'messages', 'calls', 'locations', 'entities'].forEach((t) => db[t].forEach((r) => { r.caseId = c.id; }));
    return;
  }
  if (db.cases.length > 0) return;
  console.log('Generating demo forensic data...');
  const day = 86400000;
  // Two closed past cases that share a few numbers with the active case (so cross-case lookup has something to find).
  const shared = ['+1 555-0101', '+44 555-0102', '+49 555-0103'];
  const past = [
    { name: 'Cyber Fraud Ring', notes: 'Phishing and wire-fraud investigation. Closed after arrests.', ago: 210, people: [['Marcus Webb', shared[0]], ['Lena Fischer', '+49 555-0777'], ['Raj Menon', '+91 98765 40001']],
      texts: ['Move the cash through the mixer', 'Wire sent, confirm receipt', 'Use the new wallet: 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'] },
    { name: 'Smuggling Network', notes: 'Cross-border courier case. Evidence handed to prosecution.', ago: 95, people: [['Omar Haddad', '+971 50 555 0188'], ['Chen Wei', '+86 138 0000 0001'], ['Unknown Courier', shared[1]], ['Sofia Rossi', shared[2]]],
      texts: ['Meet at the usual place tomorrow', 'Package arrives Friday', 'Delete this chat after reading'] },
  ];
  for (const p of past) {
    const c = createCase({ name: p.name, notes: p.notes, status: 'closed' }, true, new Date(Date.now() - p.ago * day).toISOString());
    const t0 = Date.now() - p.ago * day;
    const stamp = (i) => isoLocal(new Date(t0 + i * 3600000));
    p.people.forEach(([name, phone]) => insert('contacts', { name, phone, deleted: false }));
    for (let i = 0; i < 18; i++) {
      const [, phone] = p.people[i % p.people.length]; const out = i % 2 === 0;
      addMessage({ sender: out ? 'Suspect' : phone, receiver: out ? phone : 'Suspect', message: p.texts[i % p.texts.length], timestamp: stamp(i), is_deleted: i % 6 === 0 });
    }
    for (let i = 0; i < 6; i++) { const [, phone] = p.people[i % p.people.length]; addCall({ caller: i % 2 ? 'Suspect' : phone, receiver: i % 2 ? phone : 'Suspect', duration: 40 + i * 37, call_time: stamp(i * 3), is_deleted: false }); }
  }
  createCase({ name: 'Demo Investigation', notes: 'Sample dataset generated on first start.' });
  const first = ['Amit', 'Rahul', 'Priya', 'Sneha', 'Vikram', 'Raj', 'Neha', 'John', 'Sarah', 'David', 'Michael', 'Emma'];
  const last = ['Sharma', 'Verma', 'Singh', 'Patel', 'Kumar', 'Smith', 'Jones', 'Taylor', 'Brown', 'Wilson'];
  const contacts = [];
  for (let i = 1; i <= 20; i++) {
    contacts.push(insert('contacts', {
      name: `${pick(first)} ${pick(last)} (Intl)`,
      phone: i <= 3 ? shared[i - 1] : `${pick(['+1', '+44', '+49', '+61', '+81'])} 555-01${String(i).padStart(2, '0')}`,
      deleted: rnd() < 0.1,
    }));
  }
  for (let i = 21; i <= 100; i++) {
    contacts.push(insert('contacts', {
      name: `${pick(first)} ${pick(last)}`, phone: `+91 98765 43${String(i).padStart(3, '0')}`, deleted: rnd() < 0.05,
    }));
  }
  const base = Date.now() - 10 * 86400000;
  const when = () => isoLocal(new Date(base + int(14400) * 60000));
  const regular = ['Hey, are we still on for meeting today?', "Ok, I'll send you the details shortly.", 'Where are you?',
    'Got it, thanks!', 'Can you check the file I sent?', "Let's catch up tomorrow.", "Call me when you're free.", 'Did you review the case details?'];
  const crypto = ['Send 0.5 BTC to my wallet: 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
    'Transaction confirmed. Use this ETH address: 0x71C7656EC7ab88b098defB751B7401B5f6d8976F', 'Do you prefer Bitcoin or Cash?',
    "I've initialized the crypto transfer. Check your wallet.", 'Wallet backup phrase: correct horse battery staple',
    'We need to obfuscate the transaction through a mixer.', 'What is your wallet ID? Send it quick.',
    'Use Tor to open the local wallet portal.', 'Transfer completed to address 3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy',
    'Keep the BTC transaction details private.'];
  const mk = (peerPool, texts, delP) => {
    const peer = pick(peerPool);
    const out = rnd() < 0.5;
    addMessage({ sender: out ? 'Suspect' : peer.phone, receiver: out ? peer.phone : 'Suspect', message: pick(texts), timestamp: when(), is_deleted: rnd() < delP });
  };
  for (let i = 0; i < 30; i++) mk(contacts.slice(0, 20), crypto, 0.2);
  for (let i = 0; i < 470; i++) mk(contacts, regular, 0.1);
  for (let i = 0; i < 200; i++) {
    const peer = pick(contacts); const out = rnd() < 0.5;
    addCall({ caller: out ? 'Suspect' : peer.phone, receiver: out ? peer.phone : 'Suspect', duration: int(3600), call_time: when(), is_deleted: rnd() < 0.15 });
  }
  for (let i = 0; i < 50; i++) addLocation({ latitude: 12.9716 + (rnd() - 0.5) * 0.1, longitude: 77.5946 + (rnd() - 0.5) * 0.1, timestamp: when() });
}
module.exports = { seed };
