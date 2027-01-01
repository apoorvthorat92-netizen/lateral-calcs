interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  AUTH_USER?: string;
  AUTH_PASS?: string;
  SESSION_SECRET?: string;
}

const COOKIE_NAME = 'lc_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return toHex(digest);
}

async function safeEqual(a: string, b: string): Promise<boolean> {
  // Compare fixed-length SHA-256 digests to avoid leaking input length or prefix timing.
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i += 1) {
    diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSign(message: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return toHex(sig);
}

function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

async function verifySessionCookie(token: string | null, secret: string): Promise<boolean> {
  if (!token) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!/^\d+$/.test(expStr) || !/^[0-9a-f]{64}$/.test(sig)) return false;

  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;

  const expected = await hmacSign(expStr, secret);
  return safeEqual(sig, expected);
}

async function createSessionCookie(secret: string): Promise<string> {
  const expStr = String(Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS);
  const sig = await hmacSign(expStr, secret);
  return `${COOKIE_NAME}=${expStr}.${sig}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}`;
}

function clearSessionCookie(): string {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderLoginPage(errorMessage?: string): Response {
  const errorBlock = errorMessage
    ? `<div class="err" role="alert">${escapeHtml(errorMessage)}</div>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sign In — Lateral Calcs</title>
  <meta name="description" content="Traditional wood-frame lateral calculations &amp; multi-page PDF reports." />
  <meta name="theme-color" content="#0f172a" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: #f8f7f4;
      background-image:
        linear-gradient(to right, rgba(15, 23, 42, 0.03) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(15, 23, 42, 0.03) 1px, transparent 1px);
      background-size: 24px 24px;
      color: #0f172a;
    }
    .card {
      width: 100%;
      max-width: 410px;
      background: #ffffff;
      border: 1px solid #e2e0da;
      border-radius: 14px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
      overflow: hidden;
    }
    .head {
      padding: 24px 26px 20px;
      background: #0f172a;
      color: #f8fafc;
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .logo {
      width: 38px;
      height: 38px;
      border-radius: 9px;
      background: rgba(56, 189, 248, 0.14);
      border: 1px solid rgba(56, 189, 248, 0.35);
      color: #7dd3fc;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .title {
      margin: 0;
      font-size: 1.12rem;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: #ffffff;
    }
    .sub {
      margin: 2px 0 0;
      font-size: 0.82rem;
      color: #94a3b8;
    }
    form {
      padding: 24px 26px 26px;
      display: flex;
      flex-direction: column;
      gap: 15px;
    }
    label {
      display: block;
      font-size: 0.78rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #475569;
      margin-bottom: 6px;
    }
    input[type="text"],
    input[type="password"] {
      width: 100%;
      padding: 11px 13px;
      font-size: 0.95rem;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #ffffff;
      color: #0f172a;
      outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    input:focus {
      border-color: #0f172a;
      box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.12);
    }
    button {
      margin-top: 4px;
      padding: 12px 16px;
      font-size: 0.94rem;
      font-weight: 600;
      border: none;
      border-radius: 8px;
      background: #0f172a;
      color: #ffffff;
      cursor: pointer;
      transition: background 0.15s;
    }
    button:hover { background: #1e293b; }
    .err {
      padding: 10px 12px;
      font-size: 0.84rem;
      font-weight: 600;
      color: #b42318;
      background: #fef3f2;
      border: 1px solid #fecdca;
      border-radius: 8px;
    }
    .foot {
      padding: 0 26px 22px;
      font-size: 0.78rem;
      color: #64748b;
      text-align: center;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="head">
      <div class="logo" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 20h18M5 20V8l7-4 7 4v12M5 12h14M9 12l6 8M15 12l-6 8" />
        </svg>
      </div>
      <div>
        <h1 class="title">Lateral Calcs</h1>
        <p class="sub">Sign in to access this workspace.</p>
      </div>
    </div>
    <form method="POST" action="/login" autocomplete="on">
      ${errorBlock}
      <div>
        <label for="username">User ID</label>
        <input id="username" name="username" type="text" autocomplete="username" required autofocus />
      </div>
      <div>
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required />
      </div>
      <button type="submit">Sign In</button>
    </form>
    <div class="foot">Protected workspace · Authorized users only</div>
  </main>
</body>
</html>`;

  return new Response(html, {
    status: errorMessage ? 401 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function redirect(location: string, setCookie?: string): Response {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store',
  });
  if (setCookie) {
    headers.set('Set-Cookie', setCookie);
  }
  return new Response(null, { status: 303, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const authUser = env.AUTH_USER?.trim();
    const authPass = env.AUTH_PASS;
    const sessionSecret = env.SESSION_SECRET;

    // Fail closed if secrets haven't been configured yet.
    if (!authUser || !authPass || !sessionSecret) {
      return new Response(
        'Authentication secrets (AUTH_USER, AUTH_PASS, SESSION_SECRET) are not configured on this Worker.',
        {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      );
    }

    const url = new URL(request.url);
    const { pathname } = url;

    const isPublicBrandAsset =
      (request.method === 'GET' || request.method === 'HEAD') &&
      (pathname === '/favicon.svg' ||
        pathname === '/apple-touch-icon.png' ||
        pathname === '/og-image.png');
    if (isPublicBrandAsset) {
      const brandRes = await env.ASSETS.fetch(request);
      const headers = new Headers(brandRes.headers);
      headers.set('Cache-Control', 'public, max-age=86400');
      headers.set('X-Content-Type-Options', 'nosniff');
      return new Response(brandRes.body, {
        status: brandRes.status,
        statusText: brandRes.statusText,
        headers,
      });
    }

    if (pathname === '/logout') {
      return redirect('/login', clearSessionCookie());
    }

    if (pathname === '/login') {
      if (request.method === 'POST') {
        const contentType = request.headers.get('Content-Type') ?? '';
        let username = '';
        let password = '';

        if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
          const form = await request.formData();
          username = String(form.get('username') ?? '').trim();
          password = String(form.get('password') ?? '');
        } else if (contentType.includes('application/json')) {
          try {
            const body = (await request.json()) as { username?: unknown; password?: unknown };
            username = String(body.username ?? '').trim();
            password = String(body.password ?? '');
          } catch {
            return renderLoginPage('Invalid request body.');
          }
        }

        const [userOk, passOk] = await Promise.all([
          safeEqual(username, authUser),
          safeEqual(password, authPass),
        ]);

        if (userOk && passOk) {
          const cookie = await createSessionCookie(sessionSecret);
          return redirect('/', cookie);
        }

        return renderLoginPage('Invalid User ID or password.');
      }

      const token = getCookie(request, COOKIE_NAME);
      if (await verifySessionCookie(token, sessionSecret)) {
        return redirect('/');
      }
      return renderLoginPage();
    }

    // Gate every static asset and route behind a verified session cookie.
    const token = getCookie(request, COOKIE_NAME);
    const authenticated = await verifySessionCookie(token, sessionSecret);

    if (!authenticated) {
      const accept = request.headers.get('Accept') ?? '';
      if (pathname === '/' || accept.includes('text/html')) {
        return redirect('/login');
      }
      return new Response('Unauthorized', {
        status: 401,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    const contentType = headers.get('Content-Type') ?? '';
    if (contentType.includes('text/html')) {
      headers.set('Cache-Control', 'private, no-store');
    }
    headers.set('X-Content-Type-Options', 'nosniff');

    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};
