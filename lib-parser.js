// Parses UFDR exports (JSON or XML) into the datastore.
const { XMLParser } = require('fast-xml-parser');
const { insert } = require('./lib-store');
const { extractEntities } = require('./lib-entities');

const pad = (n) => String(n).padStart(2, '0');
function isoLocal(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function parseDate(v) {
  if (!v) return isoLocal(new Date());
  const d = new Date(v);
  return isNaN(d) ? isoLocal(new Date()) : isoLocal(d);
}
const bool = (v) => v === true || String(v).toLowerCase() === 'true';
const str = (v) => (v === undefined || v === null ? '' : String(v));

function addContact(c) { return insert('contacts', { name: str(c.name), phone: str(c.phone), deleted: bool(c.is_deleted ?? c.deleted) }); }
function addMessage(m) {
  const row = insert('messages', {
    sender: str(m.sender), receiver: str(m.receiver), message: str(m.message ?? m.body),
    timestamp: parseDate(m.timestamp), deleted: bool(m.is_deleted ?? m.deleted),
  });
  for (const e of extractEntities(row.message, 'Message', row.id)) insert('entities', e);
  return row;
}
function addCall(c) {
  return insert('calls', {
    caller: str(c.caller), receiver: str(c.receiver), duration: parseInt(c.duration, 10) || 0,
    callTime: parseDate(c.call_time ?? c.callTime), deleted: bool(c.is_deleted ?? c.deleted),
  });
}
function addLocation(l) {
  return insert('locations', { latitude: parseFloat(l.latitude) || 0, longitude: parseFloat(l.longitude) || 0, timestamp: parseDate(l.timestamp) });
}

function parseJson(text) {
  const root = JSON.parse(text);
  const arr = (x) => (Array.isArray(x) ? x : []);
  const counts = { contacts: 0, messages: 0, calls: 0, locations: 0 };
  arr(root.contacts).forEach((x) => { addContact(x); counts.contacts++; });
  arr(root.messages).forEach((x) => { addMessage(x); counts.messages++; });
  arr(root.calls).forEach((x) => { addCall(x); counts.calls++; });
  arr(root.locations).forEach((x) => { addLocation(x); counts.locations++; });
  return counts;
}

function findAll(node, name, acc = []) {
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === name) (Array.isArray(v) ? v : [v]).forEach((x) => acc.push(typeof x === 'object' ? x : {}));
      findAll(v, name, acc);
    }
  }
  return acc;
}
function parseXml(text) {
  const root = new XMLParser({ ignoreAttributes: true, parseTagValue: false }).parse(text);
  const counts = { contacts: 0, messages: 0, calls: 0, locations: 0 };
  findAll(root, 'contact').forEach((x) => { addContact(x); counts.contacts++; });
  findAll(root, 'message').forEach((x) => { addMessage(x); counts.messages++; });
  findAll(root, 'call').forEach((x) => { addCall(x); counts.calls++; });
  findAll(root, 'location').forEach((x) => { addLocation(x); counts.locations++; });
  return counts;
}
module.exports = { parseJson, parseXml, addContact, addMessage, addCall, addLocation, isoLocal };
