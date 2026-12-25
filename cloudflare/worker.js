const DEFAULT_BACKEND_URL = 'https://api.zamdey.com';

const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
];

function isAllowedOrigin(origin) {
  if (!origin) return false;
  try {
    const { protocol, hostname } = new URL(origin);
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return protocol === 'http:' || protocol === 'https:';
    }
    if (protocol !== 'https:') return false;
    return (
      hostname === 'zamdey.com' ||
      hostname.endsWith('.zamdey.com') ||
      hostname.endsWith('.pages.dev') ||
      hostname.endsWith('.workers.dev')
    );
  } catch {
    return false;
  }
}

function buildCorsHeaders(requestOrigin, env) {
  const configuredOrigins = (env?.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const allowed =
    isAllowedOrigin(requestOrigin) ||
    (requestOrigin && configuredOrigins.includes(requestOrigin));

  const headers = new Headers();
  if (allowed) {
    headers.set('Access-Control-Allow-Origin', requestOrigin);
    headers.set('Access-Control-Allow-Credentials', 'true');
  } else if (configuredOrigins.includes('*')) {
    headers.set('Access-Control-Allow-Origin', '*');
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
  headers.set(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, Accept, Origin, X-Requested-With, Cache-Control, Pragma'
  );
  headers.set('Access-Control-Max-Age', '86400');
  headers.set('Vary', 'Origin');
  return headers;
}

async function proxyApiRequest(request, env) {
  const requestOrigin = request.headers.get('Origin') || '';
  const corsHeaders = buildCorsHeaders(requestOrigin, env);

  if (request.method.toUpperCase() === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const backendOrigin = (env?.BACKEND_URL || DEFAULT_BACKEND_URL).replace(/\/+$/, '');
  const incomingUrl = new URL(request.url);
  const targetUrl = `${backendOrigin}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers(request.headers);
  for (const header of HOP_BY_HOP_HEADERS) {
    headers.delete(header);
  }

  headers.set('X-Forwarded-Host', incomingUrl.host);
  headers.set('X-Forwarded-Proto', incomingUrl.protocol.replace(':', ''));

  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) {
    headers.set('X-Real-IP', clientIp);
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';

  const response = await fetch(targetUrl, {
    method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: 'manual',
  });

  const isUploadsPath =
    incomingUrl.pathname.startsWith('/uploads/') || incomingUrl.pathname === '/uploads';
  const responseHeaders = new Headers(response.headers);
  if (!isUploadsPath) {
    responseHeaders.set('Cache-Control', 'no-store');
  }
  for (const [key, value] of corsHeaders.entries()) {
    responseHeaders.set(key, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (
      url.pathname.startsWith('/api/') ||
      url.pathname === '/api' ||
      url.pathname.startsWith('/uploads/') ||
      url.pathname === '/uploads'
    ) {
      return proxyApiRequest(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};
