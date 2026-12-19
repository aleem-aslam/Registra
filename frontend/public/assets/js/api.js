// Thin wrapper around fetch for the Registra REST API.

export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.error) || `Request failed (${status})`);
    this.status = status;
    this.body = body || {};
    this.details = this.body.details || null;
  }
}

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const options = { method, credentials: 'same-origin', headers: { Accept: 'application/json', ...headers } };
  if (body !== undefined) {
    if (typeof body === 'string') {
      options.body = body;
    } else {
      options.body = JSON.stringify(body);
      options.headers['Content-Type'] = 'application/json';
    }
  }

  let res;
  try {
    res = await fetch(`/api${path}`, options);
  } catch {
    throw new ApiError(0, { error: 'Cannot reach the server. Check that the containers are running.' });
  }

  const servedBy = res.headers.get('X-Served-By');
  if (servedBy) window.dispatchEvent(new CustomEvent('sis:served-by', { detail: servedBy }));

  if (res.status === 204) return null;
  const isJson = (res.headers.get('Content-Type') || '').includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : await res.text();

  if (!res.ok) {
    const err = new ApiError(res.status, isJson ? data : { error: res.status === 429 ? 'Too many requests. Please slow down.' : `Server returned ${res.status}` });
    if (res.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new CustomEvent('sis:unauthorized'));
    }
    throw err;
  }
  return data;
}

/** Builds a query string, skipping empty values. */
export function qs(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, v);
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}
