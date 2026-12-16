// Central HTTP client for all API communication.
// Injects the JWT access token and active company context (X-Company-Id),
// transparently refreshes expired access tokens, and normalizes API errors.

const BASE = (import.meta as any).env?.VITE_API_URL || '';

type TokenPair = { accessToken: string; refreshToken: string; expiresAt: string };

const storage = {
  get access() { return localStorage.getItem('uniask-token') || ''; },
  set access(v: string) { localStorage.setItem('uniask-token', v); },
  get refresh() { return localStorage.getItem('uniask-refresh') || ''; },
  set refresh(v: string) { localStorage.setItem('uniask-refresh', v); },
  get company() { return localStorage.getItem('uniask-company') || ''; },
  set company(v: string) { localStorage.setItem('uniask-company', v); },
  clear() {
    localStorage.removeItem('uniask-token');
    localStorage.removeItem('uniask-refresh');
    localStorage.removeItem('uniask-company');
  },
};

export const session = storage;

export class ApiError extends Error {
  status: number;
  errors?: string[];
  constructor(message: string, status: number, errors?: string[]) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  raw?: boolean; // skip auth/company headers (public endpoints)
  companyId?: string | null; // explicit override; null = no header
  formData?: FormData;
  responseType?: 'json' | 'blob' | 'text';
};

let refreshing: Promise<boolean> | null = null;
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) { onUnauthorized = fn; }

async function tryRefresh(): Promise<boolean> {
  if (!storage.refresh) return false;
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${BASE}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: storage.refresh }),
        });
        if (!res.ok) return false;
        const data: TokenPair = await res.json();
        storage.access = data.accessToken;
        storage.refresh = data.refreshToken;
        return true;
      } catch {
        return false;
      } finally {
        setTimeout(() => { refreshing = null; }, 50);
      }
    })();
  }
  return refreshing;
}

export async function api<T = any>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method || 'GET';
  const attempt = async (retry: boolean): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (!opts.raw) {
      if (storage.access) headers.Authorization = `Bearer ${storage.access}`;
      const cid = opts.companyId === undefined ? storage.company : opts.companyId;
      if (cid) headers['X-Company-Id'] = cid;
    }
    let body: BodyInit | undefined;
    if (opts.formData) {
      body = opts.formData;
    } else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, { method, headers, body });
    } catch {
      throw new ApiError('تعذر الاتصال بالخادم. تحقق من الاتصال بالشبكة.', 0);
    }
    if (res.status === 401 && !opts.raw && retry) {
      const ok = await tryRefresh();
      if (ok) return attempt(false);
      storage.clear();
      onUnauthorized?.();
      throw new ApiError('انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجددًا.', 401);
    }
    return res;
  };

  const res = await attempt(true);

  if (opts.responseType === 'blob') {
    if (!res.ok) await throwError(res);
    return (await res.blob()) as unknown as T;
  }
  if (opts.responseType === 'text') {
    if (!res.ok) await throwError(res);
    return (await res.text()) as unknown as T;
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get('content-type') || '';
  const isJson = ct.includes('application/json') || ct.includes('+json');
  if (!res.ok) return await throwError(res, isJson);
  if (!isJson) return (await res.text()) as unknown as T;
  const data = await res.json();
  // Normalize camelCase property names (ASP.NET default is camelCase already)
  return data as T;
}

async function throwError(res: Response, isJson?: boolean): Promise<never> {
  let message = `خطأ في الطلب (${res.status})`;
  let errors: string[] | undefined;
  try {
    const text = await res.text();
    if (text) {
      try {
        const j = JSON.parse(text);
        message = j.message || j.title || message;
        if (j.errors) {
          errors = Array.isArray(j.errors) ? j.errors : Object.values(j.errors).flat() as string[];
          if (!j.message && errors?.length) message = errors[0];
        }
      } catch {
        if (text.length < 300) message = text;
      }
    }
  } catch { /* ignore */ }
  if (res.status === 401) message = 'غير مصرح لك. تحقق من تسجيل الدخول أو الصلاحيات.';
  if (res.status === 403 && message === `خطأ في الطلب (403)`) message = 'ليست لديك صلاحية لتنفيذ هذا الإجراء.';
  throw new ApiError(message, res.status, errors);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'حدث خطأ غير متوقع';
}

export const API_BASE = BASE;
