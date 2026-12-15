import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import * as adminService from '../services/admin.js';
import { listWards } from '../services/locations.js';
import { renderStatusBadge } from '../ui/badges.js';
import { initAdminShell } from '../ui/sidebar.js';
import { showToast } from '../ui/toast.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime, formatNumber } from '../utils/format.js';

const tableRegion = qs('#jd-issues-table-region');
const state = { page: 1, totalPages: 1, filters: {}, pageSize: 20 };

function renderLoading() {
  tableRegion.innerHTML = `
    <div class="p-4" role="status" aria-live="polite">
      <span class="jd-skeleton jd-skeleton-md w-75 d-block mb-3"></span>
      <span class="jd-skeleton jd-skeleton-md w-100 d-block"></span>
      <span class="visually-hidden">Loading complaints…</span>
    </div>
  `;
}

function renderIssues(issues) {
  if (!issues.length) {
    tableRegion.innerHTML = `
      <div class="jd-empty-state">
        <div class="jd-empty-icon"><i class="bi bi-clipboard-x" aria-hidden="true"></i></div>
        <h3 class="h6 mb-1">No complaints found</h3>
        <p class="small jd-text-muted mb-0">Try changing or clearing the filters.</p>
      </div>
    `;
    return;
  }

  tableRegion.innerHTML = `
    <div class="table-responsive">
      <table class="jd-table jd-table-responsive">
        <caption class="visually-hidden">Complaint management results</caption>
        <thead><tr><th scope="col">Ticket / complaint</th><th scope="col">Category</th><th scope="col">Ward</th><th scope="col">Status</th><th scope="col">Received</th><th scope="col">Update status</th></tr></thead>
        <tbody>
          ${issues
            .map((issue) => {
              const nextStatuses =
                issue.status === 'pending'
                  ? [['in_progress', 'In progress']]
                  : issue.status === 'in_progress'
                    ? [['resolved', 'Resolved']]
                    : [];
              const statusControl = nextStatuses.length
                ? `
                    <form class="jd-issue-status-form" data-issue-id="${escapeHtml(issue.id)}">
                      <label class="visually-hidden" for="status-${escapeHtml(issue.id)}">New status for ${escapeHtml(issue.ticketId)}</label>
                      <select id="status-${escapeHtml(issue.id)}" class="form-select form-select-sm mb-1" data-status-choice>
                        ${nextStatuses.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}
                      </select>
                      <label class="visually-hidden" for="note-${escapeHtml(issue.id)}">Status note for ${escapeHtml(issue.ticketId)}</label>
                      <input id="note-${escapeHtml(issue.id)}" class="form-control form-control-sm mb-1" data-status-note maxlength="500" placeholder="Resolution note..." />
                      <button type="submit" class="jd-btn jd-btn-primary jd-btn-sm w-100">Save status</button>
                    </form>
                  `
                : '<span class="jd-text-xs jd-text-muted">No further transition</span>';

              return `
                <tr>
                  <td data-label="Ticket / complaint">
                    <div class="fw-semibold"><a href="/admin/issue.html?id=${encodeURIComponent(issue.id)}">${escapeHtml(issue.title || 'Untitled complaint')}</a></div>
                    <div class="jd-text-xs jd-text-muted">${escapeHtml(issue.ticketId || 'Ticket unavailable')}</div>
                  </td>
                  <td data-label="Category" class="text-capitalize">${escapeHtml(issue.category || '—')}</td>
                  <td data-label="Ward">${escapeHtml(issue.wardName || 'Unassigned')}</td>
                  <td data-label="Status">${renderStatusBadge(issue.status || 'pending')}</td>
                  <td data-label="Received" class="jd-text-xs jd-text-muted">${escapeHtml(formatDateTime(issue.createdAt))}</td>
                  <td data-label="Update status">${statusControl}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function loadIssues() {
  renderLoading();
  try {
    const { issues, meta } = await adminService.listIssues({
      ...state.filters,
      page: state.page,
      limit: state.pageSize,
    });
    state.totalPages = meta.totalPages || 1;
    qs('#jd-issues-summary').textContent =
      `${formatNumber(meta.total || 0)} complaint${meta.total === 1 ? '' : 's'} found`;
    qs('#jd-issues-pagination').classList.toggle('d-none', !meta.total);
    qs('#jd-issues-page-info').textContent =
      `Page ${meta.page || state.page} of ${state.totalPages}`;
    qs('#jd-issues-prev').disabled = state.page <= 1;
    qs('#jd-issues-next').disabled = state.page >= state.totalPages;
    renderIssues(issues);
  } catch (error) {
    const parsed = extractApiError(error);
    tableRegion.innerHTML = `
      <div class="jd-empty-state">
        <div class="jd-empty-icon"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i></div>
        <h3 class="h6 mb-1">Unable to load complaints</h3>
        <p class="small jd-text-muted mb-3">${escapeHtml(parsed.message)}</p>
        <button type="button" id="jd-issues-retry" class="jd-btn jd-btn-outline jd-btn-sm">Retry</button>
      </div>
    `;
    qs('#jd-issues-retry', tableRegion).addEventListener('click', loadIssues);
  }
}

function handleStatusChoice(event) {
  const select = event.target.closest('[data-status-choice]');
  if (!select) return;
  const form = select.closest('form');
  const note = qs('[data-status-note]', form);
  note.required = select.value === 'resolved';
  note.setAttribute('aria-required', String(note.required));
}

async function updateStatus(event) {
  const form = event.target.closest('.jd-issue-status-form');
  if (!form) return;
  event.preventDefault();
  const select = qs('[data-status-choice]', form);
  const note = qs('[data-status-note]', form);
  if (select.value === 'resolved' && note.value.trim().length < 3) {
    note.setCustomValidity('Add a resolution note of at least 3 characters.');
    note.reportValidity();
    note.addEventListener('input', () => note.setCustomValidity(''), { once: true });
    return;
  }

  const button = qs('button[type="submit"]', form);
  button.disabled = true;
  try {
    await adminService.updateIssueStatus(form.dataset.issueId, {
      status: select.value,
      note: note.value.trim(),
    });
    showToast('Complaint status updated.', 'success');
    await loadIssues();
  } catch (error) {
    showToast(extractApiError(error).message, 'danger');
    button.disabled = false;
  }
}

async function initPage() {
  const user = await requireAuthGuard({ roles: ['admin'] });
  if (!user) return;
  initAdminShell({ activeKey: 'complaints', pageTitle: 'Complaint Management', user });

  const params = new URLSearchParams(window.location.search);
  const initialSearch = params.get('search');
  if (initialSearch) qs('#jd-issues-search').value = initialSearch;

  try {
    const wards = await listWards();
    qs('#jd-issues-ward').insertAdjacentHTML(
      'beforeend',
      wards
        .map(
          (ward) =>
            `<option value="${escapeHtml(ward.id)}">${escapeHtml(ward.code ? `${ward.code} — ${ward.name}` : ward.name)}</option>`
        )
        .join('')
    );
  } catch {
    showToast('Ward filters are temporarily unavailable.', 'warning');
  }

  qs('#jd-issues-filter-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    state.filters = {
      q: form.q.value.trim(),
      status: form.status.value,
      category: form.category.value,
      ward: form.ward.value,
    };
    state.page = 1;
    loadIssues();
  });
  qs('#jd-issues-reset').addEventListener('click', () => {
    window.setTimeout(() => {
      state.filters = {};
      state.page = 1;
      loadIssues();
    });
  });
  qs('#jd-issues-prev').addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      loadIssues();
    }
  });
  qs('#jd-issues-next').addEventListener('click', () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      loadIssues();
    }
  });
  tableRegion.addEventListener('change', handleStatusChoice);
  tableRegion.addEventListener('submit', updateStatus);
  await loadIssues();
}

initPage();
