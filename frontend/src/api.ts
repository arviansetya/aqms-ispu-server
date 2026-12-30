import {
  AQMSRecord,
  OverviewStats,
  Paginated,
  RequestLog,
  Settings,
  StationSummary,
  TokenRecord,
} from './types';

const TOKEN_KEY = 'mock_ispu_admin_token';

export function getAdminToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAdminToken(tok: string) {
  try {
    if (tok) localStorage.setItem(TOKEN_KEY, tok);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function withToken(url: string): string {
  const tok = getAdminToken();
  if (!tok) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(tok)}`;
}

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const tok = getAdminToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };
  if (tok) {
    headers['Authorization'] = `Bearer ${tok}`;
  }
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 && url.startsWith('/admin/api/')) {
    window.dispatchEvent(new Event('mock-ispu-unauthorized'));
  }
  if (!res.ok) {
    const txt = await res.text();
    let msg = txt || `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(txt);
      if (parsed.message) msg = parsed.message;
    } catch {
      // keep raw text
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  authStatus: () =>
    req<{ auth_required: boolean; authenticated: boolean }>('/admin/auth/status'),
  login: async (username: string, password: string) => {
    const res = await req<{ authenticated: boolean; token: string }>('/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (res.token) setAdminToken(res.token);
    return res;
  },
  logout: async () => {
    try {
      await req('/admin/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAdminToken('');
  },
  overview: () => req<OverviewStats>('/admin/api/overview'),
  logs: (params: Record<string, string | number>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== '' && v !== undefined && v !== null) qs.set(k, String(v));
    });
    return req<Paginated<RequestLog>>(`/admin/api/logs?${qs.toString()}`);
  },
  logDetail: (id: string) => req<RequestLog>(`/admin/api/logs/${id}`),
  clearLogs: () => req<{ message: string }>('/admin/api/logs', { method: 'DELETE' }),
  data: (params: Record<string, string | number>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== '' && v !== undefined && v !== null) qs.set(k, String(v));
    });
    return req<Paginated<AQMSRecord>>(`/admin/api/data?${qs.toString()}`);
  },
  clearData: () => req<{ message: string }>('/admin/api/data', { method: 'DELETE' }),
  stations: () => req<StationSummary[]>('/admin/api/stations'),
  tokens: () => req<TokenRecord[]>('/admin/api/tokens'),
  expireToken: (id: string) => req<TokenRecord>(`/admin/api/tokens/${id}/expire`, { method: 'POST' }),
  revokeToken: (id: string) => req<TokenRecord>(`/admin/api/tokens/${id}/revoke`, { method: 'POST' }),
  getSettings: () => req<Settings>('/admin/api/settings'),
  updateSettings: (s: Settings) =>
    req<Settings>('/admin/api/settings', { method: 'PUT', body: JSON.stringify(s) }),
  simulateSend: (target: 'auth' | 'aqmdata', payload: Record<string, unknown>, token?: string) =>
    req<{ http_status: number; response: unknown }>('/admin/api/simulate/send', {
      method: 'POST',
      body: JSON.stringify({ target, payload, token }),
    }),
};

export function formatTime(iso?: string) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatWaktuNow() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
