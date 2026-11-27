// App configurations and state
const API_BASE = window.location.protocol === 'file:' ? 'http://localhost:8080/api' : '/api';
let token = localStorage.getItem('token');

document.addEventListener('DOMContentLoaded', () => {
    if (typeof Chart === 'undefined') console.warn('Chart.js CDN failed to load (offline?)');
    if (token) {
        initApp();
    } else {
        showLogin();
    }
});

function getHeaders() {
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
    };
}

function initApp() {
    setupNavigation();
    loadDashboard();
}

function showLogin() {
    document.getElementById('login-overlay').classList.remove('hidden');
}

function setupNavigation() {
    const navLinks = document.querySelectorAll('.nav-links li');
    navLinks.forEach(link => {
        link.addEventListener('click', () => {
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            const page = link.getAttribute('data-page');
            loadPage(page);
        });
    });
}

function loadPage(page) {
    const content = document.getElementById('page-content');
    
    switch(page) {
        case 'dashboard':
            loadDashboard();
            break;
        case 'upload':
            content.innerHTML = renderUpload();
            initUploadEvents();
            break;
        case 'search':
            content.innerHTML = renderSearch();
            initSearchEvents();
            break;
        case 'ai-assistant':
            content.innerHTML = renderAiAssistant();
            initAiEvents();
            break;
        case 'graph':
            content.innerHTML = renderGraph();
            initGraph();
            break;
        case 'timeline':
            content.innerHTML = renderTimeline();
            initTimeline();
            break;
        case 'deleted':
            content.innerHTML = renderDeleted();
            initDeletedEvents();
            break;
        case 'reports':
            content.innerHTML = renderReports();
            initReportEvents();
            break;
    }
}

// ==========================================
// 1. DASHBOARD MODULE
// ==========================================
async function loadDashboard() {
    const content = document.getElementById('page-content');
    content.innerHTML = `
        <div id="dashboard-view" class="view">
            <div class="stats-grid">
                <div class="stat-card">
                    <h3>Total Messages</h3>
                    <p class="stat-value" id="total-messages">Loading...</p>
                </div>
                <div class="stat-card">
                    <h3>Total Calls</h3>
                    <p class="stat-value" id="total-calls">Loading...</p>
                </div>
                <div class="stat-card">
                    <h3>Total Contacts</h3>
                    <p class="stat-value" id="total-contacts">Loading...</p>
                </div>
                <div class="stat-card alert">
                    <h3>Suspicious Keywords</h3>
                    <p class="stat-value" id="suspicious-keywords">Loading...</p>
                </div>
            </div>
            
            <div class="dashboard-charts">
                <div class="chart-container">
                    <h3>Activity Overview</h3>
                    <canvas id="activityChart" style="max-height: 300px;"></canvas>
                </div>
                <div class="list-container">
                    <h3>Recent Activities</h3>
                    <ul id="recent-activities-list" class="activity-list">
                        <li>Loading activities...</li>
                    </ul>
                </div>
            </div>
        </div>
    `;

    try {
        const res = await fetch(`${API_BASE}/dashboard/stats`, { headers: getHeaders() });
        if (res.status === 401 || res.status === 403) throw new Error('Unauthorized');
        if (!res.ok) throw new Error('Server error ' + res.status);
        const data = await res.json();

        document.getElementById('total-messages').textContent = data.totalMessages;
        document.getElementById('total-calls').textContent = data.totalCalls;
        document.getElementById('total-contacts').textContent = data.totalContacts;
        document.getElementById('suspicious-keywords').textContent = data.suspiciousKeywords;

        // Populate recent activity list
        const list = document.getElementById('recent-activities-list');
        list.innerHTML = '';
        if (data.recentActivities && data.recentActivities.length > 0) {
            data.recentActivities.forEach(act => {
                const date = new Date(act.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const li = document.createElement('li');
                li.innerHTML = `<span class="time">${date}</span> ${act.description}`;
                list.appendChild(li);
            });
        } else {
            list.innerHTML = '<li>No recent activity found.</li>';
        }

        initDashboardCharts();
    } catch (err) {
        console.error(err);
        if (err.message === 'Unauthorized') {
            localStorage.removeItem('token');
            token = null;
            showLogin();
        } else {
            content.innerHTML = '<div class="view"><h2>Cannot reach the UFDR backend</h2><p style="color:#f87171">' +
                (err.message || err) + '</p><p>Make sure the server is running (npm start), then open ' +
                '<b>http://localhost:8080</b> and reload.</p></div>';
        }
    }
}

function initDashboardCharts() {
    const ctx = document.getElementById('activityChart').getContext('2d');
    new Chart(ctx, {
        type: 'line',
        data: {
            labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
            datasets: [{
                label: 'Communications Trend',
                data: [65, 59, 80, 81, 56, 55, 40],
                borderColor: '#00d2ff',
                backgroundColor: 'rgba(0, 210, 255, 0.1)',
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { labels: { color: '#94a3b8' } }
            },
            scales: {
                y: { grid: { color: '#2d3748' }, ticks: { color: '#94a3b8' } },
                x: { grid: { color: '#2d3748' }, ticks: { color: '#94a3b8' } }
            }
        }
    });
}

// ==========================================
// 2. FILE UPLOAD MODULE
// ==========================================
function renderUpload() {
    return `
        <div class="upload-container">
            <h2>UFDR Report File Upload</h2>
            <p style="color: var(--text-secondary); margin-bottom: 1.5rem;">
                Supported formats: UFDR XML and custom JSON dumps. Extraction parser will run automatically.
            </p>
            <div class="drop-zone" id="drop-zone">
                <p>Drag & Drop UFDR file here or click to upload</p>
                <input type="file" id="file-input" hidden accept=".json,.xml">
            </div>
            <div id="upload-status" class="status-msg"></div>
        </div>
    `;
}

function initUploadEvents() {
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const status = document.getElementById('upload-status');

    dropZone.addEventListener('click', () => fileInput.click());
    
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length) {
            handleFileUpload(e.dataTransfer.files[0]);
        }
    });

    fileInput.addEventListener('change', () => {
        if (fileInput.files.length) {
            handleFileUpload(fileInput.files[0]);
        }
    });

    async function handleFileUpload(file) {
        status.textContent = 'Processing file...';
        status.className = 'status-msg info';

        const formData = new FormData();
        formData.append('file', file);

        try {
            const res = await fetch(`${API_BASE}/ufdr/upload`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });

            if (res.ok) {
                status.textContent = 'UFDR file successfully processed and saved to database.';
                status.className = 'status-msg success';
            } else {
                const text = await res.text();
                status.textContent = `Error: ${text}`;
                status.className = 'status-msg error';
            }
        } catch (err) {
            status.textContent = `Network Error: ${err.message}`;
            status.className = 'status-msg error';
        }
    }
}

