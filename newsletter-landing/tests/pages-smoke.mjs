// Requires the local Wrangler command documented in EMAIL-ACCESS.md.
// Uses a fixed local test key; never accepts a production URL or credential.
import https from 'node:https';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { campaign } from '../src/content.js';

const origin = 'https://127.0.0.1:8791';
const secret = 'local-runtime-test-secret-never-use-in-production';
const now = Math.floor(Date.now() / 1000);
const payload = Buffer.from(JSON.stringify({ v: 1, kind: 'email', aud: origin, campaign: campaign.campaignId, iat: now, exp: now + 300, jti: 'runtime-check' })).toString('base64url');
const token = payload + '.' + createHmac('sha256', secret).update(payload).digest('base64url');

function get(path, cookie) {
  return new Promise((resolve, reject) => {
    // Only the fixed loopback emulator uses a self-signed certificate.
    const req = https.get(origin + path, { rejectUnauthorized: false, headers: cookie ? { Cookie: cookie } : {} }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('Local Pages request timed out')));
  });
}

for (const path of ['/newsletter', '/newsletter/', '/newsletter/index.html', '/%6eewsletter', '/newsletter/assets/bur-detail.svg']) {
  assert.equal((await get(path)).status, 403, path);
}
const page = await get('/newsletter?token=' + token);
assert.equal(page.status, 200);
assert.match(page.body, /id="campaign"/);
assert.equal(page.headers['referrer-policy'], 'no-referrer');
const cookie = page.headers['set-cookie'][0].split(';')[0];
const paths = new Set([...page.body.matchAll(/(?:src|href)="((?:\.\/assets\/|\/newsletter\/assets\/)[^"?#]+)"/g)].map((match) => new URL(match[1], origin + '/newsletter/').pathname));
const template = campaign.templates.find((item) => item.id === campaign.activeTemplateId);
paths.add(new URL(template.video.src, origin + '/newsletter/').pathname);
if (template.video.poster) paths.add(new URL(template.video.poster, origin + '/newsletter/').pathname);
for (const path of paths) {
  assert.equal((await get(path)).status, 403, `Unprotected asset ${path}`);
  assert.equal((await get(path, cookie)).status, 200, `Authorized asset ${path}`);
}
assert.equal((await get('/newsletter', cookie)).status, 403);
assert.equal((await get('/newsletter?token=' + token + 'x')).status, 403);
for (const path of ['/', '/shop']) {
  const app = await get(path);
  assert.equal(app.status, 200, path);
  assert.doesNotMatch(app.body, /id="campaign"/);
}
console.log(`PASS: real Pages runtime serves signed /newsletter and ${paths.size} protected assets; bare/encoded/forged URLs blocked; app routes still work.`);
