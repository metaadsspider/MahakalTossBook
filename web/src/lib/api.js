import {syncClock} from './clock';
// ============================================================
// API CLIENT - single entry for every request.
// VITE_API_MODE=mock -> in-browser demo engine (localStorage)
// VITE_API_MODE=live -> Cloudflare Worker + D1 (production)
// ============================================================

export const REF_KEY = 'tossking_ref';

export const MODE = (import.meta.env.VITE_API_MODE || (import.meta.env.PROD ? 'live' : 'mock')).trim().toLowerCase();

const TOKEN_KEY = MODE === 'mock' ? 'tossking_demo_token' : 'tossking_token';

export const token = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY)
};

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api(method, path, body, opts = {}) {
  if (import.meta.env.VITE_API_MODE !== 'live' && MODE === 'mock') {
    const {mockApi} = await import('./mock/mockApi');
    const res = await mockApi(method, path, body, token.get());

    // The offline demo has no gateway.
    syncClock(Date.now(),0,performance.now());
    if (!res.body.ok) {
      if (res.status===401 && path!=='/auth/login') {
        token.clear();
        window.dispatchEvent(new Event('session-ended'));
      }
      throw new ApiError(
        res.body.error,
        res.status,
        res.body.code
      );
    }

    if (path === '/auth/login' && res.body.data?.token) {
      token.set(res.body.data.token);
    }

    return res.body.data;
  }

  if (MODE !== 'live') throw new ApiError('Check VITE_API_MODE',0);
  const headers = {'Content-Type':'application/json'};

  const t = token.get();

  if (t && !opts.noAuth && path !== '/auth/login') {
    headers.Authorization = 'Bearer ' + t;
  }

  const started=performance.now();
  let res;
  try {
    res = await fetch('/api/gateway', {
      method: 'POST', redirect: 'error',
      headers,
      signal: AbortSignal.timeout?.(20000),
      body: JSON.stringify({method,path,body})
    });
  } catch {
    throw new ApiError(method==='GET'?'Cannot reach the API. Check your connection.':'No response. Check the current status before retrying.',0);
  }

  let out = {};

  try {
    out = await res.json();
    syncClock(out?.serverMs,out?.processingMs,started);
  } catch {
    /* empty body */
  }

  if (!res.ok || !out?.ok) {
    if (headers.Authorization && t === token.get() && (res.status === 401 || out?.code === 'banned')) {
      token.clear();
      window.dispatchEvent(new Event('session-ended'));
    }

    throw new ApiError(
      out?.error || 'Network error. Try again.',
      res.status,
      out?.code
    );
  }

  if (path.startsWith('/auth/') && out.data?.token && (path === '/auth/login' || token.get() === t)) {
    token.set(out.data.token);
  }

  return out.data;
}

export const GET = (p) => api('GET', p);
export const POST = (p, b) => api('POST', p, b);
export const PUT = (p, b) => api('PUT', p, b);
export const PATCH = (p, b) => api('PATCH', p, b);
export const DEL = (p) => api('DELETE', p);