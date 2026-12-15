import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import { renderSeverityChip, renderStatusBadge } from '../ui/badges.js';
import { initNavbar } from '../ui/navbar.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime } from '../utils/format.js';
import { getMyIssues } from '../services/issues.js';

initNavbar('my-reports');

const CATEGORY_ICON = {
  leakage: 'bi-droplet-fill',
  contamination: 'bi-exclamation-triangle-fill',
  shortage: 'bi-thermometer-low',
  flooding: 'bi-cloud-rain-heavy-fill',
};

let currentPage = 1;
let currentFilters = {};

(async () => {
  const user = await requireAuthGuard({ roles: ['citizen', 'admin'] });
  if (!user) return;
  initFilters();
  await loadIssues(1);
})();

function initFilters() {
  qs('#filter-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    currentFilters = {
      status: qs('#filter-status').value || undefined,
      category: qs('#filter-category').value || undefined,
    };
    await loadIssues(1);
  });
}

async function loadIssues(page) {
  currentPage = page;
  showState('loading');
  try {
    const { issues, meta } = await getMyIssues({ page, limit: 10, ...currentFilters });
    if (!issues || issues.length === 0) {
      showState('empty');
      return;
    }
    renderIssues(issues);
    renderPagination(meta);
    showState('list');
  } catch (error) {
    showState('error', `Failed to load your reports. ${extractApiError(error).message}`);
  }
}

function renderIssues(issues) {
  const container = qs('#issues-container');
  container.innerHTML = issues.map(renderIssueCard).join('');
}

function renderIssueCard(issue) {
  const catIcon = CATEGORY_ICON[issue.category] || 'bi-info-circle';
  const dateStr = issue.createdAt ? formatDateTime(issue.createdAt) : '—';
  const imgHtml =
    issue.images && issue.images.length > 0
      ? `<img src="${escapeHtml(issue.images[0].url)}" alt="Issue photo" class="rounded mb-2 jd-report-card-thumb" />`
      : '';

  return `
    <div class="col-sm-6 col-lg-4">
      <div class="jd-card h-100 p-3 d-flex flex-column">
        ${imgHtml}
        <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
          ${renderStatusBadge(issue.status || 'pending')}
          ${renderSeverityChip(issue.severity || 'low')}
        </div>
        <h3 class="h6 mb-1">
          <i class="bi ${catIcon} me-1 text-secondary" aria-hidden="true"></i>
          ${escapeHtml(issue.title || 'Water service complaint')}
        </h3>
        <p class="text-secondary small mb-3 flex-grow-1">${escapeHtml((issue.description || '').slice(0, 100))}${(issue.description || '').length > 100 ? '…' : ''}</p>
        <div class="d-flex justify-content-between align-items-center gap-2">
          <small class="text-secondary">${escapeHtml(issue.wardName || 'Unassigned')}</small>
          <small class="text-secondary">${dateStr}</small>
        </div>
        <hr class="my-2" />
        <small class="text-secondary d-block"><i class="bi bi-ticket-perforated me-1" aria-hidden="true"></i>${escapeHtml(issue.ticketId || 'Ticket unavailable')}</small>
        <a class="jd-btn jd-btn-outline jd-btn-sm mt-2" href="/issue.html?id=${encodeURIComponent(issue.id || '')}">
          View complaint and history
        </a>
      </div>
    </div>
  `;
}

function renderPagination(meta) {
  const container = qs('#pagination-controls');
  const totalPages = meta?.pages || meta?.totalPages || 1;
  if (!meta || totalPages <= 1) {
    container.innerHTML = '';
    return;
  }

  const buttons = [];
  if (currentPage > 1) {
    buttons.push(`<button class="jd-btn jd-btn-outline jd-btn-sm" data-page="${currentPage - 1}">
      <i class="bi bi-chevron-left" aria-hidden="true"></i> Prev
    </button>`);
  }
  buttons.push(
    `<span class="jd-btn jd-btn-ghost jd-btn-sm pe-none">Page ${currentPage} of ${totalPages}</span>`
  );
  if (currentPage < totalPages) {
    buttons.push(`<button class="jd-btn jd-btn-outline jd-btn-sm" data-page="${currentPage + 1}">
      Next <i class="bi bi-chevron-right" aria-hidden="true"></i>
    </button>`);
  }
  container.innerHTML = buttons.join('');
  container.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => loadIssues(Number(btn.dataset.page)));
  });
}

function showState(state, errorMsg) {
  qs('#loading-state').classList.add('d-none');
  qs('#empty-state').classList.add('d-none');
  qs('#error-state').classList.add('d-none');
  qs('#issues-list').classList.add('d-none');

  if (state === 'loading') qs('#loading-state').classList.remove('d-none');
  else if (state === 'empty') qs('#empty-state').classList.remove('d-none');
  else if (state === 'error') {
    const el = qs('#error-state');
    el.innerHTML = `
      <span>${escapeHtml(errorMsg || 'An error occurred.')}</span>
      <button type="button" id="jd-reports-retry" class="jd-btn jd-btn-outline jd-btn-sm ms-2">Retry</button>
    `;
    el.classList.remove('d-none');
    qs('#jd-reports-retry', el).addEventListener('click', () => loadIssues(currentPage));
  } else if (state === 'list') qs('#issues-list').classList.remove('d-none');
}
