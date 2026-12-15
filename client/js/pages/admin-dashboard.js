import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import * as adminService from '../services/admin.js';
import { getServiceHealth } from '../services/health.js';
import { renderStatusBadge } from '../ui/badges.js';
import { initAdminShell } from '../ui/sidebar.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime, formatNumber } from '../utils/format.js';

const state = {
  loading: qs('#jd-admin-dashboard-loading'),
  content: qs('#jd-admin-dashboard-content'),
  error: qs('#jd-admin-dashboard-error'),
  errorMessage: qs('#jd-admin-dashboard-error-message'),
};

function renderRecentComplaints(issues = []) {
  const container = qs('#jd-admin-recent');
  if (!issues.length) {
    container.innerHTML = `
      <div class="jd-empty-state">
        <h3 class="h6 mb-1">No complaints yet</h3>
        <p class="small jd-text-muted mb-0">New reports will appear here when received.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="table-responsive">
      <table class="jd-table">
        <caption class="visually-hidden">Latest complaint reports</caption>
        <thead>
          <tr><th scope="col">Ticket</th><th scope="col">Complaint</th><th scope="col">Status</th><th scope="col">Ward</th><th scope="col">Received</th></tr>
        </thead>
        <tbody>
          ${issues
            .map(
              (issue) => `
                <tr>
                  <td class="text-nowrap jd-mono small">${escapeHtml(issue.ticketId || '—')}</td>
                  <td>
                    <a href="/admin/complaints.html?search=${encodeURIComponent(issue.ticketId || '')}">
                      ${escapeHtml(issue.title || 'Untitled complaint')}
                    </a>
                  </td>
                  <td class="text-nowrap">${renderStatusBadge(issue.status || 'pending')}</td>
                  <td class="text-nowrap">${escapeHtml(issue.wardName || 'Unassigned')}</td>
                  <td class="text-nowrap jd-text-xs jd-text-muted">${escapeHtml(formatDateTime(issue.createdAt))}</td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderWards(wards = []) {
  const container = qs('#jd-admin-ward-table');
  if (!wards.length) {
    container.innerHTML =
      '<p class="jd-empty-state small jd-text-muted mb-0">No ward complaint data available.</p>';
    return;
  }

  container.innerHTML = `
    <div class="table-responsive">
      <table class="jd-table">
        <caption class="visually-hidden">Complaint totals by ward</caption>
        <thead><tr><th scope="col">Ward</th><th scope="col">Complaints</th></tr></thead>
        <tbody>
          ${wards
            .slice(0, 10)
            .map(
              (ward) => `
                <tr><td>${escapeHtml(ward.wardName || 'Unassigned')}</td><td>${formatNumber(ward.count)}</td></tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderOverview(data) {
  const statusCount = (status) =>
    data.complaintsByStatus?.find((item) => item.status === status)?.count || 0;
  qs('#jd-admin-total').textContent = formatNumber(data.totalComplaints);
  qs('#jd-admin-pending').textContent = formatNumber(statusCount('pending'));
  qs('#jd-admin-in-progress').textContent = formatNumber(statusCount('in_progress'));
  qs('#jd-admin-resolved').textContent = formatNumber(statusCount('resolved'));
  qs('#jd-admin-citizens').textContent = formatNumber(data.totalRegisteredCitizens);
  qs('#jd-admin-today').textContent = formatNumber(data.complaintsReceivedToday);
  qs('#jd-admin-month').textContent = formatNumber(data.complaintsReceivedThisMonth);
  qs('#jd-admin-aging').textContent = formatNumber(data.agingComplaintsOver7Days);
  renderRecentComplaints(data.recentComplaints);
  renderWards(data.complaintsByWard);
}

async function loadDashboard() {
  state.error.classList.add('d-none');
  state.loading.classList.remove('d-none');
  state.content.classList.add('d-none');

  try {
    renderOverview(await adminService.getDashboardOverview());
    state.loading.classList.add('d-none');
    state.content.classList.remove('d-none');
  } catch (error) {
    const parsed = extractApiError(error);
    state.loading.classList.add('d-none');
    state.errorMessage.textContent = `Complaint overview could not be loaded. ${parsed.message}`;
    state.error.classList.remove('d-none');
  }
}

async function loadServiceHealth() {
  const pills = [qs('#jd-admin-health-pill'), qs('#jd-admin-service-pill')].filter(Boolean);
  const detail = qs('#jd-admin-health-detail');

  try {
    const health = await getServiceHealth();
    pills.forEach((pill) => {
      pill.className = 'jd-badge jd-badge-status-resolved';
      pill.innerHTML = '<span class="jd-badge-dot" aria-hidden="true"></span>API Healthy';
    });
    detail.textContent = `Environment: ${health.environment} · Checked ${formatDateTime(health.timestamp)}`;
  } catch (error) {
    pills.forEach((pill) => {
      pill.className = 'jd-badge jd-badge-sev-high';
      pill.innerHTML = '<span class="jd-badge-dot" aria-hidden="true"></span>API Unavailable';
    });
    detail.textContent = `Service health could not be verified (${error.message}).`;
  }
}

async function initAdminDashboard() {
  const user = await requireAuthGuard({ roles: ['admin'] });
  if (!user) return;

  initAdminShell({ activeKey: 'dashboard', pageTitle: 'Administration Overview', user });
  qs('#jd-admin-dashboard-retry').addEventListener('click', loadDashboard);
  await Promise.all([loadDashboard(), loadServiceHealth()]);
}

initAdminDashboard();
