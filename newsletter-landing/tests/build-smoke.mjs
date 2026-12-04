// Run after Vite build: verifies the real deployable Worker and emitted assets.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import sourceWorker from '../../public/_worker.js';
import { campaign } from '../src/content.js';

const integrated = process.argv.includes('--integrated');
const dist = new URL(integrated ? '../../dist/' : '../dist/', import.meta.url);
const worker = integrated ? (await import(new URL('_worker.js', dist))).default : sourceWorker;
const routes = JSON.parse(readFileSync(integrated ? new URL('_routes.json', dist) : new URL('../../public/_routes.json', import.meta.url), 'utf8'));
assert.deepEqual(routes, { version: 1, include: ['/*'], exclude: [] });
const origin = 'https://newsletter.example.test';
const secret = 'build-smoke-test-only-secret-1234567890';
const now = Math.floor(Date.now() / 1000);
const payload = Buffer.from(JSON.stringify({ v: 1, kind: 'email', aud: origin, campaign: campaign.campaignId, iat: now, exp: now + 3600, jti: 'build-check' })).toString('base64url');
const token = payload + '.' + createHmac('sha256', secret).update(payload).digest('base64url');
const env = {
  NEWSLETTER_ORIGIN: origin, NEWSLETTER_LINK_SECRET: secret, NEWSLETTER_CAMPAIGN: campaign.campaignId,
  ASSETS: { fetch: async (request) => {
    const path = new URL(request.url).pathname;
    // Mimic Pages' canonical HTML redirect; protected entry must request /.
    if (path === '/newsletter/index.html') return new Response(null, { status: 308, headers: { Location: '/newsletter/' } });
    const relative = path === '/newsletter/' ? '/newsletter/index.html' : path === '/' ? '/index.html' : path;
    const file = new URL(integrated ? relative.slice(1) : relative.replace(/^\/newsletter\//, ''), dist);
    try {
      const bytes = readFileSync(file);
      return new Response(bytes, { headers: { 'Content-Type': path === '/newsletter/' ? 'text/html' : 'application/octet-stream' } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  } },
};
assert.equal((await worker.fetch(new Request(origin + '/newsletter'), env)).status, 403);
const page = await worker.fetch(new Request(origin + '/newsletter?token=' + token), env);
assert.equal(page.status, 200);
const html = await page.text();
assert.match(html, /id="campaign"/);
const cookie = page.headers.get('Set-Cookie').split(';')[0];
assert.match(html, /<base href="\/newsletter\/"/);
const paths = new Set([...html.matchAll(/(?:src|href)="((?:\.\/assets\/|\/newsletter\/assets\/)[^"?#]+)"/g)].map((match) => match[1]));
const template = campaign.templates.find((item) => item.id === campaign.activeTemplateId);
paths.add(template.video.src);
if (template.video.poster) paths.add(template.video.poster);
assert.ok(paths.size >= 4);
for (const path of paths) {
  const url = new URL(path, origin + '/newsletter/');
  assert.equal((await worker.fetch(new Request(url), env)).status, 403, `Public asset: ${path}`);
  const response = await worker.fetch(new Request(url, { headers: { Cookie: cookie } }), env);
  assert.equal(response.status, 200, `Missing protected asset: ${path}`);
}
assert.equal((await worker.fetch(new Request(origin + '/newsletter', { headers: { Cookie: cookie } }), env)).status, 403);
if (integrated) {
  const app = await worker.fetch(new Request(origin), env);
  assert.equal(app.status, 200);
  assert.doesNotMatch(await app.text(), /id="campaign"/);
}
console.log(`Protected build verified: page and ${paths.size} assets; plain URL stays blocked.`);
