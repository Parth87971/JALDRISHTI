import { fetchCurrentUser, getCurrentUser, logoutUser, onAuthChange } from '../core/auth.js';
import { escapeHtml, qs } from '../utils/dom.js';

const PUBLIC_NAV_ITEMS = [
  { key: 'home', label: 'Portal Home', href: '/index.html', icon: 'bi-house' },
  { key: 'dashboard', label: 'Dashboard', href: '/dashboard.html', icon: 'bi-grid-1x2' },
  { key: 'report', label: 'Report an Issue', href: '/report.html', icon: 'bi-file-earmark-plus' },
  { key: 'my-reports', label: 'My Complaints', href: '/my-reports.html', icon: 'bi-list-check' },
  { key: 'community', label: 'Community Issues', href: '/community.html', icon: 'bi-geo-alt' },
  { key: 'analytics', label: 'Analytics', href: '/stats.html', icon: 'bi-bar-chart' },
];

function renderNavLinks(container, user, activeKey) {
  if (!container) return;
  const items =
    user?.role === 'citizen'
      ? PUBLIC_NAV_ITEMS.filter((item) => item.key !== 'analytics')
      : user?.role === 'admin'
        ? PUBLIC_NAV_ITEMS.filter((item) => item.key === 'home' || item.key === 'analytics')
        : PUBLIC_NAV_ITEMS.filter((item) => item.key === 'home');

  container.innerHTML = items
    .map((item) => {
      const isActive = item.key === activeKey;
      return `
        <li class="nav-item">
          <a
            class="jd-nav-link ${isActive ? 'is-active' : ''}"
            href="${escapeHtml(item.href)}"
            ${isActive ? 'aria-current="page"' : ''}
          >
            <i class="bi ${escapeHtml(item.icon)}" aria-hidden="true"></i>
            <span>${escapeHtml(item.label)}</span>
          </a>
        </li>
      `;
    })
    .join('');
}

function renderAuthActions(container, user, activeKey) {
  if (!container) return;

  if (!user) {
    container.innerHTML = `
      <a
        href="/login.html"
        class="jd-btn jd-btn-outline jd-btn-sm ${activeKey === 'login' ? 'is-active' : ''}"
      >
        <i class="bi bi-box-arrow-in-right" aria-hidden="true"></i>
        <span>Sign In</span>
      </a>
      <a
        href="/register.html"
        class="jd-btn jd-btn-primary jd-btn-sm ${activeKey === 'register' ? 'is-active' : ''}"
      >
        <i class="bi bi-person-plus" aria-hidden="true"></i>
        <span>Register</span>
      </a>
    `;
    return;
  }

  const adminBtn =
    user.role === 'admin'
      ? `
      <a href="/admin/index.html" class="jd-btn jd-btn-outline jd-btn-sm">
        <i class="bi bi-shield-check" aria-hidden="true"></i>
        <span>Admin</span>
      </a>
    `
      : '';

  container.innerHTML = `
    ${adminBtn}
    <a
      href="/profile.html"
      class="jd-btn jd-btn-outline jd-btn-sm ${activeKey === 'profile' ? 'is-active' : ''}"
    >
      <i class="bi bi-person-circle" aria-hidden="true"></i>
      <span>${escapeHtml(user.name)}</span>
    </a>
    <button type="button" id="jd-nav-logout-btn" class="jd-btn jd-btn-ghost jd-btn-sm">
      <i class="bi bi-box-arrow-right" aria-hidden="true"></i>
      <span>Logout</span>
    </button>
  `;

  const logoutBtn = qs('#jd-nav-logout-btn', container);
  logoutBtn?.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    await logoutUser('/index.html');
  });
}

/**
 * Mount the shared responsive public navbar with dynamic authentication actions.
 * @param {string} [activeKey='home'] Active navigation key
 */
export function initNavbar(activeKey = 'home') {
  const mount = qs('#jd-navbar-mount');
  if (!mount) return;

  mount.innerHTML = `
    <nav class="navbar navbar-expand-lg jd-navbar" aria-label="Primary navigation">
      <div class="jd-container jd-navbar-inner flex-wrap">
        <a class="jd-brand" href="/index.html">
          <img
            src="/assets/img/logo.svg"
            alt=""
            class="jd-brand-mark"
            width="32"
            height="32"
          />
          <span>
            <span class="d-block lh-1">JalDrishti</span>
            <span class="jd-brand-subtitle">Municipal Water Services</span>
          </span>
        </a>

        <button
          class="navbar-toggler jd-icon-btn d-lg-none"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#jdPrimaryNav"
          aria-controls="jdPrimaryNav"
          aria-expanded="false"
          aria-label="Toggle navigation menu"
        >
          <i class="bi bi-list fs-5" aria-hidden="true"></i>
        </button>

        <div class="collapse navbar-collapse justify-content-between pt-2 pt-lg-0 pb-3 pb-lg-0" id="jdPrimaryNav">
          <ul id="jd-primary-nav-links" class="jd-nav-links ms-lg-4"></ul>

          <div id="jd-navbar-auth-actions" class="jd-nav-actions mt-3 mt-lg-0"></div>
        </div>
      </div>
    </nav>
  `;

  const actionsContainer = qs('#jd-navbar-auth-actions', mount);
  const linksContainer = qs('#jd-primary-nav-links', mount);
  renderNavLinks(linksContainer, getCurrentUser(), activeKey);
  renderAuthActions(actionsContainer, getCurrentUser(), activeKey);

  onAuthChange((user) => {
    renderNavLinks(linksContainer, user, activeKey);
    renderAuthActions(actionsContainer, user, activeKey);
  });

  if (typeof window.axios !== 'undefined' && getCurrentUser() === undefined) {
    fetchCurrentUser();
  }

  window.addEventListener('pageshow', (event) => {
    if (event.persisted && typeof window.axios !== 'undefined') {
      fetchCurrentUser({ force: true });
    }
  });
}
