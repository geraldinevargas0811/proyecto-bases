/* ============================================================
   LAYOUT.JS — Cervecería Bodega Coco Bonita
   Inyecta navbar + sidebar dinámicamente en cada página.
   Uso: <script src="../js/layout.js"></script> antes del </body>
   Requiere: auth.js cargado antes.
   ============================================================ */

const Layout = (() => {

  /* ---- Menú: definición centralizada ---- */
  const NAV_ITEMS = [
    {
      section: 'Principal',
      roles: ['ADMIN', 'EMPLOYEE'],
      items: [
        { label: 'Dashboard',  icon: '▦',  href: 'dashboard.html',  roles: ['ADMIN', 'EMPLOYEE'] },
        { label: 'Ventas',     icon: '🛒', href: 'ventas.html',     roles: ['ADMIN', 'EMPLOYEE'] },
      ]
    },
    {
      section: 'Gestión',
      roles: ['ADMIN'],
      items: [
        { label: 'Inventario', icon: '📦', href: 'inventario.html', roles: ['ADMIN'], badgeId: 'badge-stock' },
        { label: 'Clientes',   icon: '👥', href: 'clientes.html',   roles: ['ADMIN'] },
        { label: 'Gastos',     icon: '💰', href: 'gastos.html',     roles: ['ADMIN'] },
        { label: 'Reportes',   icon: '📈', href: 'reportes.html',   roles: ['ADMIN'] },
      ]
    },
    {
      section: 'Administración',
      roles: ['ADMIN'],
      sep: true,
      items: [
        { label: 'Usuarios',   icon: '⚙',  href: 'usuarios.html',   roles: ['ADMIN'] },
        { label: 'Sucursales', icon: '🏪', href: 'sucursales.html', roles: ['ADMIN'] },
      ]
    }
  ];

  /* ---- Inject topbar ---- */
  function injectTopbar() {
    const topbar = document.createElement('nav');
    topbar.className = 'topbar';
    topbar.id = 'topbar';
    topbar.innerHTML = `
      <div class="topbar-left">
        <button class="btn-hamburger" id="sidebar-toggle" aria-label="Menú">☰</button>
        <div class="topbar-logo">BC</div>
        <div class="topbar-brand">
          <span class="topbar-brand-name">Bodega Coco Bonita</span>
          <span class="topbar-brand-sub">Sistema de Gestión</span>
        </div>
      </div>
      <div class="topbar-right">
        <div class="topbar-notif" id="notif-btn" title="Notificaciones" style="display:none">
          🔔<span class="notif-dot" id="notif-dot"></span>
        </div>
        <div class="topbar-user" id="topbar-user-chip">
          <div class="topbar-avatar" id="navbar-avatar">??</div>
          <div class="topbar-user-info">
            <div class="topbar-user-name" id="navbar-user-name">Cargando...</div>
            <span class="topbar-user-role" id="navbar-user-role">—</span>
          </div>
        </div>
        <button class="btn-logout" id="btn-logout">⏏ Salir</button>
      </div>
    `;
    document.body.prepend(topbar);
  }

  /* ---- Build sidebar HTML ---- */
  function buildSidebar(role) {
    const currentPage = window.location.pathname.split('/').pop();
    let html = '<nav>';

    NAV_ITEMS.forEach(group => {
      const groupVisible = group.roles.includes(role);
      if (!groupVisible) return;

      if (group.sep) html += '<div class="sidebar-sep"></div>';
      html += `<p class="sidebar-section-label">${group.section}</p>`;

      group.items.forEach(item => {
        if (!item.roles.includes(role)) return;
        const active = item.href === currentPage ? 'active' : '';
        const badge  = item.badgeId
          ? `<span class="s-badge" id="${item.badgeId}" style="display:none">!</span>`
          : '';
        html += `
          <a class="s-item ${active}" href="${item.href}" data-page="${item.href}">
            <span class="s-icon">${item.icon}</span>
            ${item.label}
            ${badge}
          </a>`;
      });
    });

    html += '</nav>';
    html += `
      <div class="sidebar-footer">
        <p>v1.0 — Bases de Datos 2026<br/><span>Sec. 020-83/85</span></p>
      </div>`;
    return html;
  }

  /* ---- Inject sidebar ---- */
  function injectSidebar(role) {
    const sidebar = document.createElement('aside');
    sidebar.className = 'sidebar';
    sidebar.id = 'sidebar';
    sidebar.innerHTML = buildSidebar(role);
    document.body.insertBefore(sidebar, document.querySelector('.app-wrapper'));
  }

  /* ---- Logout modal ---- */
  function injectLogoutModal() {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'modal-logout';
    modal.innerHTML = `
      <div class="modal" style="max-width:400px">
        <div class="modal-header">
          <h2 class="modal-title">Cerrar sesión</h2>
          <button class="modal-close" id="modal-logout-close">✕</button>
        </div>
        <div class="modal-body">
          <p style="font-size:13px;color:var(--text-sub)">
            ¿Estás seguro de que deseas cerrar tu sesión?
          </p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" id="cancel-logout">Cancelar</button>
          <button class="btn btn-danger" id="confirm-logout">Sí, cerrar sesión</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('btn-logout').addEventListener('click', () => {
      modal.classList.add('open');
    });
    document.getElementById('modal-logout-close').addEventListener('click', () => modal.classList.remove('open'));
    document.getElementById('cancel-logout').addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('open'); });
    document.getElementById('confirm-logout').addEventListener('click', async () => {
      const btn = document.getElementById('confirm-logout');
      UI.setLoading(btn, true);
      await Auth.logout();
    });
  }

  /* ---- Mobile hamburger ---- */
  function initMobileMenu() {
    const toggle  = document.getElementById('sidebar-toggle');
    const sidebar = document.getElementById('sidebar');
    if (!toggle || !sidebar) return;

    toggle.addEventListener('click', () => sidebar.classList.toggle('open'));

    // Close on outside click
    document.addEventListener('click', e => {
      if (sidebar.classList.contains('open') &&
          !sidebar.contains(e.target) &&
          !toggle.contains(e.target)) {
        sidebar.classList.remove('open');
      }
    });
  }

  /* ---- Toast container ---- */
  function injectToastContainer() {
    if (!document.getElementById('toast-container')) {
      const c = document.createElement('div');
      c.id = 'toast-container';
      c.className = 'toast-container';
      document.body.appendChild(c);
    }
  }

  /* ---- Main init ---- */
  function init(options = {}) {
    const { allowedRoles = null } = options;

    // Auth guard
    if (!Auth.isAuthenticated()) {
      window.location.href = 'login.html';
      return;
    }

    const role = Auth.getRole();

    if (allowedRoles && !allowedRoles.includes(role)) {
      UI.toast('No tienes permisos para acceder a este módulo.', 'error');
      setTimeout(() => { window.location.href = role === 'ADMIN' ? 'dashboard.html' : 'ventas.html'; }, 1500);
      return;
    }

    injectToastContainer();
    injectTopbar();
    injectSidebar(role);
    injectLogoutModal();
    initMobileMenu();

    // Render user info
    UI.renderNavbarUser();
  }

  /* ---- Update sidebar badge ---- */
  function setBadge(badgeId, count) {
    const el = document.getElementById(badgeId);
    if (!el) return;
    if (count > 0) {
      el.textContent = count;
      el.style.display = '';
    } else {
      el.style.display = 'none';
    }
  }

  return { init, setBadge };

})();