// ==========================================
// 3. SEARCH MODULE
// ==========================================
function renderSearch() {
    return `
        <div class="search-container">
            <h2>Evidence Search Console</h2>
            <div class="search-filters">
                <input type="text" id="search-keyword" placeholder="Keyword (e.g. BTC, meet, transfer)">
                <input type="text" id="search-phone" placeholder="Phone Number">
                <input type="text" id="search-contact" placeholder="Contact Name">
                <div class="date-range">
                    <input type="datetime-local" id="search-start">
                    <input type="datetime-local" id="search-end">
                </div>
                <div class="checkbox-filters">
                    <label><input type="checkbox" id="search-foreign"> Foreign Numbers Only</label>
                    <label><input type="checkbox" id="search-deleted"> Deleted Records Only</label>
                </div>
                <button id="execute-search-btn" class="btn-primary">Search Database</button>
            </div>
            
            <div class="results-layout">
                <div class="main-table-container">
                    <h3>Search Results</h3>
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Type</th>
                                <th>Sender/Source</th>
                                <th>Details/Content</th>
                                <th>Timestamp</th>
                            </tr>
                        </thead>
                        <tbody id="search-results">
                            <tr><td colspan="4" style="text-align: center;">Execute a query to search database.</td></tr>
                        </tbody>
                    </table>
                </div>
                
                <div class="entity-panel" id="entity-extraction-panel">
                    <h3>Extracted Entities</h3>
                    <div class="entity-list" id="extracted-entity-list">
                        <!-- Entities -->
                        <span class="no-data">No entities extracted yet.</span>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function initSearchEvents() {
    document.getElementById('execute-search-btn').addEventListener('click', executeSearch);
}

async function executeSearch() {
    const keyword = document.getElementById('search-keyword').value;
    const phone = document.getElementById('search-phone').value;
    const contact = document.getElementById('search-contact').value;
    const start = document.getElementById('search-start').value;
    const end = document.getElementById('search-end').value;
    const foreign = document.getElementById('search-foreign').checked;
    const deleted = document.getElementById('search-deleted').checked;

    let url = `${API_BASE}/search?foreignOnly=${foreign}&deletedOnly=${deleted}`;
    if (keyword) url += `&keyword=${encodeURIComponent(keyword)}`;
    if (phone) url += `&phone=${encodeURIComponent(phone)}`;
    if (contact) url += `&contactName=${encodeURIComponent(contact)}`;
    if (start) url += `&startDate=${encodeURIComponent(start)}`;
    if (end) url += `&endDate=${encodeURIComponent(end)}`;

    const tbody = document.getElementById('search-results');
    tbody.innerHTML = '<tr><td colspan="4" style="text-align: center;">Searching database...</td></tr>';

    try {
        const res = await fetch(url, { headers: getHeaders() });
        const data = await res.json();

        tbody.innerHTML = '';
        let totalRecords = 0;

        // Render Contacts
        data.contacts.forEach(c => {
            totalRecords++;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><span class="badge contact">Contact</span></td>
                <td>${c.name}</td>
                <td>Phone: ${c.phone} ${c.deleted ? '<span class="del-flag">[DELETED]</span>' : ''}</td>
                <td>-</td>
            `;
            tbody.appendChild(tr);
        });

        // Render Messages
        data.messages.forEach(m => {
            totalRecords++;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><span class="badge msg">Message</span></td>
                <td>From: ${m.sender} <br> To: ${m.receiver}</td>
                <td>${m.message} ${m.deleted ? '<span class="del-flag">[DELETED]</span>' : ''}</td>
                <td>${new Date(m.timestamp).toLocaleString()}</td>
            `;
            tbody.appendChild(tr);
        });

        // Render Calls
        data.calls.forEach(c => {
            totalRecords++;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><span class="badge call">Call</span></td>
                <td>From: ${c.caller} <br> To: ${c.receiver}</td>
                <td>Duration: ${c.duration}s ${c.deleted ? '<span class="del-flag">[DELETED]</span>' : ''}</td>
                <td>${new Date(c.callTime).toLocaleString()}</td>
            `;
            tbody.appendChild(tr);
        });

        if (totalRecords === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align: center;">No matching forensic evidence found.</td></tr>';
        }

        // Trigger entity display based on found messages
        extractEntitiesFromResults(data.messages);

    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--error-red);">Error: ${err.message}</td></tr>`;
    }
}

