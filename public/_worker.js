import newsletterAccess from '../newsletter-landing/server/access.js';

const DEFAULT_ODOO_BASE = 'https://mrbur.odoo.com';
const DEFAULT_NEWSLETTER_DASHBOARD_ORIGIN = 'https://newsletter.snabbb.com';
const TICKETING_PATHS = new Set([
  '/api/ticketing/sso',
  '/ticketing/sso',
]);

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function jsonRpcResult(result) {
  return jsonResponse({
    jsonrpc: '2.0',
    id: null,
    result,
  });
}

function jsonRpcError(message, status) {
  return jsonResponse({
    jsonrpc: '2.0',
    id: null,
    error: {
      code: status,
      message,
    },
  }, status);
}

function getCookie(request, name) {
  const cookieHeader = request.headers.get('Cookie') || '';

  for (const part of cookieHeader.split(';')) {
    const [cookieName, ...valueParts] = part.trim().split('=');
    if (cookieName !== name) continue;

    try {
      return decodeURIComponent(valueParts.join('='));
    } catch {
      return null;
    }
  }

  return null;
}

function base64UrlEncode(value) {
  const bytes = typeof value === 'string'
    ? new TextEncoder().encode(value)
    : value;
  let binary = '';

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function signTicketingToken(payload, secret) {
  const header = base64UrlEncode(JSON.stringify({
    alg: 'HS256',
    typ: 'JWT',
  }));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${header}.${encodedPayload}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(signingInput),
  );

  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function handleTicketingSso(request, env) {
  if (request.method !== 'POST') {
    return jsonRpcError('Method not allowed.', 405);
  }

  if (!env.TICKETING_SSO_SECRET) {
    return jsonRpcError('Ticketing SSO is not configured.', 503);
  }

  // session_id is the authenticated Odoo session. mrbur_sso is a signed
  // identity token and must not be forwarded to Odoo as a session cookie.
  const sessionId = getCookie(request, 'session_id');
  if (!sessionId) {
    return jsonRpcError('Please sign in again.', 401);
  }

  try {
    const odooBase = String(env.ODOO_BASE || DEFAULT_ODOO_BASE).replace(/\/$/, '');
    const sessionResponse = await fetch(
      `${odooBase}/web/session/get_session_info`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Cookie: `session_id=${encodeURIComponent(sessionId)}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'call',
          params: {},
          id: Date.now(),
        }),
      },
    );
    const sessionData = await sessionResponse.json().catch(() => null);
    const session = sessionData?.result;

    if (
      !sessionResponse.ok ||
      sessionData?.error ||
      !session?.uid ||
      !session?.partner_id
    ) {
      return jsonRpcError('Unable to verify your Snabbb account.', 401);
    }

    const now = Math.floor(Date.now() / 1000);
    const token = await signTicketingToken({
      sub: String(session.uid),
      partner_id: session.partner_id,
      aud: 'snabbb-ticketing-portal',
      iat: now,
      exp: now + 60,
      jti: crypto.randomUUID(),
    }, env.TICKETING_SSO_SECRET);

    return jsonRpcResult({
      url: `${odooBase}/snabbb/ticketing/sso?token=${encodeURIComponent(token)}`,
    });
  } catch (error) {
    console.error('Ticketing SSO error:', error);
    return jsonRpcError('Ticketing sign-in is unavailable.', 502);
  }
}

async function serveAssets(request, env) {
  if (!env.ASSETS) {
    return fetch(request);
  }

  const response = await env.ASSETS.fetch(request);
  if (
    response.status !== 404 ||
    request.method !== 'GET' ||
    !(request.headers.get('Accept') || '').includes('text/html')
  ) {
    return response;
  }

  const indexUrl = new URL('/index.html', request.url);
  return env.ASSETS.fetch(new Request(indexUrl, request));
}

async function serveChunkedGameWasm(request, env, pathname) {
  if (!env.ASSETS || !['GET', 'HEAD'].includes(request.method)) {
    return null;
  }

  const partBuffers = [];
  for (let part = 0; ; part += 1) {
    const partUrl = new URL(`${pathname}.part${part}`, request.url);
    const response = await env.ASSETS.fetch(new Request(partUrl, {
      method: 'GET',
      headers: { Accept: 'application/wasm' },
    }));
    if (response.status === 404) break;
    if (!response.ok || !response.body) return response;
    partBuffers.push(await response.arrayBuffer());
  }

  if (partBuffers.length === 0) return null;

  const body = new Blob(partBuffers, { type: 'application/wasm' });

  return new Response(request.method === 'HEAD' ? null : body, {
    headers: {
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Length': String(body.size),
      'Content-Type': 'application/wasm',
    },
  });
}

function newsletterDashboardOrigin(env) {
  try {
    const origin = new URL(
      env.NEWSLETTER_DASHBOARD_ORIGIN || DEFAULT_NEWSLETTER_DASHBOARD_ORIGIN,
    ).origin;
    return origin.startsWith('https://') ? origin : '';
  } catch {
    return '';
  }
}

async function resolvePathRedirect(request, env, canonicalPath) {
  if (!['GET', 'HEAD'].includes(request.method)) return null;

  const path = canonicalPath.replace(/\/$/, '');
  if (!/^\/[a-z0-9-]{1,40}$/i.test(path)) return null;

  const origin = newsletterDashboardOrigin(env);
  if (!origin || origin === new URL(request.url).origin) return null;

  try {
    const lookupUrl = new URL('/api/public/redirect', origin);
    lookupUrl.searchParams.set('path', path);
    const response = await fetch(new Request(lookupUrl, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
    }));
    if (response.ok) {
      const destination = String((await response.json())?.destination || '');
      if (!(/^\/(?!\/)/.test(destination) || /^https:\/\//i.test(destination))) return null;

      return new Response(null, {
        status: 302,
        headers: {
          'Cache-Control': 'no-store',
          Location: destination,
        },
      });
    }

    // Every market created in the dashboard gets a short path automatically,
    // even when the admin has not added an explicit redirect entry.
    const country = path.slice(1).toLowerCase();
    const campaignUrl = new URL('/api/public/campaign', origin);
    campaignUrl.searchParams.set('country', country);
    const campaignResponse = await fetch(new Request(campaignUrl, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
    }));
    if (!campaignResponse.ok) return null;

    const campaign = await campaignResponse.json();
    const marketCode = String(campaign?.market?.path || campaign?.market?.countryCode || '').toLowerCase();
    const locale = String(campaign?.market?.defaultLocale || campaign?.market?.locale || '');
    if (marketCode !== country || !locale) return null;

    const destination = new URL('/landing/', request.url);
    destination.searchParams.set('country', country);
    destination.searchParams.set('locale', locale);

    return new Response(null, {
      status: 302,
      headers: {
        'Cache-Control': 'no-store',
        Location: `${destination.pathname}${destination.search}`,
      },
    });
  } catch (error) {
    console.error('Newsletter path redirect lookup failed:', error);
    return null;
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    // Asset storage can decode paths before lookup. Route their canonical form
    // through the gate too, so /%6eewsletter cannot bypass authentication.
    let canonicalPath = pathname;
    try {
      canonicalPath = new URL('https://route.invalid' + decodeURIComponent(pathname).replace(/\\/g, '/')).pathname.replace(/\/{2,}/g, '/');
    } catch {
      return new Response('Invalid path', { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }

    // Keep every newsletter path ahead of authentication/SPA asset fallbacks.
    if (canonicalPath === '/newsletter' || canonicalPath.startsWith('/newsletter/')) {
      return newsletterAccess.fetch(request, env);
    }

    if (TICKETING_PATHS.has(pathname)) {
      return handleTicketingSso(request, env);
    }

    if (pathname.startsWith('/games/') && pathname.endsWith('.wasm')) {
      const chunkedWasm = await serveChunkedGameWasm(request, env, pathname);
      if (chunkedWasm) return chunkedWasm;
    }

    const pathRedirect = await resolvePathRedirect(request, env, canonicalPath);
    if (pathRedirect) return pathRedirect;

    return serveAssets(request, env);
  },
};
