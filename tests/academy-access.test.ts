import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createAcademy } from '@agentgo-tw/app-sdk';
import express from 'express';
import { requireAcademyAccess } from '../src/server/academyAccess';

const appUuid = 'report111-test-app';
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const kid = 'local-test-signing-key';

function signedClaims(claims: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'ES256', kid });
  const payload = encode({ aud: appUuid, exp: Math.floor(Date.now() / 1000) + 60, ...claims });
  const data = `${header}.${payload}`;
  return `${data}.${sign('sha256', Buffer.from(data), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

async function withServer(env: 'production' | 'test', legacy: boolean, run: (origin: string) => Promise<void>) {
  const academy = createAcademy({
    appUuid,
    appToken: 'local-test-app-token',
    baseUrl: 'https://academy.example',
    env,
    fetch: async () => Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid }] }),
  });
  const app = express();
  app.use(academy.express());
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api', requireAcademyAccess(academy, legacy));
  app.get('/api/reports', (req, res) => res.json({ owner: req.academy?.user.uuid ?? 'legacy' }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const bound = server.address();
    assert.ok(bound && typeof bound !== 'string');
    await run(`http://127.0.0.1:${bound.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test('marketplace routes require a signed member; health and signed selfcheck are available', async () => {
  await withServer('production', false, async origin => {
    const anonymous = await fetch(`${origin}/api/reports`);
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.headers.get('cache-control'), 'no-store');
    const error = await anonymous.json();
    assert.equal(error.code, 'LOGIN_REQUIRED');
    assert.equal(error.login_url, 'https://academy.example/login');

    const client = { key: 'test-extension', kind: 'BROWSER_EXTENSION', grant: 'local-test' };
    const token = signedClaims({ sub: 'member-A', env: 'production', client });
    const reports = await fetch(`${origin}/api/reports?userUuid=member-B`, {
      headers: { 'x-academy-identity': token },
    });
    assert.equal(reports.status, 200);
    assert.deepEqual(await reports.json(), { owner: 'member-A' });

    const health = await fetch(`${origin}/api/health`);
    assert.deepEqual(await health.json(), { status: 'ok' });
    assert.equal((await fetch(`${origin}/__academy/selfcheck`)).status, 403);
    const challenge = signedClaims({ purpose: 'selfcheck' });
    const selfcheck = await fetch(`${origin}/__academy/selfcheck?challenge=${challenge}`);
    assert.equal(selfcheck.status, 200);
    assert.equal((await selfcheck.json()).challenge, challenge);
  });
});

test('transition accepts only credential-free requests and gives verified members precedence', async () => {
  await withServer('production', true, async origin => {
    const url = `${origin}/api/reports`;
    const legacy = await fetch(url, { headers: { 'x-academy-identity': '-' } });
    assert.deepEqual(await legacy.json(), { owner: 'legacy' });

    for (const headers of [
      { 'x-academy-identity': 'invalid' },
      { 'x-academy-service': 'invalid' },
      { 'authorization': 'Bearer invalid' },
      { 'x-academy-identity': signedClaims({ sub: 'member-A', env: 'test' }) },
    ]) {
      assert.equal((await fetch(url, { headers: new Headers(Object.entries(headers)) })).status, 401);
    }

    const service = signedClaims({ typ: 'app_service', svc: 'unknown-service', env: 'production' });
    assert.equal((await fetch(url, { headers: { 'x-academy-service': service } })).status, 403);

    const member = signedClaims({ sub: 'member-A', env: 'production' });
    const verified = await fetch(url, { headers: { 'x-academy-identity': member } });
    assert.deepEqual(await verified.json(), { owner: 'member-A' });
  });
  await withServer('test', true, async origin => {
    assert.equal((await fetch(`${origin}/api/reports`)).status, 401);
  });
});