function extractEntitiesFromResults(messages) {
    const list = document.getElementById('extracted-entity-list');
    list.innerHTML = '';

    // Extracted entities set to keep track of unique values
    const entities = new Map();

    const PHONE_PATTERN = /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
    const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6}/g;
    const BTC_PATTERN = /\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b|\bbc1[ac-hj-np-z02-9]{11,71}\b/g;

    messages.forEach(msg => {
        let text = msg.message;
        
        let match;
        while ((match = PHONE_PATTERN.exec(text)) !== null) entities.set(match[0], 'Phone Number');
        while ((match = EMAIL_PATTERN.exec(text)) !== null) entities.set(match[0], 'Email');
        while ((match = BTC_PATTERN.exec(text)) !== null) entities.set(match[0], 'Crypto Wallet');
    });

    if (entities.size > 0) {
        entities.forEach((type, val) => {
            const item = document.createElement('div');
            item.className = 'entity-item';
            item.innerHTML = `<span class="entity-type">${type}</span><span class="entity-val">${val}</span>`;
            list.appendChild(item);
        });
    } else {
        list.innerHTML = '<span class="no-data">No entities detected in search result.</span>';
    }
}

// ==========================================
// 4. AI INVESTIGATION ASSISTANT
// ==========================================
function renderAiAssistant() {
    return `
        <div class="ai-container">
            <h2>AI Forensic Investigation Assistant</h2>
            <p style="color: var(--text-secondary); margin-bottom: 1rem;">
                Inquire using Natural Language. Type queries like: "Show chats discussing cryptocurrency" or "Who communicated most with the suspect?".
            </p>
            <div class="chat-window" id="chat-window">
                <div class="message ai">Secure AI connection initialized. Awaiting investigation query...</div>
            </div>
            <div class="chat-input-area">
                <input type="text" id="ai-query" placeholder="Enter investigation question...">
                <button id="send-query-btn">Analyze</button>
            </div>
        </div>
    `;
}

