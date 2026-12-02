import newsletterAccess from '../newsletter-landing/server/access.js';

const DEFAULT_ODOO_BASE = 'https://mrbur.odoo.com';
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

// ---------------------------------------------------------------------------
// Preview deployments only: send the page's Odoo calls to another Odoo (e.g. staging-2).
// Turned on by the PREVIEW_ODOO_PROXY variable (the Odoo base URL) in the Pages *Preview*
// environment. It is not set in Production, so production behaves exactly as before.
// Mirrors the proxy `npm run dev` uses (vite.config.ts): /api/web/* loses its /api prefix,
// /api/web/reset_password goes to /mrbur/..., other /api/*, /web/* and /odoo/* pass as they are.
// ---------------------------------------------------------------------------
function previewOdooPath(pathname) {
  if (pathname.startsWith('/api/web/reset_password')) return pathname.replace(/^\/api\/web/, '/mrbur');
  if (pathname.startsWith('/api/web/')) return pathname.replace(/^\/api/, '');
  if (pathname.startsWith('/api/') || pathname.startsWith('/web/') || pathname.startsWith('/odoo/')) return pathname;
  return null;
}

async function proxyToPreviewOdoo(request, base, odooPath) {
  const incoming = new URL(request.url);
  const target = new URL(odooPath + incoming.search, base);
  const headers = new Headers(request.headers);
  headers.delete('Host');
  headers.set('Origin', target.origin);
  headers.delete('Referer');
  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    redirect: 'manual',
  });
  const out = new Headers(upstream.headers);
  out.delete('Set-Cookie');
  // Odoo's session cookie must belong to this preview host, not to Odoo's.
  const cookies = upstream.headers.getSetCookie ? upstream.headers.getSetCookie() : [];
  for (const cookie of cookies) {
    out.append('Set-Cookie', cookie.replace(/;\s*Domain=[^;]*/i, ''));
  }
  out.set('Cache-Control', 'no-store');
  return new Response(upstream.body, { status: upstream.status, headers: out });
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

    if (env.PREVIEW_ODOO_PROXY) {
      const odooPath = previewOdooPath(pathname);
      if (odooPath) return proxyToPreviewOdoo(request, env.PREVIEW_ODOO_PROXY, odooPath);
    }

    if (TICKETING_PATHS.has(pathname)) {
      return handleTicketingSso(request, env);
    }

    if (pathname.startsWith('/games/') && pathname.endsWith('.wasm')) {
      const chunkedWasm = await serveChunkedGameWasm(request, env, pathname);
      if (chunkedWasm) return chunkedWasm;
    }

    return serveAssets(request, env);
  },
};
