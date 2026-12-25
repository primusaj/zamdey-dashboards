const DEFAULT_BACKEND_ORIGIN =
  (import.meta.env.VITE_BACKEND_URL || 'https://api.zamdey.com')
    .trim()
    .replace(/\/+$/, '');

const envApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const envSocketUrl = (import.meta.env.VITE_SOCKET_URL || '').trim().replace(/\/+$/, '');

const hostname =
  typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';

const isCloudflareProxyHost =
  Boolean(hostname) &&
  hostname !== 'api.zamdey.com' &&
  (hostname === 'zamdey.com' ||
    hostname === 'www.zamdey.com' ||
    hostname.endsWith('.zamdey.com') ||
    hostname.endsWith('.pages.dev') ||
    hostname.endsWith('.workers.dev'));

const isLocalViteDev =
  Boolean(import.meta.env.DEV) &&
  (hostname === 'localhost' || hostname === '127.0.0.1');

// On Cloudflare hosts (zamdey.com, *.pages.dev, *.workers.dev) and local Vite dev,
// proxy REST through /api. Everywhere else (including AI Studio ais-dev/ais-pre *.run.app),
// talk directly to api.zamdey.com so the AI Studio frontend proxy does not intercept /api/* with a 302 redirect.
const useSameOriginApiProxy = !envApiUrl && (isCloudflareProxyHost || isLocalViteDev);

export const API_URL =
  envApiUrl || (useSameOriginApiProxy ? '/api' : `${DEFAULT_BACKEND_ORIGIN}/api`);

const derivedBaseUrl =
  envApiUrl && envApiUrl !== '/api' && !envApiUrl.startsWith('/')
    ? envApiUrl.replace(/\/api\/?$/, '')
    : DEFAULT_BACKEND_ORIGIN;

export const BASE_URL = envSocketUrl || derivedBaseUrl;

export const SESSION_EXPIRED_EVENT = 'zamdey:session_expired';
export const ROLE_MISMATCH_EVENT = 'zamdey:role_mismatch';

export function notifySessionExpired() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
}

export function notifyRoleMismatch(expectedRole = null, actualRole = null) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ROLE_MISMATCH_EVENT, {
        detail: { expectedRole, actualRole },
      })
    );
  }
}

export function normalizeAppRole(rawRole) {
  const raw = String(rawRole || '').trim().toUpperCase();
  if (raw === 'RESTAURANT' || raw === 'VENDOR') return 'vendor';
  if (raw === 'RIDER') return 'rider';
  if (raw === 'ADMIN') return 'admin';
  return null;
}

export function isRoleMismatchMessage(message) {
  if (!message || typeof message !== 'string') return false;
  return /requires one of\s*\[.*\]\s*,?\s*but got\s*\[.*\]/i.test(message);
}

// Client-side helper to detect stale localStorage role vs JWT role (not a security boundary)
export function extractRoleFromToken(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    const raw = payload?.role || payload?.user?.role || null;
    return raw ? String(raw).trim().toUpperCase() : null;
  } catch {
    return null;
  }
}

export const DEFAULT_ZONES = [
  { id: 'zone-douala-1', name: 'Douala - Akwa / Bonanjo', base_price: 1000, is_active: true, status: 'Active', risk: 'Low', _isFallback: true },
  { id: 'zone-douala-2', name: 'Douala - Bonamoussadi / Makepe', base_price: 1200, is_active: true, status: 'Active', risk: 'Low', _isFallback: true },
  { id: 'zone-douala-3', name: 'Douala - Bonaberi', base_price: 1500, is_active: true, status: 'Active', risk: 'Low', _isFallback: true },
  { id: 'zone-yaounde-1', name: 'Yaoundé - Bastos / Centre', base_price: 1000, is_active: true, status: 'Active', risk: 'Low', _isFallback: true },
  { id: 'zone-yaounde-2', name: 'Yaoundé - Omnisports / Essos', base_price: 1200, is_active: true, status: 'Active', risk: 'Low', _isFallback: true },
  { id: 'zone-buea-1', name: 'Buea - Molyko / Clerks Quarter', base_price: 800, is_active: true, status: 'Active', risk: 'Low', _isFallback: true },
  { id: 'zone-bamenda-1', name: 'Bamenda - Commercial Avenue', base_price: 1000, is_active: true, status: 'Active', risk: 'Low', _isFallback: true },
];

export function hasRealZones(zones) {
  return Array.isArray(zones) && zones.length > 0 && zones.some((z) => z?.id && !z._isFallback && !String(z.id).startsWith('zone-'));
}