function initAiEvents() {
    document.getElementById('send-query-btn').addEventListener('click', sendAiQuery);
    document.getElementById('ai-query').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendAiQuery();
    });
}

async function sendAiQuery() {
    const input = document.getElementById('ai-query');
    const query = input.value.trim();
    if (!query) return;

    const chatWindow = document.getElementById('chat-window');
    
    // User Message
    const userMsg = document.createElement('div');
    userMsg.className = 'message user';
    userMsg.textContent = query;
    chatWindow.appendChild(userMsg);
    input.value = '';
    chatWindow.scrollTop = chatWindow.scrollHeight;

    // Loading AI
    const aiMsg = document.createElement('div');
    aiMsg.className = 'message ai typing';
    aiMsg.textContent = 'Analyzing database records...';
    chatWindow.appendChild(aiMsg);
    chatWindow.scrollTop = chatWindow.scrollHeight;

    try {
        const res = await fetch(`${API_BASE}/ai/query`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ query })
        });
        const data = await res.json();

        aiMsg.classList.remove('typing');
        aiMsg.innerHTML = `<p>${data.summary}</p>`;

        // If data lists are returned, show them structured
        if (data.type === 'crypto' && data.data) {
            let table = '<table class="chat-data-table"><tr><th>Sender</th><th>Msg</th></tr>';
            data.data.forEach(m => {
                table += `<tr><td>${m.sender}</td><td>${m.message}</td></tr>`;
            });
            table += '</table>';
            aiMsg.innerHTML += table;
        } else if (data.type === 'foreign' && data.data) {
            let table = '<table class="chat-data-table"><tr><th>Name</th><th>Phone</th></tr>';
            data.data.forEach(c => {
                table += `<tr><td>${c.name}</td><td>${c.phone}</td></tr>`;
            });
            table += '</table>';
            aiMsg.innerHTML += table;
        } else if (data.type === 'deleted') {
            let info = `<p>Deleted Messages: ${data.messages ? data.messages.length : 0}</p>`;
            info += `<p>Deleted Calls: ${data.calls ? data.calls.length : 0}</p>`;
            aiMsg.innerHTML += info;
        }

    } catch (err) {
        aiMsg.classList.remove('typing');
        aiMsg.textContent = `Error in AI Service: ${err.message}`;
    }
    chatWindow.scrollTop = chatWindow.scrollHeight;
}

// ==========================================
// 5. RELATIONSHIP GRAPH MODULE
// ==========================================
function renderGraph() {
    return `
        <div class="graph-container">
            <h2>Communications & Identity Graph</h2>
            <div class="graph-legend">
                <span class="legend-item"><span class="node-color suspect"></span> Suspect / Device Owner</span>
                <span class="legend-item"><span class="node-color contact"></span> Extracted Contacts</span>
            </div>
            <div id="cy" style="width: 100%; height: 500px; background: #0c1219; border: 1px solid var(--border-color); border-radius: 8px;"></div>
        </div>
    `;
}

async function initGraph() {
    try {
        const res = await fetch(`${API_BASE}/graph`, { headers: getHeaders() });
        const elements = await res.json();

        const cy = cytoscape({
            container: document.getElementById('cy'),
            elements: elements,
            style: [
                {
                    selector: 'node',
                    style: {
                        'background-color': '#2d3748',
                        'label': 'data(label)',
                        'color': '#ffffff',
                        'text-valign': 'center',
                        'text-halign': 'center',
                        'width': '60px',
                        'height': '60px',
                        'font-size': '10px',
                        'text-wrap': 'wrap',
                        'text-max-width': '50px'
                    }
                },
                {
                    selector: 'node[id = "suspect"]',
                    style: {
                        'background-color': '#00d2ff',
                        'width': '80px',
                        'height': '80px',
                        'font-size': '12px',
                        'font-weight': 'bold',
                        'border-width': 2,
                        'border-color': '#ffffff'
                    }
                },
                {
                    selector: 'edge',
                    style: {
                        'width': 2,
                        'line-color': '#4a5568',
                        'target-arrow-color': '#4a5568',
                        'target-arrow-shape': 'triangle',
                        'curve-style': 'bezier',
                        'label': 'data(label)',
                        'color': '#cbd5e0',
                        'font-size': '8px'
                    }
                }
            ],
            layout: {
                name: 'cose',
                fit: true,
                padding: 30
            }
        });
    } catch (err) {
        console.error("Failed to load cytoscape graph", err);
    }
}

