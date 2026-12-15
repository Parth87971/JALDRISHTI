import { extractApiError } from '../core/api.js';
import { logoutUser, setCurrentUser } from '../core/auth.js';
import { requireAuthGuard } from '../core/guard.js';
import * as authService from '../services/auth.js';
import { listWards } from '../services/locations.js';
import { initNavbar } from '../ui/navbar.js';
import { showToast } from '../ui/toast.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime } from '../utils/format.js';
import {
  applyFieldErrors,
  clearFormErrors,
  evaluatePasswordRules,
  initPasswordToggles,
  setButtonLoading,
  setFormAlert,
} from '../utils/forms.js';

const skeletonEl = qs('#jd-profile-skeleton');
const contentEl = qs('#jd-profile-content');

const profileForm = qs('#jd-profile-form');
const profileAlertEl = qs('#jd-profile-alert');
const profileSubmitBtn = qs('#jd-profile-submit');
const wardSelect = qs('#prof-ward');

const passwordForm = qs('#jd-password-form');
const passwordAlertEl = qs('#jd-password-alert');
const passwordSubmitBtn = qs('#jd-password-submit');

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'JD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function renderProfileHeader(user) {
  qs('#jd-profile-initials').textContent = getInitials(user.name);
  qs('#profile-header-name').textContent = user.name;
  qs('#jd-profile-email').textContent = user.email;

  const roleBadge = qs('#jd-profile-role-badge');
  if (roleBadge) {
    roleBadge.textContent = user.role === 'admin' ? 'Administrator' : 'Citizen';
    roleBadge.className =
      user.role === 'admin' ? 'jd-badge jd-badge-status-in_progress' : 'jd-badge jd-badge-primary';
  }

  const statusBadge = qs('#jd-profile-status-badge');
  if (statusBadge) {
    statusBadge.textContent = user.isActive ? 'Active' : 'Inactive';
    statusBadge.className = user.isActive
      ? 'jd-badge jd-badge-status-resolved'
      : 'jd-badge jd-badge-sev-high';
  }

  const adminLink = qs('#jd-profile-admin-link');
  if (adminLink) {
    adminLink.classList.toggle('d-none', user.role !== 'admin');
  }

  const joined = user.createdAt ? formatDateTime(user.createdAt) : '—';
  const lastLogin = user.lastLoginAt ? formatDateTime(user.lastLoginAt) : '—';
  qs('#jd-profile-meta').textContent = `Member since ${joined} • Last sign-in ${lastLogin}`;
}

function populateProfileForm(user) {
  qs('#prof-email-readonly').value = user.email || '';
  profileForm.name.value = user.name || '';
  profileForm.phone.value = user.phone || '';
  if (wardSelect) {
    wardSelect.value = user.wardId || '';
  }
}

async function loadWardOptions(selectedWardId) {
  if (!wardSelect) return;
  try {
    const wards = await listWards();
    const options = wards
      .map(
        (ward) =>
          `<option value="${escapeHtml(ward.id)}">${escapeHtml(ward.code)} – ${escapeHtml(ward.name)}</option>`
      )
      .join('');
    wardSelect.innerHTML = `<option value="">Not specified</option>${options}`;
    wardSelect.value = selectedWardId || '';
  } catch {
    // Keep default option if wards fail to load
  }
}

async function handleProfileSubmit(event) {
  event.preventDefault();
  clearFormErrors(profileForm);
  setFormAlert(profileAlertEl, '');

  const name = profileForm.name.value.trim();
  const phone = profileForm.phone.value.trim();
  const wardVal = profileForm.wardId.value.trim();

  const clientErrors = {};
  if (name.length < 2 || name.length > 60) {
    clientErrors.name = 'Full name must be between 2 and 60 characters.';
  }
  if (phone && !/^[0-9+\-\s()]{7,20}$/.test(phone)) {
    clientErrors.phone = 'Phone number must be 7–20 valid characters.';
  }

  if (Object.keys(clientErrors).length > 0) {
    applyFieldErrors(profileForm, clientErrors);
    return;
  }

  setButtonLoading(profileSubmitBtn, true, 'Saving…');

  try {
    const updatedUser = await authService.updateProfile({
      name,
      phone,
      wardId: wardVal || null,
    });
    setCurrentUser(updatedUser);
    renderProfileHeader(updatedUser);
    populateProfileForm(updatedUser);
    setFormAlert(profileAlertEl, 'Profile updated successfully.', 'success');
    showToast('Profile saved.', 'success');
  } catch (error) {
    const parsed = extractApiError(error);
    applyFieldErrors(profileForm, parsed.fieldErrors);
    setFormAlert(profileAlertEl, parsed.message, 'danger');
  } finally {
    setButtonLoading(profileSubmitBtn, false);
  }
}

async function handlePasswordSubmit(event) {
  event.preventDefault();
  clearFormErrors(passwordForm);
  setFormAlert(passwordAlertEl, '');

  const currentPassword = passwordForm.currentPassword.value;
  const newPassword = passwordForm.newPassword.value;
  const confirmNewPassword = passwordForm.confirmNewPassword.value;

  const clientErrors = {};
  if (!currentPassword) {
    clientErrors.currentPassword = 'Current password is required.';
  }
  const rules = evaluatePasswordRules(newPassword);
  if (!rules.valid) {
    clientErrors.newPassword =
      'New password must be 8–72 characters and include at least one letter and one number.';
  }
  if (confirmNewPassword !== newPassword) {
    clientErrors.confirmNewPassword = 'Passwords do not match.';
  }

  if (Object.keys(clientErrors).length > 0) {
    applyFieldErrors(passwordForm, clientErrors);
    return;
  }

  setButtonLoading(passwordSubmitBtn, true, 'Updating…');

  try {
    await authService.changePassword({ currentPassword, newPassword });
    passwordForm.reset();
    setFormAlert(passwordAlertEl, 'Password updated successfully.', 'success');
    showToast('Password updated.', 'success');
  } catch (error) {
    const parsed = extractApiError(error);
    applyFieldErrors(passwordForm, parsed.fieldErrors);
    setFormAlert(passwordAlertEl, parsed.message, 'danger');
  } finally {
    setButtonLoading(passwordSubmitBtn, false);
  }
}

async function initProfilePage() {
  initNavbar('profile');
  initPasswordToggles(passwordForm);

  const user = await requireAuthGuard();
  if (!user) return;

  await loadWardOptions(user.wardId);
  renderProfileHeader(user);
  populateProfileForm(user);

  skeletonEl?.classList.add('d-none');
  contentEl?.classList.remove('d-none');

  profileForm?.addEventListener('submit', handleProfileSubmit);
  passwordForm?.addEventListener('submit', handlePasswordSubmit);
  qs('#jd-profile-logout-btn')?.addEventListener('click', async (event) => {
    event.currentTarget.disabled = true;
    await logoutUser('/index.html');
  });
}

initProfilePage();
