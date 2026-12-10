import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import worker from '../../public/_worker.js';
import { campaign } from '../src/content.js';

const origin = 'https://newsletter.example.test';
const secret = 'test-only-secret-never-use-in-production-123456';
const now = Math.floor(Date.now() / 1000);
const claims = { v: 1, kind: 'email', aud: origin, campaign: campaign.campaignId, iat: now, exp: now + 3600, jti: 'unique-message' };
function token(overrides = {}, signingSecret = secret) {
  const payload = Buffer.from(JSON.stringify({ ...claims, ...overrides })).toString('base64url');
  return `${payload}.${createHmac('sha256', signingSecret).update(payload).digest('base64url')}`;
}
function setup(overrides = {}) {
  const fetched = [];
  return {
    fetched,
    env: {
      NEWSLETTER_ORIGIN: origin, NEWSLETTER_CAMPAIGN: campaign.campaignId, NEWSLETTER_LINK_SECRET: secret,
      NEWSLETTER_DASHBOARD_ORIGIN: 'https://dashboard.example.test',
      ASSETS: { fetch: async (request) => {
        fetched.push(request);
        const path = new URL(request.url).pathname;
        return new Response(path === '/newsletter/' ? '<h1>Private newsletter</h1>' : 'private asset', {
          headers: { 'Content-Type': path === '/newsletter/' ? 'text/html' : 'application/javascript', 'Cache-Control': 'public, max-age=86400' },
        });
      } },
      ...overrides,
    },
  };
}
const request = (path, options) => new Request(origin + '/newsletter' + path, options);

