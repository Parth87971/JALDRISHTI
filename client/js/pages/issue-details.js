import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import { getIssue, getIssueHistory } from '../services/issues.js';
import { renderSeverityChip, renderStatusBadge } from '../ui/badges.js';
import { initNavbar } from '../ui/navbar.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime } from '../utils/format.js';

function toLabel(value) {
  return value ? String(value).replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—';
}

function renderIssue(issue) {
  qs('#jd-issue-title').textContent = issue.title || 'Water service complaint';
  qs('#jd-issue-ticket').textContent =
    `${issue.ticketId || 'Ticket unavailable'} · ${formatDateTime(issue.createdAt)}`;
  qs('#jd-issue-information').innerHTML = `
    <dt class="col-sm-3">Status</dt><dd class="col-sm-9">${renderStatusBadge(issue.status || 'pending')}</dd>
    <dt class="col-sm-3">Category</dt><dd class="col-sm-9">${escapeHtml(toLabel(issue.category))}</dd>
    <dt class="col-sm-3">Severity</dt><dd class="col-sm-9">${renderSeverityChip(issue.severity || 'low')}</dd>
    <dt class="col-sm-3">Ward</dt><dd class="col-sm-9">${escapeHtml(issue.wardName || 'Unassigned')}</dd>
    <dt class="col-sm-3">Address</dt><dd class="col-sm-9">${escapeHtml(issue.address || 'Not provided')}</dd>
    <dt class="col-sm-3">Updated</dt><dd class="col-sm-9">${escapeHtml(formatDateTime(issue.updatedAt))}</dd>
  `;
  qs('#jd-issue-description').innerHTML = `
    <h3 class="h6">Description</h3>
    <p class="mb-0">${escapeHtml(issue.description || 'No description provided.')}</p>
  `;
  qs('#jd-issue-images').innerHTML = (issue.images || [])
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
}

function renderHistory(history) {
  const container = qs('#jd-issue-history');
  if (!history.length) {
    container.innerHTML = '<p class="jd-text-muted mb-0">No status updates are available yet.</p>';
    return;
  }
  container.innerHTML = `
    <ol class="jd-history-list">
      ${history
        .map(
          (entry) => `
            <li class="jd-history-item">
              <div class="fw-semibold">${escapeHtml(toLabel(entry.toStatus || 'Updated'))}</div>
              <div class="jd-text-xs jd-text-muted">${escapeHtml(formatDateTime(entry.createdAt))}</div>
              ${entry.note ? `<p class="small mb-0 mt-1">${escapeHtml(entry.note)}</p>` : ''}
            </li>
          `
        )
        .join('')}
    </ol>
  `;
}

async function initPage() {
  initNavbar('my-reports');
  const user = await requireAuthGuard({ roles: ['citizen', 'admin'] });
  if (!user) return;
  const issueId = new URLSearchParams(window.location.search).get('id');
  if (!issueId) {
    qs('#jd-issue-loading').classList.add('d-none');
    qs('#jd-issue-error').textContent = 'A complaint ID is required to view this page.';
    qs('#jd-issue-error').classList.remove('d-none');
    return;
  }

  await loadIssue(issueId);
}

async function loadIssue(issueId) {
  qs('#jd-issue-error').classList.add('d-none');
  qs('#jd-issue-content').classList.add('d-none');
  qs('#jd-issue-loading').classList.remove('d-none');
  try {
    const [issue, history] = await Promise.all([getIssue(issueId), getIssueHistory(issueId)]);
    renderIssue(issue);
    renderHistory(history);
    qs('#jd-issue-loading').classList.add('d-none');
    qs('#jd-issue-content').classList.remove('d-none');
  } catch (error) {
    const parsed = extractApiError(error);
    qs('#jd-issue-loading').classList.add('d-none');
    const errorEl = qs('#jd-issue-error');
    errorEl.innerHTML = `
      <span>${escapeHtml(parsed.status === 404 ? 'This complaint could not be found.' : parsed.message)}</span>
      <button type="button" id="jd-issue-retry" class="jd-btn jd-btn-outline jd-btn-sm ms-2">Retry</button>
    `;
    errorEl.classList.remove('d-none');
    qs('#jd-issue-retry', errorEl).addEventListener('click', () => loadIssue(issueId));
  }
}

initPage();
