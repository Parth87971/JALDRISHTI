import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import * as adminService from '../services/admin.js';
import { initAdminShell } from '../ui/sidebar.js';
import { showToast } from '../ui/toast.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime } from '../utils/format.js';

const filterForm = qs('#jd-users-filter-form');
const resetBtn = qs('#jd-users-reset-btn');
const tableRegion = qs('#jd-users-table-region');
const summaryEl = qs('#jd-users-summary');
const paginationEl = qs('#jd-users-pagination');
const pageInfoEl = qs('#jd-users-page-info');
const prevBtn = qs('#jd-users-prev-btn');
const nextBtn = qs('#jd-users-next-btn');

const state = {
  actorId: null,
  q: '',
  role: '',
  isActive: '',
  page: 1,
  limit: 20,
  totalPages: 1,
};

function renderSkeleton() {
  if (!tableRegion) return;
  const rows = Array.from({ length: 4 })
    .map(
      () => `
      <tr>
        <td><span class="jd-skeleton jd-skeleton-md w-75"></span></td>
        <td><span class="jd-skeleton jd-skeleton-sm w-50"></span></td>
        <td><span class="jd-skeleton jd-skeleton-sm w-50"></span></td>
        <td><span class="jd-skeleton jd-skeleton-sm w-25"></span></td>
        <td><span class="jd-skeleton jd-skeleton-sm w-50"></span></td>
        <td><span class="jd-skeleton jd-skeleton-md w-75"></span></td>
      </tr>
    `
    )
    .join('');

  tableRegion.innerHTML = `
    <table class="jd-table">
      <thead>
        <tr>
          <th>User</th>
          <th>Role</th>
          <th>Status</th>
          <th>Reports</th>
          <th>Last Login</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function renderUsers(users) {
  if (!tableRegion) return;

  if (!users.length) {
    tableRegion.innerHTML = `
      <div class="jd-empty-state">
        <div class="jd-empty-icon"><i class="bi bi-people" aria-hidden="true"></i></div>
        <h3 class="h6 mb-1">No matching users found</h3>
        <p class="small jd-text-muted mb-0">Try adjusting your search or filter criteria.</p>
      </div>
    `;
    return;
  }

  const rowsHtml = users
    .map((user) => {
      const isSelf = user.id === state.actorId;
      const roleBadgeClass =
        user.role === 'admin' ? 'jd-badge-status-in_progress' : 'jd-badge-neutral';
      const statusBadgeClass = user.isActive ? 'jd-badge-status-resolved' : 'jd-badge-sev-high';
      const statusLabel = user.isActive ? 'Active' : 'Inactive';
      const toggleStatusLabel = user.isActive ? 'Deactivate' : 'Activate';
      const nextActive = !user.isActive;
      const nextRole = user.role === 'admin' ? 'citizen' : 'admin';
      const toggleRoleLabel = user.role === 'admin' ? 'Make Citizen' : 'Make Admin';

      return `
        <tr data-user-id="${escapeHtml(user.id)}">
          <td data-label="User">
            <div class="jd-table-user-meta">
              <div class="fw-semibold text-dark">
                ${escapeHtml(user.name)}
                ${isSelf ? '<span class="jd-phase-tag ms-1">You</span>' : ''}
              </div>
              <div class="jd-text-xs jd-text-muted">${escapeHtml(user.email)}</div>
            </div>
          </td>
          <td data-label="Role">
            <span class="jd-badge ${roleBadgeClass}">
              ${escapeHtml(user.role === 'admin' ? 'Admin' : 'Citizen')}
            </span>
          </td>
          <td data-label="Status">
            <span class="jd-badge ${statusBadgeClass}">
              <span class="jd-badge-dot" aria-hidden="true"></span>
              ${statusLabel}
            </span>
          </td>
          <td data-label="Reports" class="jd-tabular fw-semibold">
            ${Number(user.reportCount || 0)}
          </td>
          <td data-label="Last Login" class="jd-text-xs jd-text-muted">
            ${user.lastLoginAt ? escapeHtml(formatDateTime(user.lastLoginAt)) : 'Never'}
          </td>
          <td data-label="Actions">
            <div class="d-flex flex-wrap gap-2">
              <button
                type="button"
                class="jd-btn jd-btn-outline jd-btn-sm"
                data-action="toggle-role"
                data-user-id="${escapeHtml(user.id)}"
                data-next-role="${nextRole}"
                ${isSelf ? 'disabled title="You cannot change your own role"' : ''}
              >
                ${toggleRoleLabel}
              </button>
              <button
                type="button"
                class="jd-btn jd-btn-outline jd-btn-sm"
                data-action="toggle-active"
                data-user-id="${escapeHtml(user.id)}"
                data-next-active="${String(nextActive)}"
                ${isSelf ? 'disabled title="You cannot deactivate your own account"' : ''}
              >
                ${toggleStatusLabel}
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tableRegion.innerHTML = `
    <table class="jd-table jd-table-responsive">
      <thead>
        <tr>
          <th>User</th>
          <th>Role</th>
          <th>Status</th>
          <th>Reports</th>
          <th>Last Login</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `;
}

