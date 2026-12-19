// ============================================================
// API CLIENT - single entry for every request.
// VITE_API_MODE=mock -> in-browser demo engine (localStorage)
// VITE_API_MODE=live -> Cloudflare Worker + D1 (production)
// ============================================================

import { mockApi } from './mock/mockApi';

export const MODE = import.meta.env.VITE_API_MODE || 'mock';

export const API_BASE = (import.meta.env.VITE_API_BASE || '')
  .trim()
  .replace(/\/+$/, '');

const TOKEN_KEY = 'tossking_token';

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
  if (MODE === 'mock') {
    const res = await mockApi(method, path, body, token.get());

    if (!res.body.ok) {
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

  const headers = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const t = token.get();

  if (t && !opts.noAuth) {
    headers.Authorization = 'Bearer ' + t;
  }

  const res = await fetch(API_BASE + '/api' + path, {
    method,
    headers,
    body: body !== undefined
      ? JSON.stringify(body)
      : undefined
  });

  let out = {};

  try {
    out = await res.json();
  } catch {
    /* empty body */
  }

  if (!res.ok || !out.ok) {
    if (res.status === 401) token.clear();

    throw new ApiError(
      out.error || 'Network error. Try again.',
      res.status,
      out.code
    );
  }

  if (path === '/auth/login' && out.data?.token) {
    token.set(out.data.token);
  }

  return out.data;
}

export const GET = (p) => api('GET', p);
export const POST = (p, b) => api('POST', p, b);
export const PUT = (p, b) => api('PUT', p, b);
export const PATCH = (p, b) => api('PATCH', p, b);
export const DEL = (p) => api('DELETE', p);