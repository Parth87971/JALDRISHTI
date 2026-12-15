import { logoutUser } from '../core/auth.js';
import { getServiceHealth } from '../services/health.js';
import { escapeHtml, qs } from '../utils/dom.js';

const ADMIN_NAV_ITEMS = [
  {
    key: 'dashboard',
    label: 'Overview',
    href: '/admin/index.html',
    icon: 'bi-grid-1x2',
    ready: true,
  },
  {
    key: 'complaints',
    label: 'Complaints',
    href: '/admin/complaints.html',
    icon: 'bi-clipboard-data',
    ready: true,
  },
  {
    key: 'map',
    label: 'Live Map',
    href: '/admin/map.html',
    icon: 'bi-geo-alt',
    ready: true,
  },
  {
    key: 'analytics',
    label: 'Analytics',
    href: '/stats.html',
    icon: 'bi-bar-chart',
    ready: true,
  },
  {
    key: 'users',
    label: 'User Accounts',
    href: '/admin/users.html',
    icon: 'bi-people',
    ready: true,
  },
];

/**
 * Mount the responsive admin top navbar (full horizontal bar >= 992px, drawer < 992px).
 * Keeps #jd-admin-sidebar-mount empty so the workspace spans full width without a sidebar.
 * @param {{ activeKey?: string, pageTitle?: string, user?: { name?: string, email?: string } | null }} [options]
 */
export function initAdminShell({
  activeKey = 'dashboard',
  pageTitle = 'Admin Workspace',
  user = null,
} = {}) {
  const sidebarMount = qs('#jd-admin-sidebar-mount');
  const topbarMount = qs('#jd-admin-topbar-mount');

  if (sidebarMount) {
    sidebarMount.innerHTML = '';
  }

  if (topbarMount) {
    const primaryLinks = ADMIN_NAV_ITEMS.filter((item) => item.ready)
      .map((item) => {
        const isActive = item.key === activeKey;
        return `
          <li class="nav-item">
            <a
              href="${escapeHtml(item.href)}"
              class="jd-nav-link ${isActive ? 'is-active' : ''}"
              ${isActive ? 'aria-current="page"' : ''}
            >
              <i class="bi ${escapeHtml(item.icon)}" aria-hidden="true"></i>
              <span>${escapeHtml(item.label)}</span>
            </a>
          </li>
        `;
      })
      .join('');

    const footerName = user?.name || 'Administrator';

    topbarMount.innerHTML = `
      <header class="jd-navbar jd-admin-navbar" aria-label="${escapeHtml(pageTitle)} navigation">
        <nav class="jd-container jd-navbar-inner" aria-label="Admin primary navigation">
          <a class="jd-brand" href="/admin/index.html">
            <img src="/assets/img/logo.svg" alt="" class="jd-brand-mark" width="32" height="32" />
            <span>
              <span class="d-block lh-1">JalDrishti</span>
              <span class="jd-brand-subtitle">Admin Console</span>
            </span>
          </a>

          <div class="d-none d-lg-flex align-items-center flex-grow-1 justify-content-between ms-4 gap-3">
            <ul class="jd-nav-links">
              ${primaryLinks}
            </ul>

            <div class="jd-nav-actions">
              <span id="jd-admin-health-pill" class="jd-badge jd-badge-neutral">
                <span class="jd-badge-dot" aria-hidden="true"></span>
                Checking API…
              </span>
              <a href="/index.html" class="jd-btn jd-btn-ghost jd-btn-sm" title="Open Public Portal">
                <i class="bi bi-box-arrow-up-right" aria-hidden="true"></i>
                <span>Portal</span>
              </a>
              <a href="/profile.html" class="jd-btn jd-btn-outline jd-btn-sm">
                <i class="bi bi-person-circle" aria-hidden="true"></i>
                <span>${escapeHtml(footerName)}</span>
              </a>
              <button type="button" id="jd-admin-logout-btn" class="jd-btn jd-btn-ghost jd-btn-sm">
                <i class="bi bi-box-arrow-right" aria-hidden="true"></i>
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          <div class="d-flex d-lg-none align-items-center gap-2">
            <span id="jd-admin-health-pill-mobile" class="jd-badge jd-badge-neutral">
              <span class="jd-badge-dot" aria-hidden="true"></span>
              API
            </span>
            <button
              class="jd-icon-btn"
              type="button"
              data-bs-toggle="offcanvas"
              data-bs-target="#jdAdminNavDrawer"
              aria-controls="jdAdminNavDrawer"
              aria-label="Open admin navigation"
            >
              <i class="bi bi-list fs-5" aria-hidden="true"></i>
            </button>
          </div>
        </nav>
      </header>

      <div
        class="offcanvas offcanvas-end d-lg-none"
        tabindex="-1"
        id="jdAdminNavDrawer"
        aria-labelledby="jdAdminNavDrawerLabel"
      >
        <div class="offcanvas-header border-bottom">
          <span class="jd-brand" id="jdAdminNavDrawerLabel">
            <img src="/assets/img/logo.svg" alt="" class="jd-brand-mark" width="28" height="28" />
            <span>JalDrishti Admin</span>
          </span>
          <button
            type="button"
            class="btn-close"
            data-bs-dismiss="offcanvas"
            aria-label="Close navigation"
          ></button>
        </div>
        <div class="offcanvas-body d-flex flex-column justify-content-between gap-4">
          <ul class="jd-nav-links">
            ${primaryLinks}
            <li class="nav-item">
              <a class="jd-nav-link" href="/profile.html">
                <i class="bi bi-person-circle" aria-hidden="true"></i>
                <span>My Profile</span>
              </a>
            </li>
            <li class="nav-item">
              <a class="jd-nav-link" href="/index.html">
                <i class="bi bi-box-arrow-up-right" aria-hidden="true"></i>
                <span>Public Portal</span>
              </a>
            </li>
          </ul>
          <div class="border-top pt-3">
            <div class="small fw-semibold mb-2">${escapeHtml(footerName)}</div>
            <button type="button" id="jd-admin-logout-btn-mobile" class="jd-btn jd-btn-outline jd-btn-sm w-100">
              <i class="bi bi-box-arrow-right" aria-hidden="true"></i>
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    `;

    ['#jd-admin-logout-btn', '#jd-admin-logout-btn-mobile'].forEach((selector) => {
      const btn = qs(selector, topbarMount);
      btn?.addEventListener('click', async () => {
        btn.disabled = true;
        await logoutUser('/admin/login.html');
      });
    });

    const healthPills = [
      qs('#jd-admin-health-pill', topbarMount),
      qs('#jd-admin-health-pill-mobile', topbarMount),
    ].filter(Boolean);

    if (healthPills.length) {
      getServiceHealth()
        .then(() => {
          healthPills.forEach((pill, index) => {
            pill.className = 'jd-badge jd-badge-status-resolved';
            pill.innerHTML = `<span class="jd-badge-dot" aria-hidden="true"></span>${index === 0 ? 'API Healthy' : 'Healthy'}`;
          });
        })
        .catch(() => {
          healthPills.forEach((pill, index) => {
            pill.className = 'jd-badge jd-badge-sev-high';
            pill.innerHTML = `<span class="jd-badge-dot" aria-hidden="true"></span>${index === 0 ? 'API Unavailable' : 'Offline'}`;
          });
        });
    }
  }
}