async function fetchAndRenderUsers() {
  renderSkeleton();
  try {
    const { users, meta } = await adminService.listUsers({
      q: state.q,
      role: state.role,
      isActive: state.isActive,
      page: state.page,
      limit: state.limit,
    });

    state.totalPages = meta.totalPages || 1;

    if (summaryEl) {
      summaryEl.textContent = `${meta.total} account${meta.total === 1 ? '' : 's'} found`;
    }

    renderUsers(users);

    if (paginationEl && pageInfoEl && prevBtn && nextBtn) {
      paginationEl.classList.toggle('d-none', meta.total === 0);
      pageInfoEl.textContent = `Page ${meta.page} of ${state.totalPages}`;
      prevBtn.disabled = meta.page <= 1;
      nextBtn.disabled = meta.page >= state.totalPages;
    }
  } catch (error) {
    const parsed = extractApiError(error);
    if (tableRegion) {
      tableRegion.innerHTML = `
        <div class="jd-empty-state">
          <div class="jd-empty-icon"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i></div>
          <h3 class="h6 mb-1">Unable to load users</h3>
          <p class="small jd-text-muted mb-3">${escapeHtml(parsed.message)}</p>
          <button type="button" id="jd-users-retry-btn" class="jd-btn jd-btn-outline jd-btn-sm">
            Retry
          </button>
        </div>
      `;
      qs('#jd-users-retry-btn', tableRegion)?.addEventListener('click', fetchAndRenderUsers);
    }
  }
}

async function handleTableAction(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const action = button.getAttribute('data-action');
  const userId = button.getAttribute('data-user-id');
  if (!userId) return;

  const payload =
    action === 'toggle-role'
      ? { role: button.getAttribute('data-next-role') }
      : { isActive: button.getAttribute('data-next-active') === 'true' };

  button.disabled = true;

  try {
    const updated = await adminService.updateUser(userId, payload);
    showToast(
      `Updated ${updated.name}: ${updated.role}, ${updated.isActive ? 'active' : 'inactive'}.`,
      'success'
    );
    await fetchAndRenderUsers();
  } catch (error) {
    const parsed = extractApiError(error);
    showToast(parsed.message, 'danger');
    button.disabled = false;
  }
}

async function initAdminUsersPage() {
  const user = await requireAuthGuard({ roles: ['admin'] });
  if (!user) return;

  state.actorId = user.id;
  initAdminShell({ activeKey: 'users', pageTitle: 'User Management', user });

  filterForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    state.q = filterForm.q.value.trim();
    state.role = filterForm.role.value;
    state.isActive = filterForm.isActive.value;
    state.page = 1;
    fetchAndRenderUsers();
  });

  resetBtn?.addEventListener('click', () => {
    filterForm?.reset();
    state.q = '';
    state.role = '';
    state.isActive = '';
    state.page = 1;
    fetchAndRenderUsers();
  });

  prevBtn?.addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      fetchAndRenderUsers();
    }
  });

  nextBtn?.addEventListener('click', () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      fetchAndRenderUsers();
    }
  });

  tableRegion?.addEventListener('click', handleTableAction);

  await fetchAndRenderUsers();
}

initAdminUsersPage();
