// Extra pages: Messages, Calls, Contacts, Workflow, Settings + richer Dashboard / Upload / Deleted views.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (t) => (t ? new Date(t).toLocaleString() : '-');
const fmtDur = (s) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m ${s % 60}s`; };
async function api(path, opts = {}) {
    const res = await fetch(`${API_BASE}${path}`, { headers: getHeaders(), ...opts });
    if (res.status === 401 || res.status === 403) { localStorage.removeItem('token'); token = null; showLogin(); throw new Error('Session expired - please log in again'); }
    if (!res.ok) throw new Error((await res.text()) || `Server error ${res.status}`);
    return res.json().catch(() => ({}));
}
const errBox = (el, e) => { el.innerHTML = `<p style="color:var(--error-red);padding:1rem">Error: ${esc(e.message)}</p>`; };
function goTo(page) { const li = document.querySelector(`.nav-links li[data-page="${page}"]`); if (li) li.click(); }

// ---- route new pages through the existing loadPage ----
const _loadPage = loadPage;
loadPage = function (page) {
    const content = document.getElementById('page-content');
    const pages = { messages: pageMessages, calls: pageCalls, contacts: pageContacts, cases: pageCases, settings: pageSettings };
    if (pages[page]) return pages[page](content);
    return _loadPage(page);
};

// ================= DASHBOARD =================
loadDashboard = async function () {
    const content = document.getElementById('page-content');
    content.innerHTML = `
      <div id="dashboard-view" class="view">
        <div class="case-line" id="case-line"></div>
        <div class="stats-grid">
          <div class="stat-card"><h3>Total Messages</h3><p class="stat-value" id="total-messages">...</p></div>
          <div class="stat-card"><h3>Total Calls</h3><p class="stat-value" id="total-calls">...</p></div>
          <div class="stat-card"><h3>Total Contacts</h3><p class="stat-value" id="total-contacts">...</p></div>
          <div class="stat-card"><h3>Foreign Numbers</h3><p class="stat-value" id="foreign-numbers">...</p></div>
          <div class="stat-card alert"><h3>Deleted Records</h3><p class="stat-value" id="deleted-records">...</p></div>
          <div class="stat-card alert"><h3>Suspicious Records</h3><p class="stat-value" id="suspicious-keywords">...</p></div>
        </div>
        <div class="quick-actions">
          <h3>Quick Actions</h3>
          <div class="qa-row">
            <button class="qa-btn qa-blue" data-go="upload">Upload UFDR</button>
            <button class="qa-btn qa-purple" data-go="search">Search Records</button>
            <button class="qa-btn qa-green" data-go="reports">Generate Report</button>
          </div>
        </div>
        <div class="dashboard-charts">
          <div class="chart-container"><h3>Activity - last 7 days</h3><canvas id="activityChart" style="max-height:300px"></canvas></div>
          <div class="list-container"><h3>Recent Activities</h3><ul id="recent-activities-list" class="activity-list"><li>Loading...</li></ul></div>
        </div>
      </div>`;
    content.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => goTo(b.dataset.go)));
    try {
        const d = await api('/dashboard/stats');
        if (d.case) document.getElementById('case-line').textContent = `CASE ID: ${d.case.caseNumber} - ${d.case.name}`;
        document.getElementById('total-messages').textContent = d.totalMessages;
        document.getElementById('total-calls').textContent = d.totalCalls;
        document.getElementById('total-contacts').textContent = d.totalContacts;
        document.getElementById('foreign-numbers').textContent = d.foreignNumbers;
        document.getElementById('deleted-records').textContent = d.deletedRecords;
        document.getElementById('suspicious-keywords').textContent = d.suspiciousRecords;
        const list = document.getElementById('recent-activities-list');
        list.innerHTML = (d.recentActivities || []).map((a) =>
            `<li><span class="time">${esc(new Date(a.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</span> ${esc(a.description)}</li>`).join('') || '<li>No recent activity found.</li>';
        drawActivityChart();
    } catch (e) {
        if (!/Session expired/.test(e.message)) content.innerHTML = `<div class="view"><h2>Cannot reach the UFDR server</h2><p style="color:#f87171">${esc(e.message)}</p><p>Make sure the server is running (node server.js), then reload.</p></div>`;
    }
};
async function drawActivityChart() {
    if (typeof Chart === 'undefined') return;
    const ev = await api('/timeline');
    const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i)); return d; });
    const bucket = (type) => days.map((d) => ev.filter((e) => e.type === type && new Date(e.timestamp) >= d && new Date(e.timestamp) < new Date(d.getTime() + 86400000)).length);
    const ctx = document.getElementById('activityChart'); if (!ctx) return;
    new Chart(ctx.getContext('2d'), { type: 'line', data: { labels: days.map((d) => d.toLocaleDateString([], { weekday: 'short', day: 'numeric' })),
        datasets: [{ label: 'Messages', data: bucket('MESSAGE'), borderColor: '#00d2ff', backgroundColor: 'rgba(0,210,255,.1)', fill: true, tension: .4 },
                   { label: 'Calls', data: bucket('CALL'), borderColor: '#00e676', backgroundColor: 'rgba(0,230,118,.08)', fill: true, tension: .4 }] },
        options: { responsive: true, plugins: { legend: { labels: { color: '#94a3b8' } } },
            scales: { y: { grid: { color: '#2d3748' }, ticks: { color: '#94a3b8' } }, x: { grid: { color: '#2d3748' }, ticks: { color: '#94a3b8' } } } } });
}

// ================= UPLOAD (with summary) =================
renderUpload = function () {
    return `<div class="upload-container">
      <h2>Upload UFDR File</h2>
      <p style="color:var(--text-secondary);margin-bottom:1.2rem">Supports .xml and .json UFDR extraction reports.</p>
      <div class="drop-zone" id="drop-zone"><p>Drag &amp; Drop UFDR file here or click to browse</p>
        <input type="file" id="file-input" hidden accept=".json,.xml"></div>
      <div class="file-chip hidden" id="file-chip"></div>
      <button class="btn-primary hidden" id="upload-btn" style="margin-top:1rem;width:100%">UPLOAD &amp; PROCESS</button>
      <div id="upload-status" class="status-msg"></div>
      <div id="upload-summary"></div></div>`;
};
initUploadEvents = function () {
    const zone = document.getElementById('drop-zone'), input = document.getElementById('file-input');
    const chip = document.getElementById('file-chip'), btn = document.getElementById('upload-btn');
    const status = document.getElementById('upload-status'), sum = document.getElementById('upload-summary');
    let file = null;
    const pick = (f) => { file = f; chip.classList.remove('hidden'); btn.classList.remove('hidden');
        chip.innerHTML = `📄 ${esc(f.name)} <span>${(f.size / 1048576).toFixed(2)} MB</span> <a href="#" id="chip-remove">Remove</a>`;
        document.getElementById('chip-remove').onclick = (e) => { e.preventDefault(); file = null; input.value = ''; chip.classList.add('hidden'); btn.classList.add('hidden'); }; };
    zone.addEventListener('click', () => input.click());
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('dragover'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
    zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('dragover'); if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]); });
    input.addEventListener('change', () => { if (input.files[0]) pick(input.files[0]); });
    btn.addEventListener('click', async () => {
        if (!file) return;
        status.className = 'status-msg info'; status.textContent = 'Processing file...'; sum.innerHTML = ''; btn.disabled = true;
        const fd = new FormData(); fd.append('file', file);
        try {
            const res = await fetch(`${API_BASE}/ufdr/upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
            if (!res.ok) throw new Error(await res.text());
            const r = await res.json();
            status.className = 'status-msg success'; status.textContent = '✔ Upload successful';
            sum.innerHTML = `<div class="summary-grid">
              <div><b>${r.messages}</b><span>Messages</span></div><div><b>${r.calls}</b><span>Calls</span></div>
              <div><b>${r.contacts}</b><span>Contacts</span></div><div><b>${r.locations}</b><span>Locations</span></div>
              <div><b>${(r.sizeBytes / 1048576).toFixed(2)} MB</b><span>Size</span></div><div><b>${(r.durationMs / 1000).toFixed(2)}s</b><span>Duration</span></div></div>`;
        } catch (e) { status.className = 'status-msg error'; status.textContent = 'Error: ' + e.message; }
        btn.disabled = false;
    });
};

