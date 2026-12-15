import * as authService from '../services/auth.js';
import { setUnauthorizedHandler } from './api.js';

let currentUser = undefined;
let inFlightUserRequest = null;
const listeners = new Set();
let authChannel = null;

try {
  if (typeof BroadcastChannel !== 'undefined') {
    authChannel = new BroadcastChannel('jd_auth');
    authChannel.addEventListener('message', (event) => {
      if (event?.data?.type === 'logout' && currentUser !== null) {
        currentUser = null;
        notifyListeners();
      }
    });
  }
} catch {
  // Ignore if BroadcastChannel is unavailable
}

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentUser);
  }
}

setUnauthorizedHandler(() => {
  if (currentUser !== null) {
    currentUser = null;
    notifyListeners();
  }
});

/**
 * Subscribe to in-memory authentication state updates.
 * @param {(user: object | null | undefined) => void} listener
 * @returns {() => void}
 */
export function onAuthChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Return currently cached in-memory user (undefined if not yet fetched, null if guest).
 */
export function getCurrentUser() {
  return currentUser;
}

/**
 * Update the in-memory user cache after login, registration, or profile update.
 * @param {object | null} user
 */
export function setCurrentUser(user) {
  currentUser = user || null;
  notifyListeners();
}

/**
 * Clear in-memory auth state.
 */
export function clearAuthState() {
  currentUser = null;
  notifyListeners();
}

/**
 * Fetch the authenticated user via HttpOnly cookie session (/auth/me).
 * Never reads or stores tokens in localStorage.
 * @param {{ force?: boolean }} [options]
 */
export async function fetchCurrentUser({ force = false } = {}) {
  if (!force && currentUser !== undefined) {
    return currentUser;
  }

  if (inFlightUserRequest) {
    return inFlightUserRequest;
  }

  inFlightUserRequest = authService
    .getMe()
    .then((user) => {
      currentUser = user;
      notifyListeners();
      return currentUser;
    })
    .catch(() => {
      currentUser = null;
      notifyListeners();
      return null;
    })
    .finally(() => {
      inFlightUserRequest = null;
    });

  return inFlightUserRequest;
}

/**
 * Log out on the server (clearing the HttpOnly cookie), clear memory state, and redirect.
 * @param {string} [redirectTo='/index.html']
 */
export async function logoutUser(redirectTo = '/index.html') {
  try {
    await authService.logout();
  } finally {
    clearAuthState();
    try {
      authChannel?.postMessage({ type: 'logout' });
    } catch {
      // Ignore BroadcastChannel errors
    }
    window.location.replace(redirectTo);
  }
}
