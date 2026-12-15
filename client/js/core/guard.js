import { showToast } from '../ui/toast.js';
import { fetchCurrentUser } from './auth.js';

/**
 * Validate `?next=` query parameter to prevent open redirects.
 * Only permits same-origin relative paths starting with a single '/'.
 * @param {string} [fallback='/profile.html']
 * @returns {string}
 */
export function getSafeNextUrl(fallback = '/profile.html') {
  const params = new URLSearchParams(window.location.search);
  const next = params.get('next');

  if (!next || typeof next !== 'string') {
    return fallback;
  }

  const trimmed = next.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }

  if (trimmed === '/login.html' || trimmed === '/register.html') {
    return fallback;
  }

  return trimmed;
}

/**
 * Protect an authenticated page (and optionally enforce specific roles).
 * Redirects unauthenticated visitors to login.html?next=... and unauthorized roles to home.
 * @param {{ roles?: string[] }} [options]
 */
export async function requireAuthGuard({ roles } = {}) {
  const user = await fetchCurrentUser({ force: true });

  if (!user) {
    const nextPath = `${window.location.pathname}${window.location.search}`;
    const loginPath = window.location.pathname.startsWith('/admin/')
      ? '/admin/login.html'
      : '/login.html';
    window.location.replace(`${loginPath}?next=${encodeURIComponent(nextPath)}`);
    return null;
  }

  if (Array.isArray(roles) && roles.length > 0 && !roles.includes(user.role)) {
    showToast('You do not have permission to access that page.', 'danger');
    window.setTimeout(() => {
      window.location.replace('/index.html');
    }, 600);
    return null;
  }

  // Strictly block bfcache restoration or multi-tab access after sign-out
  window.addEventListener('pageshow', async (event) => {
    if (!event.persisted) return;
    document.body?.classList.add('d-none');
    const freshUser = await fetchCurrentUser({ force: true });
    if (!freshUser || (Array.isArray(roles) && roles.length > 0 && !roles.includes(freshUser.role))) {
      window.location.replace('/index.html');
      return;
    }
    document.body?.classList.remove('d-none');
  });

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('jd_auth');
      channel.addEventListener('message', (event) => {
        if (event?.data?.type === 'logout') {
          window.location.replace('/index.html');
        }
      });
    }
  } catch {
    // Ignore BroadcastChannel errors
  }

  return user;
}

/**
 * Redirect already-authenticated users away from guest-only pages (login/register).
 */
export async function redirectIfAuthenticated() {
  const user = await fetchCurrentUser({ force: true });
  if (!user) return null;

  const defaultHome = user.role === 'admin' ? '/admin/index.html' : '/dashboard.html';
  window.location.replace(getSafeNextUrl(defaultHome));
  return user;
}