// ================= MESSAGES =================
function pageMessages(content) {
    content.innerHTML = `<div class="search-container"><h2>Message Analysis</h2>
      <div class="inline-search"><input id="msg-kw" type="text" placeholder="Keyword (e.g. Bitcoin, BTC, transfer)"><button class="btn-primary" id="msg-go">SEARCH</button></div>
      <table class="data-table"><thead><tr><th>Date &amp; Time</th><th>Sender</th><th>Receiver</th><th>Message</th></tr></thead><tbody id="msg-body"></tbody></table>
      <div class="pager" id="msg-pager"></div></div>`;
    let page = 1;
    if (window.__msgKw) { document.getElementById('msg-kw').value = window.__msgKw; window.__msgKw = ''; }
    const load = async () => {
        const body = document.getElementById('msg-body');
        try {
            const kw = document.getElementById('msg-kw').value.trim();
            const d = await api(`/messages?page=${page}&size=10&keyword=${encodeURIComponent(kw)}`);
            const hl = (t) => { const x = esc(t); return kw ? x.replace(new RegExp(esc(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`) : x; };
            body.innerHTML = d.items.map((m) => `<tr><td>${esc(fmtDate(m.timestamp))}</td><td>${esc(m.sender)}</td><td>${esc(m.receiver)}</td>
              <td>${hl(m.message)} ${m.deleted ? '<span class="del-flag">[DELETED]</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center">No messages found.</td></tr>';
            const from = d.total ? (d.page - 1) * d.size + 1 : 0, to = Math.min(d.total, d.page * d.size);
            let btns = `<span>Showing ${from} to ${to} of ${d.total} entries</span><span class="pg">`;
            btns += `<button ${page <= 1 ? 'disabled' : ''} data-p="${page - 1}">&lsaquo;</button>`;
            const lo = Math.max(1, page - 2), hi = Math.min(d.pages, lo + 4);
            for (let i = lo; i <= hi; i++) btns += `<button class="${i === page ? 'on' : ''}" data-p="${i}">${i}</button>`;
            btns += `<button ${page >= d.pages ? 'disabled' : ''} data-p="${page + 1}">&rsaquo;</button></span>`;
            const pg = document.getElementById('msg-pager'); pg.innerHTML = btns;
            pg.querySelectorAll('button[data-p]').forEach((b) => b.addEventListener('click', () => { page = +b.dataset.p; load(); }));
        } catch (e) { errBox(body, e); }
    };
    document.getElementById('msg-go').addEventListener('click', () => { page = 1; load(); });
    document.getElementById('msg-kw').addEventListener('keydown', (e) => { if (e.key === 'Enter') { page = 1; load(); } });
    load();
}

// ================= CALLS =================
async function pageCalls(content) {
    content.innerHTML = '<div class="search-container"><h2>Call Analysis</h2><div id="calls-body">Loading...</div></div>';
    const box = document.getElementById('calls-body');
    try {
        const d = await api('/calls/analysis'); const t = d.mostContacted;
        box.innerHTML = `<div class="call-grid">
          <div class="mini-card"><h4>Most Contacted Number</h4>${t ? `<div class="big">${esc(t.phone)}</div><div class="sub">${esc(t.name)}</div>
            <div class="two"><div><b>${t.calls}</b><span>Total Calls</span></div><div><b>${fmtDur(t.totalDuration)}</b><span>Total Duration</span></div></div>` : 'No data'}</div>
          <div class="mini-card"><h4>Call Statistics</h4>
            <div class="stat-line"><span>📤 Outgoing Calls</span><b>${d.outgoing}</b></div>
            <div class="stat-line"><span>📥 Incoming Calls</span><b>${d.incoming}</b></div>
            <div class="stat-line"><span>❌ Missed / 0-sec Calls</span><b>${d.missed}</b></div></div>
          <div class="mini-card"><h4>Foreign Numbers</h4>${d.foreign.map((f) => `<div class="stat-line"><span>🌐 ${esc(f.phone)}</span><b>${f.calls} Calls</b></div>`).join('') || 'None detected'}</div></div>
        <h3 style="margin-top:1.5rem">Recent Calls</h3>
        <table class="data-table"><thead><tr><th>Date &amp; Time</th><th>Caller</th><th>Receiver</th><th>Duration</th></tr></thead><tbody>
        ${d.recent.map((c) => `<tr><td>${esc(fmtDate(c.callTime))}</td><td>${esc(c.caller)}</td><td>${esc(c.receiver)}</td><td>${fmtDur(c.duration)} ${c.deleted ? '<span class="del-flag">[DELETED]</span>' : ''}</td></tr>`).join('')}</tbody></table>`;
    } catch (e) { errBox(box, e); }
}

// ================= CONTACTS =================
async function pageContacts(content) {
    content.innerHTML = `<div class="search-container"><h2>Contact Analysis</h2>
      <div class="inline-search"><input id="ct-q" type="text" placeholder="Filter by name or number"><label class="chk"><input type="checkbox" id="ct-foreign"> Foreign only</label></div>
      <table class="data-table"><thead><tr><th>Name</th><th>Phone Number</th><th>Calls</th><th>Messages</th><th>Last Contact</th></tr></thead><tbody id="ct-body"></tbody></table>
      <div class="pager"><span id="ct-count"></span><button class="btn-primary" id="ct-all" style="padding:.4rem 1rem">View All Contacts</button></div></div>`;
    const body = document.getElementById('ct-body');
    try {
        const all = await api('/contacts/analysis'); let showAll = false;
        const draw = () => {
            const q = document.getElementById('ct-q').value.toLowerCase(), f = document.getElementById('ct-foreign').checked;
            const rows = all.filter((c) => (!q || c.name.toLowerCase().includes(q) || c.phone.includes(q)) && (!f || c.foreign));
            const shown = showAll ? rows : rows.slice(0, 15);
            body.innerHTML = shown.map((c) => `<tr><td>${esc(c.name)} ${c.deleted ? '<span class="del-flag">[DELETED]</span>' : ''}</td><td>${esc(c.phone)}</td><td>${c.calls}</td><td>${c.messages}</td><td>${esc(c.lastContact ? new Date(c.lastContact).toLocaleDateString() : '-')}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center">No contacts.</td></tr>';
            document.getElementById('ct-count').textContent = `Showing ${shown.length} of ${rows.length} contacts`;
            document.getElementById('ct-all').classList.toggle('hidden', showAll || rows.length <= 15);
        };
        document.getElementById('ct-q').addEventListener('input', draw); document.getElementById('ct-foreign').addEventListener('change', draw);
        document.getElementById('ct-all').addEventListener('click', () => { showAll = true; draw(); }); draw();
    } catch (e) { errBox(body, e); }
}

// ================= DELETED (count tiles) =================
const _renderDeleted = renderDeleted, _initDeleted = initDeletedEvents;
renderDeleted = function () {
    return _renderDeleted().replace('<div id="deleted-alert-banner"', '<div class="tiles" id="del-tiles"></div><div id="deleted-alert-banner"');
};
initDeletedEvents = async function () {
    _initDeleted();
    try {
        const d = await api('/deleted'); const el = document.getElementById('del-tiles'); if (!el) return;
        el.innerHTML = `<div class="tile"><b>${d.contacts.length}</b><span>Deleted Contacts</span></div><div class="tile"><b>${d.calls.length}</b><span>Deleted Calls</span></div>
          <div class="tile"><b>${d.messages.length}</b><span>Deleted Messages</span></div><div class="tile"><b>${d.totalDeletedCount}</b><span>Total Deleted</span></div>`;
    } catch (_) { /* table shows the error */ }
};

// ================= SETTINGS =================
function pageSettings(content) {
    content.innerHTML = `<div class="search-container"><h2>Settings</h2>
      <div class="settings-grid">
        <div class="mini-card"><h4>Change Password</h4>
          <input type="password" id="st-cur" placeholder="Current password"><input type="password" id="st-new" placeholder="New password (min 6 chars)">
          <button class="btn-primary" id="st-pw">Update Password</button><div class="status-msg" id="st-pw-msg"></div></div>
        <div class="mini-card"><h4>Case Data</h4><p style="color:var(--text-secondary);margin-bottom:1rem">Remove all imported messages, calls, contacts and locations from this case.</p>
          <button class="btn-danger" id="st-clear">Clear All Case Data</button><div class="status-msg" id="st-clear-msg"></div></div></div></div>`;
    const say = (id, ok, t) => { const e = document.getElementById(id); e.className = 'status-msg ' + (ok ? 'success' : 'error'); e.textContent = t; };
    document.getElementById('st-pw').addEventListener('click', async () => {
        try { await api('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: document.getElementById('st-cur').value, newPassword: document.getElementById('st-new').value }) });
            say('st-pw-msg', true, 'Password updated.'); } catch (e) { say('st-pw-msg', false, e.message); }
    });
    document.getElementById('st-clear').addEventListener('click', async () => {
        if (!confirm('Delete ALL case data? This cannot be undone.')) return;
        try { await api('/data', { method: 'DELETE' }); say('st-clear-msg', true, 'All case data cleared.'); } catch (e) { say('st-clear-msg', false, e.message); }
    });
}


// ================= CASE BADGE =================
async function refreshCaseBadge() {
    const b = document.getElementById('case-badge'); if (!b) return;
    try { const d = await api('/dashboard/stats'); b.textContent = d.case ? `📁 ${d.case.caseNumber} · ${d.case.name}` : '📁 No case'; } catch (_) { /* ignore */ }
}
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('case-badge')?.addEventListener('click', () => goTo('cases'));
    if (localStorage.getItem('token')) refreshCaseBadge();
});

// ================= PAST CASES =================
async function pageCases(content) {
    content.innerHTML = `<div class="search-container"><div class="head-row"><h2>Cases</h2><button class="btn-primary" id="case-new-btn">＋ New Case</button></div>
      <div class="mini-card hidden" id="case-new-form"><h4>Start a new case</h4>
        <input type="text" id="nc-name" placeholder="Case name (e.g. Harbour Fraud Investigation)"><input type="text" id="nc-notes" placeholder="Notes (optional)">
        <button class="btn-primary" id="nc-create">Create &amp; open</button> <span class="status-msg" id="nc-msg"></span></div>
      <div class="mini-card lookup"><h4>🔎 Check past cases</h4>
        <p class="hint">Has this phone number, name, email or wallet appeared in an earlier case?</p>
        <div class="inline-search"><input type="text" id="lk-q" placeholder="e.g. +44 555-0102, john, 1A1zP1eP5QGefi2..."><button class="btn-primary" id="lk-go">Check all cases</button></div>
        <div id="lk-out"></div></div>
      <div class="inline-search" style="margin-top:1.4rem"><input type="text" id="cs-q" placeholder="Filter cases by name, number or notes">
        <select id="cs-status"><option value="all">All cases</option><option value="open">Open</option><option value="closed">Closed</option></select></div>
      <div id="cases-grid" class="cases-grid">Loading...</div></div>`;
    const grid = document.getElementById('cases-grid');
    const load = async () => {
        try {
            const q = encodeURIComponent(document.getElementById('cs-q').value), st = document.getElementById('cs-status').value;
            const list = await api(`/cases?q=${q}&status=${st}`);
            grid.innerHTML = list.map((c) => `<div class="case-card ${c.active ? 'is-active' : ''}">
              <div class="case-top"><span class="case-no">${esc(c.caseNumber)}</span>
                <span class="pill ${c.status}">${c.status === 'closed' ? 'Closed' : 'Open'}</span>${c.active ? '<span class="pill active">ACTIVE</span>' : ''}</div>
              <h3>${esc(c.name)}</h3><div class="meta">Created ${esc(new Date(c.createdAt).toLocaleDateString())} · ${esc(c.investigator)}</div>
              <div class="case-counts"><div><b>${c.counts.messages}</b><span>Messages</span></div><div><b>${c.counts.calls}</b><span>Calls</span></div>
                <div><b>${c.counts.contacts}</b><span>Contacts</span></div><div><b>${c.counts.foreign}</b><span>Foreign</span></div><div><b>${c.counts.deleted}</b><span>Deleted</span></div></div>
              ${c.notes ? `<p class="case-notes">${esc(c.notes)}</p>` : ''}
              <div class="case-actions">${c.active ? '<button class="btn-primary" data-act="view" data-id="' + c.id + '">Go to dashboard</button>' : '<button class="btn-primary" data-act="open" data-id="' + c.id + '">Open case</button>'}
                <button class="btn-ghost" data-act="toggle" data-id="${c.id}" data-st="${c.status}">${c.status === 'closed' ? 'Reopen' : 'Close case'}</button>
                <button class="btn-danger" data-act="del" data-id="${c.id}" data-name="${esc(c.name)}">Delete</button></div></div>`).join('') || '<p style="color:var(--text-secondary)">No cases match.</p>';
        } catch (e) { errBox(grid, e); }
    };
    grid.addEventListener('click', async (ev) => {
        const b = ev.target.closest('button[data-act]'); if (!b) return; const id = b.dataset.id;
        try {
            if (b.dataset.act === 'view') return goTo('dashboard');
            if (b.dataset.act === 'open') { await api(`/cases/${id}/activate`, { method: 'POST' }); await refreshCaseBadge(); return goTo('dashboard'); }
            if (b.dataset.act === 'toggle') await api(`/cases/${id}`, { method: 'PUT', body: JSON.stringify({ status: b.dataset.st === 'closed' ? 'open' : 'closed' }) });
            if (b.dataset.act === 'del') { if (!confirm(`Delete case "${b.dataset.name}" and ALL its evidence? This cannot be undone.`)) return; await api(`/cases/${id}`, { method: 'DELETE' }); await refreshCaseBadge(); }
            load();
        } catch (e) { alert(e.message); }
    });
    document.getElementById('cs-q').addEventListener('input', load); document.getElementById('cs-status').addEventListener('change', load);
    document.getElementById('case-new-btn').addEventListener('click', () => document.getElementById('case-new-form').classList.toggle('hidden'));
    document.getElementById('nc-create').addEventListener('click', async () => {
        const msg = document.getElementById('nc-msg');
        try { await api('/cases', { method: 'POST', body: JSON.stringify({ name: document.getElementById('nc-name').value, notes: document.getElementById('nc-notes').value }) });
            await refreshCaseBadge(); goTo('upload'); } catch (e) { msg.className = 'status-msg error'; msg.textContent = e.message; }
    });
    const check = async () => {
        const out = document.getElementById('lk-out'), q = document.getElementById('lk-q').value.trim(); out.innerHTML = 'Checking...';
        try {
            const r = await api(`/cases/lookup?q=${encodeURIComponent(q)}`);
            if (!r.matches.length) { out.innerHTML = `<p class="ok-line">✔ "${esc(q)}" was not found in any case.</p>`; return; }
            out.innerHTML = `<p class="warn-line">⚠ "${esc(q)}" appears in ${r.matches.length} case${r.matches.length > 1 ? 's' : ''}:</p>` + r.matches.map((m) => `<div class="lk-case">
              <div class="case-top"><span class="case-no">${esc(m.case.caseNumber)}</span><b>${esc(m.case.name)}</b><span class="pill ${m.case.status}">${m.case.status === 'closed' ? 'Closed' : 'Open'}</span>${m.case.active ? '<span class="pill active">ACTIVE</span>' : ''}
                ${m.case.active ? '' : `<button class="btn-ghost" data-open="${m.case.id}">Open case</button>`}</div>
              <div class="chips"><span>${m.totals.contacts} contacts</span><span>${m.totals.messages} messages</span><span>${m.totals.calls} calls</span></div>
              ${m.contacts.map((c) => `<div class="lk-row">👤 ${esc(c.name)} · ${esc(c.phone)}</div>`).join('')}
              ${m.messages.map((x) => `<div class="lk-row">💬 ${esc(x.sender)} → ${esc(x.receiver)}: ${esc(x.message)}</div>`).join('')}
              ${m.calls.map((x) => `<div class="lk-row">📞 ${esc(x.caller)} → ${esc(x.receiver)} (${fmtDur(x.duration)})</div>`).join('')}</div>`).join('');
            out.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', async () => { await api(`/cases/${b.dataset.open}/activate`, { method: 'POST' }); await refreshCaseBadge(); goTo('dashboard'); }));
        } catch (e) { out.innerHTML = `<p class="warn-line">${esc(e.message)}</p>`; }
    };
    document.getElementById('lk-go').addEventListener('click', check);
    if (window.__lkPrefill) { document.getElementById('lk-q').value = window.__lkPrefill; window.__lkPrefill = ''; check(); }
    document.getElementById('lk-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
    load();
}

// ================= SIMPLE RELATIONSHIP GRAPH =================
renderGraph = function () {
    return `<div class="graph-container"><h2>Who did the device owner talk to most?</h2>
      <p class="hint" id="graph-summary">Loading...</p>
      <div class="inline-search"><label class="chk">Show top
        <select id="g-limit"><option>5</option><option selected>10</option><option>15</option><option>25</option></select> contacts</label>
        <label class="chk"><input type="checkbox" id="g-foreign"> Foreign numbers only</label></div>
      <div class="graph-legend"><span class="legend-item"><span class="dot" style="background:#00d2ff"></span> Device owner</span>
        <span class="legend-item"><span class="dot" style="background:#3b82f6"></span> Local contact</span>
        <span class="legend-item"><span class="dot" style="background:#ff9100"></span> Foreign contact</span>
        <span class="legend-item">Bigger circle &amp; thicker line = more communication</span></div>
      <div class="graph-layout"><div id="cy" class="cy-box"></div>
        <div class="graph-side" id="graph-side"><h4>Click a circle</h4><p class="hint">to see details about that contact.</p></div></div></div>`;
};
initGraph = async function () {
    const box = document.getElementById('cy');
    const draw = async () => {
        try {
            const limit = document.getElementById('g-limit').value, fo = document.getElementById('g-foreign').checked;
            const els = await api(`/graph?limit=${limit}&foreignOnly=${fo}`);
            const c = els[0].data;
            document.getElementById('graph-summary').textContent = c.shown ? `Showing the ${c.shown} most-contacted ${fo ? 'foreign ' : ''}people (out of ${c.totalContacts} with any messages or calls).` : 'No communication data in this case yet.';
            const n = els.filter((e) => e.data.rank).length, R = 190, maxW = Math.max(1, ...els.filter((e) => e.data.rank).map((e) => e.data.weight));
            const nodes = els.map((e) => {
                if (e.data.rank) { const a = (2 * Math.PI * (e.data.rank - 1)) / n - Math.PI / 2; return { ...e, position: { x: Math.cos(a) * R * 1.5, y: Math.sin(a) * R } }; }
                return e.data.center ? { ...e, position: { x: 0, y: 0 } } : e;
            });
            window.__cy = cytoscape({ container: box, elements: nodes, layout: { name: 'preset', padding: 40 }, userZoomingEnabled: true, minZoom: .5, maxZoom: 2.5,
                style: [
                    { selector: 'node', style: { label: 'data(label)', color: '#e2e8f0', 'font-size': 12, 'text-valign': 'bottom', 'text-margin-y': 6, 'text-wrap': 'wrap', 'text-max-width': 110,
                        'background-color': '#3b82f6', width: (n) => 28 + 30 * (n.data('weight') || 0) / maxW, height: (n) => 28 + 30 * (n.data('weight') || 0) / maxW, 'border-width': 2, 'border-color': '#0b111c' } },
                    { selector: 'node[?foreign]', style: { 'background-color': '#ff9100' } },
                    { selector: 'node[?center]', style: { 'background-color': '#00d2ff', width: 100, height: 100, 'font-weight': 'bold', 'font-size': 12, 'text-wrap': 'wrap', 'text-max-width': 80, 'text-valign': 'center', 'text-margin-y': 0, color: '#04101c' } },
                    { selector: 'edge', style: { width: (e) => 1.5 + 7 * (e.data('weight') || 0) / maxW, 'line-color': '#334155', 'curve-style': 'straight', label: 'data(label)', 'font-size': 10, color: '#94a3b8',
                        'text-background-color': '#0c1219', 'text-background-opacity': 1, 'text-background-padding': 2, 'text-rotation': 'autorotate' } },
                    { selector: 'node:selected', style: { 'border-color': '#fff', 'border-width': 4 } },
                    { selector: '.dim', style: { opacity: .18 } },
                ] });
            const cy = window.__cy;
            cy.on('tap', 'node', (ev) => {
                const d = ev.target.data(); cy.elements().addClass('dim'); ev.target.removeClass('dim'); ev.target.connectedEdges().removeClass('dim'); cy.getElementById('suspect').removeClass('dim');
                const side = document.getElementById('graph-side');
                if (d.center) { side.innerHTML = '<h4>Device owner</h4><p class="hint">The phone this report was extracted from.</p>'; return; }
                side.innerHTML = `<h4>#${d.rank} ${esc(d.name)}</h4><div class="stat-line"><span>Phone</span><b>${esc(d.phone)}</b></div>
                  <div class="stat-line"><span>Messages</span><b>${d.msgs}</b></div><div class="stat-line"><span>Calls</span><b>${d.calls}</b></div>
                  <div class="stat-line"><span>Last contact</span><b>${esc(d.last ? new Date(d.last).toLocaleDateString() : '-')}</b></div>
                  <div class="stat-line"><span>Type</span><b>${d.foreign ? '🌐 Foreign' : 'Local'}</b></div>${d.deleted ? '<p class="warn-line">⚠ Contact was deleted</p>' : ''}
                  <button class="btn-primary" id="g-msgs" style="margin-top:.8rem;width:100%">View messages</button>
                  <button class="btn-ghost" id="g-past" style="margin-top:.5rem;width:100%">Check past cases</button>`;
                document.getElementById('g-msgs').onclick = () => { window.__msgKw = d.phone; goTo('messages'); };
                document.getElementById('g-past').onclick = () => { window.__lkPrefill = d.phone; goTo('cases'); };
            });
            cy.on('tap', (ev) => { if (ev.target === cy) { cy.elements().removeClass('dim'); document.getElementById('graph-side').innerHTML = '<h4>Click a circle</h4><p class="hint">to see details about that contact.</p>'; } });
        } catch (e) { errBox(box, e); }
    };
    document.getElementById('g-limit').addEventListener('change', draw); document.getElementById('g-foreign').addEventListener('change', draw);
    draw();
};