test('plain page, alternate paths, source, and assets are blocked before storage is read', async () => {
  const { env, fetched } = setup();
  for (const path of ['/', '/index.html', '/anything', '/src/content.js', '/assets/image.png', '/_worker.js', '/?utm_source=newsletter']) {
    const response = await worker.fetch(request(path), env);
    assert.equal(response.status, 403, path);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
  assert.equal(fetched.length, 0);
});

test('forged referrer is not authentication', async () => {
  assert.equal((await worker.fetch(request('/', { headers: { Referer: 'https://mail.google.com/' } }), setup().env)).status, 403);
});

test('invalid signatures, expiry, audience, campaign, type and time bounds fail closed', async () => {
  const invalid = [
    'garbage', token({}, 'wrong-key'), token({ exp: now - 1 }), token({ aud: 'https://other.test' }),
    token({ campaign: 'another-campaign' }), token({ kind: 'assets' }), token({ v: 2 }),
    token({ iat: now + 120 }), token({ exp: now + 2592001 }), token({ exp: 'tomorrow' }), token({ jti: '' }),
  ];
  const { env, fetched } = setup();
  for (const value of invalid) assert.equal((await worker.fetch(request(`/?token=${value}`), env)).status, 403);
  assert.equal(fetched.length, 0);
});

test('duplicate tokens are rejected', async () => {
  assert.equal((await worker.fetch(request(`/?token=${token()}&token=${token()}`), setup().env)).status, 403);
});

test('valid link serves the page, strips credentials upstream, and protects assets with an HTTP-only cookie', async () => {
  const { env, fetched } = setup();
  const response = await worker.fetch(request(`/?token=${token()}&utm_source=odoo`), env);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Private newsletter/);
  const setCookie = response.headers.get('Set-Cookie');
  for (const attr of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(setCookie.includes(attr));
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal(fetched[0].url, origin + '/newsletter/');
  const cookie = setCookie.split(';')[0];
  const asset = await worker.fetch(request('/assets/app.js?token=do-not-forward', { headers: { Cookie: cookie } }), env);
  assert.equal(asset.status, 200);
  assert.equal(fetched[1].url, origin + '/newsletter/assets/app.js');
  assert.equal(fetched[1].headers.get('Cookie'), null);
  assert.match(asset.headers.get('Cache-Control'), /no-store/);
  const video = await worker.fetch(request('/assets/preview.mp4?token=do-not-forward', {
    headers: { Cookie: cookie, Range: 'bytes=0-1023' },
  }), env);
  assert.equal(video.status, 200);
  assert.equal(fetched[2].url, origin + '/newsletter/assets/preview.mp4');
  assert.equal(fetched[2].headers.get('Range'), 'bytes=0-1023');
  assert.equal(fetched[2].headers.get('Cookie'), null);
  // Previously visiting an email link never enables a manually typed bare URL.
  assert.equal((await worker.fetch(request('/', { headers: { Cookie: cookie } }), env)).status, 403);
  assert.equal((await worker.fetch(request('/index.html', { headers: { Cookie: cookie } }), env)).status, 403);
});

test('published campaign and uploaded media require the asset cookie', async () => {
  const dashboardRequests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (request) => {
    dashboardRequests.push(request);
    const path = new URL(request.url).pathname;
    if (path === '/api/newsletter/campaign') return Response.json({ published: { banners: [], story: { media: { type: 'image', src: './assets/30-day-terms.png' } } } });
    return new Response('uploaded image', { headers: { 'Content-Type': 'image/png' } });
  };
  try {
    const { env } = setup();
    assert.equal((await worker.fetch(request('/campaign.json'), env)).status, 403);
    assert.equal((await worker.fetch(request('/uploads/new-banner.png'), env)).status, 403);
    const cookie = `__Host-newsletter_assets=${token({ kind: 'assets' })}`;
    const campaignResponse = await worker.fetch(request('/campaign.json?ignored=1', { headers: { Cookie: cookie } }), env);
    assert.equal(campaignResponse.status, 200);
    assert.deepEqual(await campaignResponse.json(), { banners: [], story: { media: { type: 'image', src: './assets/30-day-terms.png' } } });
    const imageResponse = await worker.fetch(request('/uploads/new-banner.png?ignored=1', { headers: { Cookie: cookie, Range: 'bytes=0-10' } }), env);
    assert.equal(imageResponse.status, 200);
    assert.equal(await imageResponse.text(), 'uploaded image');
    assert.equal(dashboardRequests[0].url, 'https://dashboard.example.test/api/newsletter/campaign');
    assert.equal(dashboardRequests[0].headers.get('Cookie'), null);
    assert.equal(dashboardRequests[1].url, 'https://dashboard.example.test/uploads/new-banner.png');
    assert.equal(dashboardRequests[1].headers.get('Range'), 'bytes=0-10');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('dashboard origin defaults to the deployed Snabbb newsletter service', async () => {
  const dashboardRequests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (request) => {
    dashboardRequests.push(request);
    return Response.json({ published: { banners: [], story: { media: { type: 'image', src: './assets/30-day-terms.png' } } } });
  };
  try {
    const { env } = setup({ NEWSLETTER_DASHBOARD_ORIGIN: undefined });
    const cookie = `__Host-newsletter_assets=${token({ kind: 'assets' })}`;
    assert.equal((await worker.fetch(request('/campaign.json', { headers: { Cookie: cookie } }), env)).status, 200);
    assert.equal(dashboardRequests[0].url, 'https://newsletter.snabbb.com/api/newsletter/campaign');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('email token cannot impersonate an asset cookie; expired asset cookies fail', async () => {
  for (const value of [token(), token({ kind: 'assets', exp: now - 1 })]) {
    const response = await worker.fetch(request('/assets/app.js', { headers: { Cookie: `__Host-newsletter_assets=${value}` } }), setup().env);
    assert.equal(response.status, 403);
  }
});

test('asset SPA fallback cannot expose the document', async () => {
  const { env } = setup({ ASSETS: { fetch: async () => new Response('private page', { headers: { 'Content-Type': 'text/html' } }) } });
  const response = await worker.fetch(request('/assets/nonexistent.js', { headers: { Cookie: `__Host-newsletter_assets=${token({ kind: 'assets' })}` } }), env);
  assert.equal(response.status, 404);
  assert.doesNotMatch(await response.text(), /private page/);
});

test('missing configuration, wrong origin, and weak secrets do not expose assets', async () => {
  for (const override of [{ NEWSLETTER_LINK_SECRET: '' }, { NEWSLETTER_LINK_SECRET: 'short' }, { NEWSLETTER_ORIGIN: '' }, { NEWSLETTER_CAMPAIGN: '' }, { ASSETS: undefined }, { NEWSLETTER_ORIGIN: 'https://other.test' }]) {
    const { env, fetched } = setup(override);
    assert.equal((await worker.fetch(request(`/?token=${token()}`), env)).status, 503);
    assert.equal(fetched.length, 0);
  }
});

test('POST is rejected and link scanners do not consume valid email links', async () => {
  const { env } = setup();
  const path = `/?token=${token()}`;
  assert.equal((await worker.fetch(request(path, { method: 'POST' }), env)).status, 405);
  for (const method of ['HEAD', 'GET', 'GET']) assert.equal((await worker.fetch(request(path, { method }), env)).status, 200);
});

test('the exact Python issuer used by Odoo produces a link accepted by Cloudflare', async () => {
  const modulePath = new URL('../odoo-addons/snabbb_newsletter_access/models/link_tokens.py', import.meta.url);
  const python = spawnSync('python', ['-c',
    'import importlib.util,sys; s=importlib.util.spec_from_file_location("tokens",sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.issue_link(sys.argv[2],sys.argv[3],sys.argv[4],"reader@example.test"))',
    decodeURIComponent(modulePath.pathname.replace(/^\/([A-Za-z]:)/, '$1')), origin, secret, campaign.campaignId,
  ], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.equal(python.status, 0, python.stderr);
  const response = await worker.fetch(new Request(python.stdout.trim()), setup().env);
  assert.equal(response.status, 200);
});

test('every deployed path must run the access Worker', () => {
  const routes = JSON.parse(readFileSync(new URL('../../public/_routes.json', import.meta.url)));
  assert.deepEqual(routes.include, ['/*']);
  assert.deepEqual(routes.exclude, []);
});

test('main app routes still use existing assets; /newsletter needs a link with or without a slash', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('Not found', { status: 404 });
  const { env, fetched } = setup();
  try {
    for (const path of ['/', '/index.html', '/shop', '/assets/app.js']) {
      assert.equal((await worker.fetch(new Request(origin + path), env)).status, 200);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(fetched.length, 4);
  for (const path of ['/newsletter', '/newsletter/', '/newsletter/index.html']) {
    assert.equal((await worker.fetch(new Request(origin + path), env)).status, 403);
    assert.equal((await worker.fetch(new Request(origin + path + '?token=' + token()), env)).status, 200);
  }
});

test('dashboard-managed paths redirect on the app domain without overriding protected routes', async () => {
  const dashboardRequests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (request) => {
    dashboardRequests.push(request);
    const url = new URL(request.url);
    if (url.pathname === '/api/public/redirect') {
      return url.searchParams.get('path')?.toLowerCase() === '/my'
        ? Response.json({ destination: 'https://example.com/malaysia' })
        : new Response('Not found', { status: 404 });
    }
    if (url.pathname === '/api/public/campaign' && url.searchParams.get('country') === 'sg') {
      return Response.json({
        market: { path: 'sg', countryCode: 'SG', defaultLocale: 'en-SG' },
      });
    }
    return new Response('Not found', { status: 404 });
  };
  try {
    const { env } = setup();
    const redirect = await worker.fetch(new Request(origin + '/MY?utm_source=test'), env);
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('Location'), 'https://example.com/malaysia');
    assert.equal(redirect.headers.get('Cache-Control'), 'no-store');
    assert.equal(dashboardRequests[0].url, 'https://dashboard.example.test/api/public/redirect?path=%2FMY');

    const automatic = await worker.fetch(new Request(origin + '/SG'), env);
    assert.equal(automatic.status, 302);
    assert.equal(automatic.headers.get('Location'), '/landing/?country=sg&locale=en-SG');

    const missing = await worker.fetch(new Request(origin + '/unknown'), env);
    assert.equal(missing.status, 200);
    assert.equal((await worker.fetch(new Request(origin + '/newsletter'), env)).status, 403);
    assert.deepEqual(dashboardRequests.map((request) => request.url), [
      'https://dashboard.example.test/api/public/redirect?path=%2FMY',
      'https://dashboard.example.test/api/public/redirect?path=%2FSG',
      'https://dashboard.example.test/api/public/campaign?country=sg',
      'https://dashboard.example.test/api/public/redirect?path=%2Funknown',
      'https://dashboard.example.test/api/public/campaign?country=unknown',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('encoded and noncanonical newsletter paths cannot bypass the route guard', async () => {
  const { env, fetched } = setup();
  for (const path of ['/%6eewsletter', '/%6eewsletter/assets/app.js', '//newsletter', '/foo%2f..%2fnewsletter', '/newsletter%2findex.html', '/newsletter%5cindex.html']) {
    const response = await worker.fetch(new Request(origin + path), env);
    assert.equal(response.status, 403, path);
  }
  assert.equal(fetched.length, 0);
});
