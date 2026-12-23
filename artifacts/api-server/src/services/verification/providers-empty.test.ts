import test from 'node:test';
import assert from 'node:assert/strict';
import { GoogleFactCheckProvider } from './providers.ts';

test('Google empty response and empty claims mean no matching fact checks', async () => {
  const original = globalThis.fetch;
  try {
    for (const body of [{}, {claims: []}]) {
      globalThis.fetch = async () => new Response(JSON.stringify(body));
      assert.deepEqual(await new GoogleFactCheckProvider('synthetic').search('A public test claim'), []);
    }
  } finally { globalThis.fetch = original; }
});

test('Google malformed responses and provider failures remain errors', async () => {
  const original = globalThis.fetch;
  try {
    for (const body of [{claims: null}, {claims: 'invalid'}, {unexpected: true}]) {
      globalThis.fetch = async () => new Response(JSON.stringify(body));
      await assert.rejects(() => new GoogleFactCheckProvider('synthetic').search('A public test claim'), {code: 'INVALID_RESPONSE'});
    }
    globalThis.fetch = async () => new Response('{}', {status: 429});
    await assert.rejects(() => new GoogleFactCheckProvider('synthetic').search('A public test claim'), {code: 'QUOTA_EXHAUSTED'});
  } finally { globalThis.fetch = original; }
});