// ==========================================
// 6. TIMELINE MODULE
// ==========================================
function renderTimeline() {
    return `
        <div class="timeline-container">
            <h2>Forensic Investigation Timeline</h2>
            <div class="search-filters">
                <input type="datetime-local" id="timeline-start">
                <input type="datetime-local" id="timeline-end">
                <button id="filter-timeline-btn" class="btn-primary">Filter Timeline</button>
            </div>
            <div class="timeline-wrapper" id="timeline-wrapper">
                <p style="text-align: center;">Loading timeline events...</p>
            </div>
        </div>
    `;
}

function initTimeline() {
    loadTimelineEvents();
    document.getElementById('filter-timeline-btn').addEventListener('click', loadTimelineEvents);
}

async function loadTimelineEvents() {
    const start = document.getElementById('timeline-start').value;
    const end = document.getElementById('timeline-end').value;

    let url = `${API_BASE}/timeline`;
    if (start || end) {
        url += `?`;
        if (start) url += `startDate=${encodeURIComponent(start)}&`;
        if (end) url += `endDate=${encodeURIComponent(end)}`;
    }

    const wrapper = document.getElementById('timeline-wrapper');
    wrapper.innerHTML = '<p style="text-align: center;">Generating chronological log...</p>';

    try {
        const res = await fetch(url, { headers: getHeaders() });
        const events = await res.json();

        wrapper.innerHTML = '';
        if (events.length === 0) {
            wrapper.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">No timeline events recorded.</p>';
            return;
        }

        events.forEach(e => {
            const time = new Date(e.timestamp).toLocaleString();
            const div = document.createElement('div');
            div.className = `timeline-event ${e.type.toLowerCase()}`;
            div.innerHTML = `
                <div class="event-marker"></div>
                <div class="event-content">
                    <span class="event-time">${time}</span>
                    <h4>${e.title}</h4>
                    <p>${e.details}</p>
                </div>
            `;
            wrapper.appendChild(div);
        });
    } catch (err) {
        wrapper.innerHTML = `<p style="text-align: center; color: var(--error-red);">Error loading timeline: ${err.message}</p>`;
    }
}

// ==========================================
// 7. DELETED EVIDENCE MODULE
// ==========================================
function renderDeleted() {
    return `
        <div class="deleted-container">
            <h2>Deleted Evidence Repository</h2>
            
            <div id="deleted-alert-banner" class="alert-banner hidden">
                <strong>🚨 WARNING:</strong> <span id="deleted-alert-text">Suspicious Deletion Pattern Detected. High probability of anti-forensic activity.</span>
            </div>

            <div class="tabs-container">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Original ID</th>
                            <th>Type</th>
                            <th>Detail / Contents</th>
                        </tr>
                    </thead>
                    <tbody id="deleted-evidence-tbody">
                        <tr><td colspan="3" style="text-align: center;">Scanning memory blocks...</td></tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

async function initDeletedEvents() {
    const tbody = document.getElementById('deleted-evidence-tbody');
    const alertBanner = document.getElementById('deleted-alert-banner');
    
    try {
        const res = await fetch(`${API_BASE}/deleted`, { headers: getHeaders() });
        const data = await res.json();

        tbody.innerHTML = '';
        
        if (data.suspiciousDeletionDetected) {
            alertBanner.classList.remove('hidden');
        } else {
            alertBanner.classList.add('hidden');
        }

        let total = 0;

        data.contacts.forEach(c => {
            total++;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>#${c.id}</td>
                <td><span class="badge contact alert">Deleted Contact</span></td>
                <td>${c.name} (${c.phone})</td>
            `;
            tbody.appendChild(tr);
        });

        data.messages.forEach(m => {
            total++;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>#${m.id}</td>
                <td><span class="badge msg alert">Deleted Message</span></td>
                <td>From: ${m.sender} | Msg: ${m.message}</td>
            `;
            tbody.appendChild(tr);
        });

        data.calls.forEach(c => {
            total++;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>#${c.id}</td>
                <td><span class="badge call alert">Deleted Call</span></td>
                <td>From: ${c.caller} | Duration: ${c.duration}s</td>
            `;
            tbody.appendChild(tr);
        });

        if (total === 0) {
            tbody.innerHTML = '<tr><td colspan="3" style="text-align: center;">No deleted records extracted.</td></tr>';
        }
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--error-red);">Error scanning memory: ${err.message}</td></tr>`;
    }
}

