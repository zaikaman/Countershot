import type { ApiErrorBody, OperationStatus, SessionInfo } from '@shared/contracts';

export class ClientApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly action: string;
  readonly retryAt: string | undefined;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = 'ClientApiError';
    this.status = status;
    this.code = body.code;
    this.action = body.action;
    this.retryAt = body.retryAt;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  idempotencyKey?: string;
  ifMatch?: string;
  cancelKey?: string;
  background?: boolean;
  signal?: AbortSignal;
}

export interface ClientResponse<T> {
  status: number;
  data: T;
  etag: string | null;
  location: string | null;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export class ApiClient {
  constructor(readonly prefix = '') {}
  url(path: string) {
    return this.prefix + path;
  }
  protected lifetime = new AbortController();
  protected csrfToken: string | null = null;
  private readonly etags = new Map<string, string>();
  private readonly controllers = new Map<string, AbortController>();
  private onSessionLost: (() => void) | null = null;

  setSessionLostHandler(handler: (() => void) | null): void {
    this.onSessionLost = handler;
  }

  sessionExpired(): void {
    this.clearPrivateState();
    this.onSessionLost?.();
  }

  setCsrfToken(token: string | null): void {
    this.csrfToken = token;
  }

  clearPrivateState(): void {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.csrfToken = null;
    this.etags.clear();
    for (const ctrl of this.controllers.values()) {
      ctrl.abort();
    }
    this.controllers.clear();
  }

  getStoredEtag(path: string): string | undefined {
    return this.etags.get(path);
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<ClientResponse<T>> {
    const method = options.method ?? 'GET';
    const headers: Record<string, string> = {};
    if (options.background) headers['X-Countershot-Poll'] = '1';

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if ((method !== 'GET' || this.bindReads) && this.csrfToken) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    } else if (method === 'POST' && path !== '/api/session') {
      headers['Idempotency-Key'] = generateIdempotencyKey();
    }
    const etag =
      options.ifMatch ?? (method === 'PATCH' || method === 'PUT' ? this.etags.get(path) : undefined);
    if (etag) {
      headers['If-Match'] = etag;
    }

    let signal = options.signal;
    let managedController: AbortController | undefined;
    if (options.cancelKey) {
      this.controllers.get(options.cancelKey)?.abort();
      managedController = new AbortController();
      this.controllers.set(options.cancelKey, managedController);
      signal = managedController.signal;
    }

    try {
      const response = await fetch(this.url(path), {
        method,
        ...(path.endsWith('/playback') ? { priority: 'high' as const } : {}),
        headers,
        credentials: 'same-origin',
        cache: 'no-store',
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
        signal: signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal,
      });

      const responseEtag = response.headers.get('ETag');
      if (responseEtag) {
        this.etags.set(path, responseEtag);
      }

      if (response.status === 401 && path !== '/api/session') {
        this.clearPrivateState();
        this.onSessionLost?.();
      }

      if (!response.ok) {
        let errorBody: ApiErrorBody = {
          code: 'service_unavailable',
          message: 'Request could not be completed.',
          action: 'Please try again.',
        };
        try {
          errorBody = (await response.json()) as ApiErrorBody;
        } catch {
          // Keep safe default.
        }
        throw new ClientApiError(response.status, errorBody);
      }

      const data = response.status === 204 ? (undefined as T) : ((await response.json()) as T);
      return {
        status: response.status,
        data,
        etag: responseEtag,
        location: response.headers.get('Location'),
      };
    } finally {
      if (options.cancelKey && this.controllers.get(options.cancelKey) === managedController) {
        this.controllers.delete(options.cancelKey);
      }
    }
  }
  protected bindReads = false;
}

export class CountershotClient extends ApiClient {
  async addExamplePair(
    clips: {url:string;label:string;digest:string}[],
    signal: AbortSignal,
    progress: (index:number) => void,
  ) {
    const stop = AbortSignal.any([this.lifetime.signal,signal]);
    const {data} = await this.request<{items:{sha256:string}[]}>('/api/recordings',{signal:stop});
    for (const [index,clip] of clips.entries()) {
      if (data.items.some(item=>item.sha256===clip.digest)) continue;
      progress(index+1);
      const response = await fetch(clip.url,{signal:stop,credentials:'omit',redirect:'error',mode:'same-origin'});
      if (!response.ok) throw Error('Sample unavailable');
      const bytes = await response.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      if (Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==clip.digest)
        throw Error('Sample changed');
      stop.throwIfAborted();
      await this.uploadVideo(new File([bytes],clip.label+'.mp4',{type:'video/mp4'}),
        {label:clip.label, collection:'example', friends:[], key:'example-'+clip.digest},stop,()=>{});
    }
  }
  async uploadVideo<T>(
    file: File,
    options: { label: string; collection: string; friends: string[]; key: string },
    signal: AbortSignal,
    progress: (bytes: number) => void,
  ) {
    // Bind the whole queue to the signed-in owner. Never pick up a new
    // account's CSRF token between files if another tab signs in.
    const session = this.lifetime.signal;
    const csrf = this.csrfToken;
    if (!csrf || this.prefix || signal.aborted) throw Error('Session unavailable');
    const stop = AbortSignal.any([signal, session]);
    const req = new XMLHttpRequest();
    const abort = () => req.abort();
    try {
      return await new Promise<T>((resolve, reject) => {
        req.upload.onprogress = (e) => progress(Math.min(e.loaded, file.size));
        req.open('POST', '/api/recordings');
        req.responseType = 'json';
        req.timeout = 180000;
        req.setRequestHeader('Content-Type', 'video/mp4');
        req.setRequestHeader('X-CSRF-Token', csrf);
        req.setRequestHeader('Idempotency-Key', options.key);
        req.setRequestHeader('X-Label-Encoding', 'percent-utf8');
        req.setRequestHeader('X-Collection-Alias', encodeURIComponent(options.collection));
        req.setRequestHeader('X-Perspective-Label', encodeURIComponent(options.label));
        if (options.friends.length) req.setRequestHeader('X-Request-Friends', options.friends.join(','));
        req.onerror = req.ontimeout = req.onabort = () => reject(Error('Upload interrupted'));
        req.onload = () => {
          if (stop.aborted) return reject(Error('Upload stopped'));
          if (req.status === 401) this.sessionExpired();
          if (req.status >= 200 && req.status < 300 && req.response?.versionId)
            return resolve(req.response as T);
          reject(
            new ClientApiError(req.status, {
              code: 'unprocessable_entity',
              message: req.response?.message ?? 'Couldn’t confirm the upload.',
              action: req.response?.action ?? 'Retry to check this video.',
            }),
          );
        };
        stop.addEventListener('abort', abort, { once: true });
        req.send(file);
      });
    } finally {
      stop.removeEventListener('abort', abort);
    }
  }
  private readonly friends = new Map<string, CountershotClient>();
  override clearPrivateState() {
    this.friends.clear();
    super.clearPrivateState();
  }
  forFriend(id: string): CountershotClient {
    const stored = this.friends.get(id);
    if (stored) return stored;
    const send = this.request.bind(this);
    // Delegate requests to the signed-in client to keep cancellation, expiry
    // and CSRF handling shared. Original media and captions belong to the user.
    const scoped = new (class extends CountershotClient {
      override url(path: string) {
        return path.startsWith('/api/recordings/') ? path : path.replace(/^\/api\//, this.prefix + '/');
      }
      override request<T>(path: string, options: RequestOptions = {}) {
        return send<T>(this.url(path), options);
      }
    })('/api/friends/' + encodeURIComponent(id));
    this.friends.set(id, scoped);
    return scoped;
  }
  async previewFilm(id: string, digest: string, size: number, signal: AbortSignal) {
    const response = await fetch('/api/saves/' + encodeURIComponent(id) + '/preview', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: AbortSignal.any([signal, this.lifetime.signal]),
    });
    if (response.status === 401) this.sessionExpired();
    if (
      response.status !== 200 ||
      size > 33554432 ||
      Number(response.headers.get('content-length')) !== size ||
      response.headers.get('content-type') !== 'video/mp4'
    )
      throw Error('Preview unavailable');
    const data = await response.arrayBuffer();
    if (data.byteLength !== size) throw Error('Incomplete preview');
    const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    if (Array.from(actual, (x) => x.toString(16).padStart(2, '0')).join('') !== digest)
      throw Error('Preview changed');
    return new Blob([data], { type: 'video/mp4' });
  }

