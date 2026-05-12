/* ============================================================
   AUTH.JS — Cervecería Bodega Coco Bonita
   Manejo de autenticación, sesión JWT y redirección por rol
   ============================================================ */

const Auth = (() => {

  const TOKEN_KEY    = 'cbc_jwt_token';
  const USER_KEY     = 'cbc_user';
  const SESSION_KEY  = 'cbc_session';

  /* ---- Token helpers ---- */

  function saveSession(token, user) {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY);
  }

  function getUser() {
    const raw = sessionStorage.getItem(USER_KEY);
    try { return raw ? JSON.parse(raw) : null; }
    catch { return null; }
  }

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  }

  /* ---- JWT decode (sin librería) ---- */
  function decodeToken(token) {
    try {
      const payload = token.split('.')[1];
      const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }

  function isTokenExpired(token) {
    const payload = decodeToken(token);
    if (!payload || !payload.exp) return true;
    return Date.now() >= payload.exp * 1000;
  }

  /* ---- Auth state ---- */
  function isAuthenticated() {
    const token = getToken();
    if (!token) return false;
    if (isTokenExpired(token)) {
      clearSession();
      return false;
    }
    return true;
  }

  function getRole() {
    const user = getUser();
    return user?.role || null;
  }

  /* ---- Redirigir según rol ---- */
  function redirectByRole(role) {
    const r = (role || '').toUpperCase();
    if (r === 'ADMIN') {
      window.location.href = 'dashboard.html';
    } else if (r === 'EMPLOYEE') {
      window.location.href = 'ventas.html';
    } else {
      window.location.href = 'login.html';
    }
  }

  /* ---- Proteger rutas ---- */
  function requireAuth(allowedRoles) {
    if (!isAuthenticated()) {
      window.location.href = 'login.html';
      return false;
    }
    if (allowedRoles && allowedRoles.length) {
      const role = getRole();
      if (!allowedRoles.includes(role)) {
        // Empleado intenta acceder a módulo de admin
        UI.toast('No tienes permisos para acceder a este módulo.', 'error');
        setTimeout(() => { window.location.href = 'ventas.html'; }, 1500);
        return false;
      }
    }
    return true;
  }

  /* ---- API login ---- */
  async function login(email, password) {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (!response.ok) {
      // Errores conocidos del backend
      const msg = data?.message || data?.error || 'Credenciales incorrectas.';
      throw new Error(msg);
    }

    const { token, user } = data;
    if (!token || !user) throw new Error('Respuesta del servidor inválida.');

    saveSession(token, user);
    return { token, user };
  }

  /* ---- API logout ---- */
  async function logout() {
    const token = getToken();
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
    } catch { /* silent fail */ }
    clearSession();
    window.location.href = 'login.html';
  }

  /* ---- Headers autenticados ---- */
  function authHeaders() {
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${getToken()}`
    };
  }

  return {
    login,
    logout,
    isAuthenticated,
    getToken,
    getUser,
    getRole,
    clearSession,
    redirectByRole,
    requireAuth,
    authHeaders
  };

})();


/* ============================================================
   UI HELPERS (compartidos entre páginas)
   ============================================================ */
const UI = (() => {

  /* ---- Toast notifications ---- */
  function getToastContainer() {
    let c = document.getElementById('toast-container');
    if (!c) {
      c = document.createElement('div');
      c.id = 'toast-container';
      c.className = 'toast-container';
      document.body.appendChild(c);
    }
    return c;
  }

  function toast(msg, type = 'info', duration = 4000) {
    const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
    const container = getToastContainer();

    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.innerHTML = `
      <span class="toast-icon">${icons[type] || icons.info}</span>
      <span class="toast-msg">${msg}</span>
      <span class="toast-close" onclick="this.parentElement.remove()">✕</span>
    `;
    container.appendChild(t);

    setTimeout(() => {
      t.classList.add('hide');
      setTimeout(() => t.remove(), 350);
    }, duration);
  }

  /* ---- Loading state on button ---- */
  function setLoading(btn, loading) {
    if (loading) {
      btn._originalText = btn.innerHTML;
      btn.innerHTML = `<span class="spinner"></span> Procesando...`;
      btn.disabled = true;
      btn.style.opacity = '.8';
    } else {
      btn.innerHTML = btn._originalText || btn.innerHTML;
      btn.disabled = false;
      btn.style.opacity = '';
    }
  }

  /* ---- Render navbar user info ---- */
  function renderNavbarUser() {
    const user = Auth.getUser();
    if (!user) return;

    const nameEl  = document.getElementById('navbar-user-name');
    const roleEl  = document.getElementById('navbar-user-role');
    const avatarEl = document.getElementById('navbar-avatar');

    if (nameEl)   nameEl.textContent  = user.name || user.email;
    if (avatarEl) avatarEl.textContent = (user.name || 'U').substring(0, 2).toUpperCase();
    if (roleEl) {
      const role = (user.role || '').toUpperCase();
      roleEl.textContent = role === 'ADMIN' ? 'Admin' : 'Empleado';
      roleEl.className   = `topbar-user-role ${role === 'ADMIN' ? 'role-admin' : 'role-employee'}`;
    }
  }

  /* ---- Mark active sidebar item ---- */
  function markActiveSidebarItem() {
    const page = window.location.pathname.split('/').pop();
    document.querySelectorAll('.s-item[data-page]').forEach(el => {
      el.classList.toggle('active', el.dataset.page === page);
    });
  }

  /* ---- Filter sidebar by role ---- */
  function filterSidebarByRole() {
    const role = Auth.getRole();
    document.querySelectorAll('.s-item[data-roles]').forEach(el => {
      const allowed = el.dataset.roles.split(',').map(r => r.trim());
      const visible  = role && allowed.includes(role.toUpperCase());
      el.style.display = visible ? '' : 'none';
    });
    document.querySelectorAll('.s-section[data-roles]').forEach(el => {
      const allowed = el.dataset.roles.split(',').map(r => r.trim());
      el.style.display = role && allowed.includes(role.toUpperCase()) ? '' : 'none';
    });
  }

  return { toast, setLoading, renderNavbarUser, markActiveSidebarItem, filterSidebarByRole };

})();
