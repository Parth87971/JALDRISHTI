import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import { getMyIssues } from '../services/issues.js';
import { renderStatusBadge } from '../ui/badges.js';
import { initNavbar } from '../ui/navbar.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime } from '../utils/format.js';

const state = {
  loading: qs('#jd-dashboard-loading'),
  content: qs('#jd-dashboard-content'),
  error: qs('#jd-dashboard-error'),
  recent: qs('#jd-recent-reports'),
};

let dashboardUser = null;

function renderRecentReports(issues) {
  if (!issues.length) {
    state.recent.innerHTML = `
      <div class="jd-empty-state">
        <div class="jd-empty-icon"><i class="bi bi-file-earmark-text" aria-hidden="true"></i></div>
        <h3 class="h6 mb-2">No complaints submitted yet</h3>
        <p class="small jd-text-muted mb-3">When you report a water issue, its latest status will appear here.</p>
        <a href="/report.html" class="jd-btn jd-btn-primary jd-btn-sm">Report a water issue</a>
      </div>
    `;
    return;
  }

  state.recent.innerHTML = issues
    .slice(0, 5)
    .map(
      (issue) => `
        <article class="jd-record-row">
          <div class="min-width-0">
            <h3 class="h6 mb-1">
              <a href="/issue.html?id=${encodeURIComponent(issue.id || '')}">
                ${escapeHtml(issue.title || 'Water service complaint')}
              </a>
            </h3>
            <p class="jd-record-meta">
              ${escapeHtml(issue.ticketId || 'Ticket ID unavailable')}
              ${issue.wardName ? ` · ${escapeHtml(issue.wardName)}` : ''}
              ${issue.createdAt ? ` · ${escapeHtml(formatDateTime(issue.createdAt))}` : ''}
            </p>
          </div>
          ${renderStatusBadge(issue.status || 'pending')}
        </article>
      `
    )
    .join('');
}

async function loadDashboard() {
  if (!dashboardUser) {
    dashboardUser = await requireAuthGuard({ roles: ['citizen'] });
    if (!dashboardUser) return;
    qs('#jd-dashboard-heading').textContent = `Welcome, ${dashboardUser.name}`;
  }

  state.error.classList.add('d-none');
  state.content.classList.add('d-none');
  state.loading.classList.remove('d-none');
  try {
    const { issues, meta } = await getMyIssues({ page: 1, limit: 50 });
    const reports = Array.isArray(issues) ? issues : [];
    qs('#jd-count-total').textContent = String(meta?.total ?? reports.length);
    qs('#jd-count-pending').textContent = String(
      reports.filter((issue) => issue.status === 'pending').length
    );
    qs('#jd-count-progress').textContent = String(
      reports.filter((issue) => issue.status === 'in_progress').length
    );
    qs('#jd-count-resolved').textContent = String(
      reports.filter((issue) => issue.status === 'resolved').length
    );

    const pages = Number(meta?.pages || meta?.totalPages || 1);
    const hasMoreReports = pages > 1 || Number(meta?.total) > reports.length;
    qs('#jd-recent-caption').textContent = hasMoreReports
      ? 'Status counts reflect the latest 50 reports. Your total is provided by the service.'
      : 'Status counts and recent activity reflect all your reports.';
    renderRecentReports(reports);
    state.loading.classList.add('d-none');
    state.content.classList.remove('d-none');
  } catch (error) {
    const parsed = extractApiError(error);
    state.loading.classList.add('d-none');
    qs('#jd-dashboard-error-message').textContent =
      `Your complaints could not be loaded. ${parsed.message}`;
    state.error.classList.remove('d-none');
  }
}

initNavbar('dashboard');
qs('#jd-dashboard-retry').addEventListener('click', loadDashboard);
loadDashboard();
