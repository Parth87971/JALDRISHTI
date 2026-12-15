import assert from 'node:assert/strict';
import { test } from 'node:test';

test('loads a configurable API origin and rejects insecure cross-origin configuration', async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  globalThis.window = {
    location: {
      hostname: 'jaldrishti.example.test',
      port: '',
      protocol: 'https:',
    },
  };

  try {
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({ apiOrigin: 'https://api.example.test/' }),
    });
    const { APP_CONFIG: configured } = await import('../js/core/config.js?api-origin-test');
    assert.equal(configured.apiBaseUrl, 'https://api.example.test/api/v1');
    assert.equal(configured.healthEndpoint, 'https://api.example.test/healthz');

    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({ apiOrigin: 'http://api.example.test' }),
    });
    await assert.rejects(import('../js/core/config.js?insecure-api-origin-test'), /must use HTTPS/);

    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({ apiOrigin: '' }),
    });
    globalThis.window.location.hostname = 'localhost';
    globalThis.window.location.port = '5000';
    globalThis.window.location.protocol = 'http:';
    const { APP_CONFIG: local } = await import('../js/core/config.js?local-api-origin-test');
    assert.equal(local.apiBaseUrl, '/api/v1');
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
    globalThis.fetch = previousFetch;
  }
});
