import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import * as adminService from '../services/admin.js';
import { renderSeverityChip, renderStatusBadge } from '../ui/badges.js';
import { initAdminShell } from '../ui/sidebar.js';
import { showToast } from '../ui/toast.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime } from '../utils/format.js';

const state = { issueId: null, issue: null };
const allowedStatuses = ['pending', 'in_progress', 'resolved'];

function toLabel(value) {
  return value ? String(value).replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—';
}

function renderHistory(history = []) {
  const container = qs('#jd-admin-issue-history');
  if (!history.length) {
    container.innerHTML = '<p class="jd-text-muted mb-0">No status updates are available.</p>';
    return;
  }
  container.innerHTML = `
    <ol class="jd-history-list">
      ${history
        .map(
          (entry) => `
            <li class="jd-history-item">
              <div class="fw-semibold">${escapeHtml(toLabel(entry.toStatus || 'Updated'))}</div>
              <div class="jd-text-xs jd-text-muted">${escapeHtml(formatDateTime(entry.createdAt))}${entry.changedBy?.name ? ` · ${escapeHtml(entry.changedBy.name)}` : ''}</div>
              ${entry.note ? `<p class="small mb-0 mt-1">${escapeHtml(entry.note)}</p>` : ''}
            </li>
          `
        )
        .join('')}
    </ol>
  `;
}

function renderStatusControl(status) {
  const nextStatus =
    status === 'pending' ? 'in_progress' : status === 'in_progress' ? 'resolved' : null;
  const select = qs('#jd-admin-status');
  select.innerHTML = nextStatus
    ? `<option value="${nextStatus}">${toLabel(nextStatus)}</option>`
    : '<option value="">No further status transition</option>';
  select.disabled = !nextStatus;
  qs('#jd-admin-status-submit').disabled = !nextStatus;
  qs('#jd-admin-status-note').required = nextStatus === 'resolved';
}

function renderIssue(data) {
  const issue = data.issue;
  state.issue = issue;
  qs('#jd-admin-issue-title').textContent = issue.title || 'Water service complaint';
  qs('#jd-admin-issue-ticket').textContent =
    `${issue.ticketId || 'Ticket unavailable'} · ${formatDateTime(issue.createdAt)}`;
  qs('#jd-admin-issue-information').innerHTML = `
    <dt class="col-sm-3">Status</dt><dd class="col-sm-9">${renderStatusBadge(issue.status || 'pending')}</dd>
    <dt class="col-sm-3">Category</dt><dd class="col-sm-9">${escapeHtml(toLabel(issue.category))}</dd>
    <dt class="col-sm-3">Severity</dt><dd class="col-sm-9">${renderSeverityChip(issue.severity || 'low')}</dd>
    <dt class="col-sm-3">Ward</dt><dd class="col-sm-9">${escapeHtml(issue.wardName || 'Unassigned')}</dd>
    <dt class="col-sm-3">Address</dt><dd class="col-sm-9">${escapeHtml(issue.address || 'Not provided')}</dd>
    <dt class="col-sm-3">Received</dt><dd class="col-sm-9">${escapeHtml(formatDateTime(issue.createdAt))}</dd>
  `;
  qs('#jd-admin-issue-description').innerHTML =
    `<h3 class="h6">Description</h3><p>${escapeHtml(issue.description || 'No description provided.')}</p>`;
  qs('#jd-admin-issue-images').innerHTML = (issue.images || [])
    .map(
      (image, index) => `
        <div class="col-6 col-md-4">
          <a href="${escapeHtml(image.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open complaint image ${index + 1} in a new tab">
            <img src="${escapeHtml(image.url)}" alt="Complaint image ${index + 1}" class="img-fluid rounded" loading="lazy" />
          </a>
        </div>
      `
    )
    .join('');
  const reporter = issue.reporter;
  qs('#jd-admin-reporter').innerHTML = reporter
    ? `<p class="mb-0"><span class="fw-semibold">${escapeHtml(reporter.name || 'Citizen')}</span></p>`
    : '<p class="jd-text-muted mb-0">Reporter information unavailable.</p>';
  renderStatusControl(issue.status);
  renderHistory(data.history);
}

async function loadIssue() {
  try {
    const data = await adminService.getIssue(state.issueId);
    renderIssue(data);
    qs('#jd-admin-issue-loading').classList.add('d-none');
    qs('#jd-admin-issue-content').classList.remove('d-none');
  } catch (error) {
    const parsed = extractApiError(error);
    qs('#jd-admin-issue-loading').classList.add('d-none');
    const errorEl = qs('#jd-admin-issue-error');
    errorEl.innerHTML = `
      <span>${escapeHtml(parsed.status === 404 ? 'This complaint could not be found.' : parsed.message)}</span>
      <button type="button" id="jd-admin-issue-retry" class="jd-btn jd-btn-outline jd-btn-sm ms-2">Retry</button>
    `;
    errorEl.classList.remove('d-none');
    qs('#jd-admin-issue-retry', errorEl).addEventListener('click', loadIssue);
  }
}

async function handleStatusSubmit(event) {
  event.preventDefault();
  const select = qs('#jd-admin-status');
  const note = qs('#jd-admin-status-note');
  const status = select.value;
  if (!allowedStatuses.includes(status) || !state.issue) return;
  if (status === 'resolved' && note.value.trim().length < 3) {
    qs('#jd-admin-status-error').textContent =
      'A resolution note of at least 3 characters is required.';
    note.focus();
    return;
  }
  qs('#jd-admin-status-error').textContent = '';
  const button = qs('#jd-admin-status-submit');
  button.disabled = true;
  try {
    await adminService.updateIssueStatus(state.issueId, { status, note: note.value.trim() });
    showToast('Complaint status updated.', 'success');
    await loadIssue();
  } catch (error) {
    qs('#jd-admin-status-error').textContent = extractApiError(error).message;
  } finally {
    button.disabled = !state.issue || state.issue.status === 'resolved';
  }
}

async function initPage() {
  const user = await requireAuthGuard({ roles: ['admin'] });
  if (!user) return;
  initAdminShell({ activeKey: 'complaints', pageTitle: 'Complaint Review', user });
  state.issueId = new URLSearchParams(window.location.search).get('id');
  if (!state.issueId) {
    qs('#jd-admin-issue-loading').classList.add('d-none');
    qs('#jd-admin-issue-error').textContent = 'A complaint ID is required to view this page.';
    qs('#jd-admin-issue-error').classList.remove('d-none');
    return;
  }
  qs('#jd-admin-status-form').addEventListener('submit', handleStatusSubmit);
  await loadIssue();
}

initPage();