// ==========================================
// 8. REPORT GENERATION MODULE
// ==========================================
function renderReports() {
    return `
        <div class="report-container">
            <h2>Forensic Investigation Summary Report</h2>
            <div class="report-form">
                <button id="generate-pdf-btn" class="btn-primary">Generate & Download PDF Report</button>
            </div>
            <div class="report-preview" id="report-preview-pane">
                <p style="text-align: center; color: var(--text-secondary);">Click generate to preview findings outline.</p>
            </div>
        </div>
    `;
}

function initReportEvents() {
    document.getElementById('generate-pdf-btn').addEventListener('click', generatePdfReport);
}

async function generatePdfReport() {
    const preview = document.getElementById('report-preview-pane');
    preview.innerHTML = '<p style="text-align: center;">Fetching latest case data...</p>';

    try {
        const res = await fetch(`${API_BASE}/reports/summary`, { headers: getHeaders() });
        const summary = await res.json();

        preview.innerHTML = `
            <div class="pdf-preview-box" id="pdf-content">
                <h2>DIGITAL FORENSICS CASE REPORT</h2>
                <hr>
                <p><strong>Case Number:</strong> ${summary.caseNumber}</p>
                <p><strong>Analyst Name:</strong> ${summary.analyst}</p>
                <p><strong>Extraction Date:</strong> ${summary.extractionDate}</p>
                <p><strong>Source Platform:</strong> ${summary.sourceDevice}</p>
                
                <h3>KEY FINDINGS</h3>
                <ul>
                    ${summary.keyFindings.map(f => `<li>${f}</li>`).join('')}
                </ul>

                <h3>COMMUNICATION SUMMARY</h3>
                <p><strong>Most Contacted Entity:</strong> ${summary.mostContactedPerson}</p>
                <p><strong>International Contacts Detected:</strong> ${summary.foreignContactsCount}</p>
                <p><strong>Crypto-related Discussions Found:</strong> ${summary.cryptoMessagesCount}</p>

                <h3>CRITICAL MESSAGES</h3>
                <table class="data-table">
                    <thead>
                        <tr><th>Sender</th><th>Message</th></tr>
                    </thead>
                    <tbody>
                        ${summary.cryptoMessages.map(m => `<tr><td>${m.sender}</td><td>${m.message}</td></tr>`).join('')}
                    </tbody>
                </table>
            </div>
        `;

        // PDF Generation using jsPDF
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        doc.setFont("Helvetica");
        doc.setFontSize(22);
        doc.text("DIGITAL FORENSICS CASE REPORT", 20, 20);
        doc.setFontSize(12);
        doc.text(`Case ID: ${summary.caseNumber}`, 20, 30);
        doc.text(`Analyst: ${summary.analyst}`, 20, 37);
        doc.text(`Date: ${summary.extractionDate}`, 20, 44);
        doc.text(`Device: ${summary.sourceDevice}`, 20, 51);

        doc.setFontSize(16);
        doc.text("KEY FINDINGS", 20, 65);
        doc.setFontSize(12);
        let y = 75;
        summary.keyFindings.forEach(f => {
            doc.text(`- ${f}`, 20, y);
            y += 8;
        });

        y += 10;
        doc.setFontSize(16);
        doc.text("COMMUNICATION METRICS", 20, y);
        doc.setFontSize(12);
        y += 10;
        doc.text(`Most Contacted: ${summary.mostContactedPerson}`, 20, y);
        y += 8;
        doc.text(`Foreign Contacts Count: ${summary.foreignContactsCount}`, 20, y);
        y += 8;
        doc.text(`Crypto Conversations: ${summary.cryptoMessagesCount}`, 20, y);

        // Download trigger
        doc.save(`Forensic_Report_${summary.caseNumber}.pdf`);

    } catch (err) {
        preview.innerHTML = `<p style="text-align: center; color: var(--error-red);">Error generating report: ${err.message}</p>`;
    }
}
