// Mounted by the main Cloudflare Pages Worker before the app's SPA fallback.
const encoder = new TextEncoder();
const COOKIE = '__Host-newsletter_assets';
const MAX_AGE = 30 * 24 * 60 * 60;
const DEFAULT_DASHBOARD_ORIGIN = 'https://newsletter.snabbb.com';
const securityHeaders = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid encoding');
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

async function key(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function sign(claims, secret) {
  const payload = encode(encoder.encode(JSON.stringify(claims)));
  const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(payload));
  return `${payload}.${encode(new Uint8Array(signature))}`;
}

async function verify(token, env, kind, now) {
  try {
    if (!token || token.length > 2048) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, signature] = parts;
    if (!await crypto.subtle.verify('HMAC', await key(env.NEWSLETTER_LINK_SECRET), decode(signature), encoder.encode(payload))) return null;
    const claims = JSON.parse(new TextDecoder().decode(decode(payload)));
    if (claims.v !== 1 || claims.kind !== kind || claims.aud !== env.NEWSLETTER_ORIGIN ||
      claims.campaign !== env.NEWSLETTER_CAMPAIGN ||
      !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
      claims.iat > now + 60 || claims.exp <= now || claims.exp <= claims.iat ||
      claims.exp - claims.iat > MAX_AGE || typeof claims.jti !== 'string' || !claims.jti) return null;
    return claims;
  } catch {
    return null;
  }
}

function secured(response, extra = {}) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries({ ...securityHeaders, ...extra })) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function denied(status = 403) {
  const message = status === 503
    ? 'This newsletter is temporarily unavailable. Please try again later.'
    : 'Please open the link in your newsletter email. If it has expired, ask the sender for a new email.';
  return secured(new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Newsletter access</title><body><main><h1>Open your newsletter email</h1><p>${message}</p></main></body></html>`, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8' },
  }));
}

function assetCookie(request) {
  const matches = (request.headers.get('Cookie') || '').split(';').map((part) => part.trim()).filter((part) => part.startsWith(`${COOKIE}=`));
  return matches.length === 1 ? matches[0].slice(COOKIE.length + 1) : '';
}

function dashboardOrigin(env) {
  try {
    const origin = new URL(env.NEWSLETTER_DASHBOARD_ORIGIN || DEFAULT_DASHBOARD_ORIGIN).origin;
    return origin.startsWith('https://') ? origin : '';
  } catch {
    return '';
  }
}

async function dashboardResponse(request, env, pathname) {
  const origin = dashboardOrigin(env);
  if (!origin) return secured(new Response('Campaign service unavailable', { status: 503 }));
  const headers = new Headers({ Accept: request.headers.get('Accept') || '*/*' });
  const range = request.headers.get('Range');
  if (range) headers.set('Range', range);
  try {
    const response = await fetch(new Request(new URL(pathname, origin), {
      method: request.method,
      headers,
    }));
    return secured(response);
  } catch {
    return secured(new Response('Campaign service unavailable', { status: 502 }));
  }
}

async function publishedCampaignResponse(request, env) {
  const response = await dashboardResponse(request, env, '/api/newsletter/campaign');
  if (!response.ok) return response;
  try {
    const store = await response.json();
    const campaign = store?.published || store;
    if (!Array.isArray(campaign?.banners) || !campaign?.story?.media) throw new Error('Invalid campaign');
    return secured(new Response(JSON.stringify(campaign), {
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    }));
  } catch {
    return secured(new Response('Campaign service returned invalid data', { status: 502 }));
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const now = Math.floor(Date.now() / 1000);
    if (typeof env.NEWSLETTER_LINK_SECRET !== 'string' || encoder.encode(env.NEWSLETTER_LINK_SECRET).length < 32 ||
      !env.NEWSLETTER_CAMPAIGN || !env.NEWSLETTER_ORIGIN || !env.ASSETS ||
      !env.NEWSLETTER_ORIGIN.startsWith('https://') || url.origin !== env.NEWSLETTER_ORIGIN) return denied(503);
    if (!['GET', 'HEAD'].includes(request.method)) {
      return secured(new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } }));
    }
    if (['/newsletter', '/newsletter/', '/newsletter/index.html'].includes(url.pathname)) {
      // A cookie never unlocks the page itself: the bare URL remains blocked.
      const tokens = url.searchParams.getAll('token');
      const claims = tokens.length === 1 ? await verify(tokens[0], env, 'email', now) : null;
      if (!claims) return denied();
      const expiry = Math.min(claims.exp, now + 1800);
      const assetToken = await sign({ ...claims, kind: 'assets', iat: now, exp: expiry }, env.NEWSLETTER_LINK_SECRET);
      // Fetch the directory entry: Pages redirects /index.html to /, which
      // would otherwise lose the signed query string in the browser.
      const assetUrl = new URL('/newsletter/', url.origin);
      const response = await env.ASSETS.fetch(new Request(assetUrl, { method: request.method }));
      return secured(response, {
        'Set-Cookie': `${COOKIE}=${assetToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${expiry - now}`,
      });
    }
    if (url.pathname === '/newsletter/campaign.json') {
      if (!await verify(assetCookie(request), env, 'assets', now)) return denied();
      return publishedCampaignResponse(request, env);
    }
    const upload = /^\/newsletter\/uploads\/([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(url.pathname);
    if (upload) {
      if (!await verify(assetCookie(request), env, 'assets', now)) return denied();
      return dashboardResponse(request, env, `/uploads/${upload[1]}`);
    }
    if (/^\/newsletter\/assets\/[A-Za-z0-9_./-]+\.(?:js|css|png|jpg|jpeg|webp|svg|ico|mp4|webm|woff2?)$/.test(url.pathname)) {
      if (!await verify(assetCookie(request), env, 'assets', now)) return denied();
      // Do not forward bearer tokens, cookies, or arbitrary query parameters to storage.
      // Preserve byte-range requests because browsers require them for MP4 playback and seeking.
      const assetHeaders = new Headers();
      const range = request.headers.get('Range');
      if (range) assetHeaders.set('Range', range);
      const response = await env.ASSETS.fetch(new Request(new URL(url.pathname, url.origin), {
        method: request.method,
        headers: assetHeaders,
      }));
      // Pages' SPA fallback must not turn an asset URL into an HTML bypass.
      if ((response.headers.get('Content-Type') || '').includes('text/html')) {
        return secured(new Response('Not found', { status: 404 }));
      }
      return secured(response);
    }
    return denied();
  },
};