export async function fetchLiveZones() {
  try {
    const controller = new AbortController();
    // Allow sufficient time for Render cold start (~15-20s)
    const timeoutId = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(`${API_URL}/zones`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data;
      }
    }
  } catch {
    // Graceful fallback without throwing
  }
  return null;
}

export async function fetchSafeZones() {
  const live = await fetchLiveZones();
  return live || DEFAULT_ZONES;
}

export const PLATFORM_SETTINGS_STORAGE_KEY = 'zamdey_platform_settings';
export const PLATFORM_SETTINGS_CHANNEL = 'zamdey_platform_settings';
export const PLATFORM_SETTINGS_EVENT = 'zamdey:platform_settings_updated';

export function formatWhatsAppDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('6')) {
    return `237${digits}`;
  }
  return digits;
}

export function getWhatsAppHref(value) {
  const clean = formatWhatsAppDigits(value);
  return clean ? `https://wa.me/${clean}` : '#';
}

export function normalizePlatformSettings(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw.settings || raw.contacts || raw;
  const support_phone = source.support_phone || source.phone || '';
  const support_whatsapp = source.support_whatsapp || source.whatsapp || '';
  if (!support_phone && !support_whatsapp) return null;
  return {
    id: source.id || raw.id || null,
    support_phone: String(support_phone).trim(),
    support_whatsapp: formatWhatsAppDigits(support_whatsapp) || String(support_whatsapp).trim(),
    updated_at: source.updated_at || new Date().toISOString(),
  };
}

export function getCachedPlatformSettings() {
  try {
    const raw = localStorage.getItem(PLATFORM_SETTINGS_STORAGE_KEY);
    return raw ? normalizePlatformSettings(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function broadcastPlatformSettings(settings) {
  const normalized = normalizePlatformSettings(settings);
  if (!normalized) return null;
  try {
    localStorage.setItem(PLATFORM_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(PLATFORM_SETTINGS_CHANNEL);
      channel.postMessage(normalized);
      channel.close();
    }
  } catch {
    // BroadcastChannel unavailable
  }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(PLATFORM_SETTINGS_EVENT, { detail: normalized }));
    }
  } catch {
    // Ignore custom event dispatch errors
  }
  return normalized;
}

export async function fetchPlatformSettings(token, isAdmin = false) {
  const endpoints = isAdmin && token
    ? [`${API_URL}/admin/settings`, `${API_URL}/auth/support`]
    : [`${API_URL}/auth/support`];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const headers = url.includes('/admin/settings') && token
        ? { Authorization: `Bearer ${token}` }
        : undefined;
      const res = await fetch(url, { headers, cache: 'no-store', signal: controller.signal });
      if (!res.ok) continue;
      const json = await res.json();
      const normalized = normalizePlatformSettings(json);
      if (normalized) {
        try {
          localStorage.setItem(PLATFORM_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // Ignore storage error
        }
        return normalized;
      }
    } catch {
      // Try next endpoint
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return getCachedPlatformSettings();
}

const TECHNICAL_ERROR_PATTERNS = [
  /prisma/i,
  /\binvocation\b/i,
  /does not exist/i,
  /\bcolumn\b.*\b(table|database|relation)\b/i,
  /\b(postgres|postgresql|mysql|sqlite|sequelize|typeorm|mongoose)\b/i,
  /\b(select|insert|update|delete|alter)\s+.*\bfrom\b/i,
  /\bP20\d{2}\b/,
  /\b(econnrefused|etimedout|enotfound|econnreset)\b/i,
  /\b(typeerror|syntaxerror|referenceerror|rangeerror)\b/i,
  /cannot read propert/i,
  /unexpected token/i,
  /<!doctype|<html/i,
  /\n\s*at\s+/i,
  /internal server error/i,
];

export function isTechnicalErrorMessage(message) {
  if (!message || typeof message !== 'string') return false;
  const trimmed = message.trim();
  if (!trimmed) return false;
  if (TECHNICAL_ERROR_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return true;
  }
  if (trimmed.length > 220 && /[`{}[\]();]/.test(trimmed)) {
    return true;
  }
  return false;
}

export function getFriendlyErrorMessage(
  rawMessage,
  fallbackMessage = 'Something went wrong. Please try again shortly.',
  statusCode = null
) {
  const msg = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  if (!msg || isTechnicalErrorMessage(msg)) {
    return fallbackMessage;
  }
  if (typeof statusCode === 'number' && statusCode >= 500) {
    return fallbackMessage;
  }
  return msg;
}
