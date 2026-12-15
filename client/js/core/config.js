async function loadRuntimeConfig() {
  if (typeof globalThis.window === 'undefined') return {};

  const response = await fetch('/runtime-config.json', {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Could not load runtime configuration (${response.status}).`);
  }

  const runtimeConfig = await response.json();
  if (!runtimeConfig || typeof runtimeConfig !== 'object' || Array.isArray(runtimeConfig)) {
    throw new Error('Runtime configuration must be a JSON object.');
  }
  if (runtimeConfig.apiOrigin !== undefined && typeof runtimeConfig.apiOrigin !== 'string') {
    throw new Error('Runtime configuration apiOrigin must be a string.');
  }

  return runtimeConfig;
}

function normalizeApiOrigin(value) {
  if (!value) return '';

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Runtime configuration apiOrigin must be a valid HTTP(S) origin.');
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('Runtime configuration apiOrigin must contain only an HTTP(S) origin.');
  }
  if (globalThis.window?.location.protocol === 'https:' && url.protocol !== 'https:') {
    throw new Error('Runtime configuration apiOrigin must use HTTPS on an HTTPS site.');
  }

  return url.origin;
}

const runtimeConfig = await loadRuntimeConfig();
const configuredApiOrigin = normalizeApiOrigin(runtimeConfig.apiOrigin);
const apiOrigin = configuredApiOrigin;

export const APP_CONFIG = Object.freeze({
  appName: 'JalDrishti',
  apiBaseUrl: `${apiOrigin}/api/v1`,
  healthEndpoint: `${apiOrigin}/healthz`,
  locale: 'en-IN',
  timeZone: 'Asia/Kolkata',
});
