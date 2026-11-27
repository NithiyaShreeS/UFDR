// Authentication uses the real Spring Boot endpoint. Never create a fake JWT in the browser.
document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('login-form');
    const logout = document.getElementById('logout-btn');
    form?.addEventListener('submit', handleLogin);
    logout?.addEventListener('click', handleLogout);
    checkAuth();
});

function checkAuth() {
    const overlay = document.getElementById('login-overlay');
    if (!overlay) return;
    overlay.classList.toggle('hidden', Boolean(localStorage.getItem('token')));
}

async function handleLogin(event) {
    event.preventDefault();
    const username = document.getElementById('username')?.value.trim();
    const password = document.getElementById('password')?.value;
    const errorMsg = document.getElementById('login-error');
    const submitButton = event.currentTarget.querySelector('button[type="submit"]');

    if (errorMsg) errorMsg.textContent = '';
    if (submitButton) submitButton.disabled = true;

    try {
        const response = await fetch(`${API_BASE}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        if (!response.ok) {
            const message = await response.text();
            throw new Error(response.status === 401 ? 'Invalid username or password.' : (message || `Login failed (${response.status}).`));
        }
        const data = await response.json();
        const jwt = data.token || data.accessToken || data.jwt;
        if (!jwt) throw new Error('The server did not return an authentication token.');
        localStorage.setItem('token', jwt);
        window.location.reload();
    } catch (error) {
        if (errorMsg) errorMsg.textContent = error.message || 'Unable to connect to the server.';
    } finally {
        if (submitButton) submitButton.disabled = false;
    }
}

function handleLogout() {
    localStorage.removeItem('token');
    window.location.reload();
}

document.addEventListener('DOMContentLoaded', () => {
    const t = document.getElementById('pw-toggle'), p = document.getElementById('password');
    t?.addEventListener('click', () => { p.type = p.type === 'password' ? 'text' : 'password'; });
});
