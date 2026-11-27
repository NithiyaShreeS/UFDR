// Case management helpers: every record belongs to a case; one case is "active" at a time.
const { db, insert, save } = require('./lib-store');

function nextCaseNumber(year = new Date().getFullYear()) {
  let n = db.cases.length + 1, num;
  do { num = `CASE-${year}-${String(n++).padStart(3, '0')}`; } while (db.cases.some((c) => c.caseNumber === num));
  return num;
}
function createCase({ name, investigator, notes, status } = {}, makeActive = true, createdAt) {
  const c = insert('cases', {
    caseNumber: nextCaseNumber(new Date(createdAt || Date.now()).getFullYear()), name: (name || 'Untitled case').trim(), investigator: investigator || 'Investigator Admin',
    notes: notes || '', status: status || 'open', createdAt: createdAt || new Date().toISOString(),
  });
  if (makeActive) { db.activeCaseId = c.id; save(); }
  return c;
}
const activeCase = () => db.cases.find((c) => c.id === db.activeCaseId) || null;

module.exports = { createCase, activeCase, nextCaseNumber };