  async getSession(): Promise<SessionInfo | null> {
    try {
      const res = await this.request<SessionInfo>('/api/session', { cancelKey: 'session-get' });
      this.csrfToken = res.data.csrfToken;
      return res.data;
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 401) {
        this.clearPrivateState();
        return null;
      }
      throw err;
    }
  }

  async login(username: string, password: string): Promise<SessionInfo> {
    const res = await this.request<SessionInfo>('/api/session', {
      method: 'POST',
      body: { username, password },
      cancelKey: 'session-login',
    });
    this.clearPrivateState();
    this.csrfToken = res.data.csrfToken;
    return res.data;
  }

  async logout(): Promise<void> {
    try {
      await this.request<void>('/api/session', { method: 'DELETE' });
    } catch (err) {
      if (!(err instanceof ClientApiError && err.status === 401)) throw err;
    }
    this.clearPrivateState();
  }

  async pollOperation(
    locationOrId: string,
    onUpdate: (op: OperationStatus) => void,
    signal?: AbortSignal,
  ): Promise<OperationStatus> {
    const url = locationOrId.startsWith('/api/operations/')
      ? locationOrId
      : `/api/operations/${encodeURIComponent(locationOrId)}`;
    let delayMs = 250;
    while (true) {
      if (signal?.aborted) {
        throw new DOMException('Polling cancelled.', 'AbortError');
      }
      const res = await this.request<OperationStatus>(url, { method: 'GET', ...(signal ? { signal } : {}) });
      onUpdate(res.data);
      if (
        res.data.state === 'completed' ||
        res.data.state === 'paused' ||
        res.data.state === 'failed' ||
        res.data.state === 'cancelled'
      ) {
        return res.data;
      }
      const waitMs = Math.min(2000, Math.max(delayMs, res.data.retryAfterMs));
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, waitMs);
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(new DOMException('Polling cancelled.', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      });
      delayMs = Math.min(2000, delayMs * 2);
    }
  }
}
