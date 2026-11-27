// Tiny JSON-file datastore: everything lives in memory and is persisted to data/db.json.
const fs = require('fs');
const path = require('path');

const DB_FILE = process.env.UFDR_DB || path.join(__dirname, 'data', 'db.json');
const empty = () => ({ seq: 0, cases: [], users: [], contacts: [], messages: [], calls: [], locations: [], entities: [], jwtSecret: null, cases: [], activeCaseId: null });

let db = empty();
try { db = Object.assign(empty(), JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); } catch (_) { /* first run */ }

let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 200);
}
function flush() {
  try {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db));
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
  } catch (e) { console.error('Could not save database:', e.message); }
}
const CASE_TABLES = ['contacts', 'messages', 'calls', 'locations', 'entities'];
function insert(table, row) {
  row.id = ++db.seq;
  if (CASE_TABLES.includes(table) && row.caseId === undefined) row.caseId = db.activeCaseId;
  db[table].push(row);
  save();
  return row;
}
process.on('exit', flush);
process.on('SIGINT', () => { flush(); process.exit(0); });

module.exports = { db, insert, save, flush, CASE_TABLES };
