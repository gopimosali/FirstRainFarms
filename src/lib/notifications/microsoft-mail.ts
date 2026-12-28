import crypto from 'node:crypto';
import { getRedisClient } from '@/lib/security/rate-limit';

const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';
const GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';
const LOGIN_BASE_URL = 'https://login.microsoftonline.com';
const TOKEN_REFRESH_BUFFER_MS = 120_000;
const REDIS_TOKEN_PREFIX = 'frf:msgraph:token:';
const REQUEST_TIMEOUT_MS = 15_000;

export interface MicrosoftMailConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  /** Authorized Microsoft 365 user/shared mailbox UPN or address (e.g. hello@firstrainfarms.com) */
  fromEmail: string;
  /** Optional display name shown in the From header (e.g. First Rain Farms) */
  fromName?: string;
  /** Default reply-to address when not specified per message */
  defaultReplyTo?: string;
  /** Whether to save sent transactional messages to the mailbox Sent Items folder */
  saveToSentItems?: boolean;
}

export interface MicrosoftMailAttachment {
  name: string;
  contentType?: string;
  /** Base64-encoded file content */
  contentBytes: string;
}

export interface MicrosoftMailMessageInput {
  to: string | string[];
  subject: string;
  html: string;
  cc?: string[];
  bcc?: string[];
  replyTo?: string | string[];
  attachments?: MicrosoftMailAttachment[];
  saveToSentItems?: boolean;
}

export interface MicrosoftMailSendResult {
  ok: true;
  messageId: string | null;
  requestId: string | null;
  fromEmail: string;
}

export class MicrosoftMailError extends Error {
  readonly statusCode?: number;
  readonly graphCode?: string;
  readonly requestId?: string | null;

  constructor(
    message: string,
    opts?: { statusCode?: number; graphCode?: string; requestId?: string | null },
  ) {
    super(message);
    this.name = 'MicrosoftMailError';
    this.statusCode = opts?.statusCode;
    this.graphCode = opts?.graphCode;
    this.requestId = opts?.requestId ?? null;
  }
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

const tokenCache = new Map<string, CachedToken>();

export function clearMicrosoftTokenCacheForTests(): void {
  tokenCache.clear();
}

function getTokenCacheKey(config: Pick<MicrosoftMailConfig, 'tenantId' | 'clientId'>): string {
  return `${config.tenantId.trim()}:${config.clientId.trim()}`;
}

function normalizeEmailList(input: string | string[] | undefined): string[] {
  if (!input) return [];
  const raw = Array.isArray(input) ? input : [input];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function toGraphRecipients(emails: string[]) {
  return emails.map((address) => ({
    emailAddress: { address },
  }));
}

async function parseErrorResponse(res: Response): Promise<{ code?: string; message: string }> {
  const fallback = `HTTP ${res.status} ${res.statusText}`.trim();
  try {
    const text = await res.text();
    if (!text) return { message: fallback };
    const json = JSON.parse(text) as {
      error?: string | { code?: string; message?: string };
      error_description?: string;
    };
    if (typeof json.error === 'string') {
      return {
        code: json.error,
        message: json.error_description || json.error || fallback,
      };
    }
    if (json.error && typeof json.error === 'object') {
      return {
        code: json.error.code,
        message: json.error.message || json.error.code || fallback,
      };
    }
    return { message: text.slice(0, 300) || fallback };
  } catch {
    return { message: fallback };
  }
}

/**
 * Acquires (and caches in-memory) an app-only OAuth2 access token for Microsoft Graph
 * using the Entra ID client_credentials flow (`Mail.Send` Application permission).
 */
export async function getMicrosoftGraphAccessToken(
  config: Pick<MicrosoftMailConfig, 'tenantId' | 'clientId' | 'clientSecret'>,
  options?: { forceRefresh?: boolean; fetchImpl?: typeof fetch },
): Promise<string> {
  const tenantId = config.tenantId.trim();
  const clientId = config.clientId.trim();
  const clientSecret = config.clientSecret.trim();

  if (!tenantId || !clientId || !clientSecret) {
    throw new MicrosoftMailError('Microsoft Graph credentials are incomplete');
  }

  const cacheKey = getTokenCacheKey({ tenantId, clientId });
  const redisKey = `${REDIS_TOKEN_PREFIX}${cacheKey}`;
  const now = Date.now();
  const useSharedCache = !options?.fetchImpl;

  if (!options?.forceRefresh) {
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expiresAtMs > now + TOKEN_REFRESH_BUFFER_MS) {
      return cached.accessToken;
    }

    // L2 shared Upstash Redis token cache avoids Entra ID OAuth roundtrips on Vercel cold starts
    if (useSharedCache) {
      try {
        const redis = getRedisClient();
        if (redis) {
          const remote = await redis.get<CachedToken | string>(redisKey);
          const parsed =
            typeof remote === 'string'
              ? (JSON.parse(remote) as CachedToken)
              : remote && typeof remote === 'object'
                ? remote
                : null;
          if (parsed?.accessToken && parsed.expiresAtMs > now + TOKEN_REFRESH_BUFFER_MS) {
            tokenCache.set(cacheKey, parsed);
            return parsed.accessToken;
          }
        }
      } catch {
        // Non-fatal: fall through to fresh Entra ID OAuth token fetch
      }
    }
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const tokenUrl = `${LOGIN_BASE_URL}/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;

  const res = await fetchFn(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
      scope: GRAPH_SCOPE,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const err = await parseErrorResponse(res);
    throw new MicrosoftMailError(`Microsoft Graph token error: ${err.message}`, {
      statusCode: res.status,
      graphCode: err.code,
    });
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new MicrosoftMailError('Microsoft Graph token response did not include access_token', {
      statusCode: res.status,
    });
  }

  const expiresInSec = typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 3600;
  const entry: CachedToken = {
    accessToken: data.access_token,
    expiresAtMs: now + expiresInSec * 1000,
  };
  tokenCache.set(cacheKey, entry);

  if (useSharedCache) {
    try {
      const redis = getRedisClient();
      const ttlSec = Math.max(60, expiresInSec - 180);
      if (redis) {
        await redis.set(redisKey, JSON.stringify(entry), { ex: ttlSec });
      }
    } catch {
      // Non-fatal: L1 memory cache already populated
    }
  }

  return data.access_token;
}

/**
 * Sends an HTML email via Microsoft Graph `POST /v1.0/users/{fromEmail}/sendMail`.
 * Retries once with a freshly acquired token if Graph rejects a cached token with HTTP 401.
 */
export async function sendMicrosoftGraphMail(
  config: MicrosoftMailConfig,
  input: MicrosoftMailMessageInput,
  options?: { fetchImpl?: typeof fetch },
): Promise<MicrosoftMailSendResult> {
  const fromEmail = config.fromEmail.trim();
  if (!fromEmail || !fromEmail.includes('@')) {
    throw new MicrosoftMailError('Microsoft Graph sender mailbox (MICROSOFT_MAIL_FROM) is invalid');
  }

  const toList = normalizeEmailList(input.to);
  if (toList.length === 0) {
    throw new MicrosoftMailError('At least one recipient email address is required');
  }

  const toLower = new Set(toList.map((e) => e.toLowerCase()));
  const ccList = normalizeEmailList(input.cc).filter((e) => !toLower.has(e.toLowerCase()));
  const ccLower = new Set(ccList.map((e) => e.toLowerCase()));
  const bccList = normalizeEmailList(input.bcc).filter(
    (e) => !toLower.has(e.toLowerCase()) && !ccLower.has(e.toLowerCase()),
  );
  const replyToList = normalizeEmailList(input.replyTo ?? config.defaultReplyTo);

  const fromName = config.fromName?.trim();
  const message: Record<string, unknown> = {
    subject: input.subject,
    from: {
      emailAddress: {
        address: fromEmail,
        ...(fromName ? { name: fromName } : {}),
      },
    },
    body: {
      contentType: 'HTML',
      content: input.html,
    },
    toRecipients: toGraphRecipients(toList),
  };

  if (ccList.length > 0) {
    message.ccRecipients = toGraphRecipients(ccList);
  }

  if (bccList.length > 0) {
    message.bccRecipients = toGraphRecipients(bccList);
  }

  if (replyToList.length > 0) {
    message.replyTo = toGraphRecipients(replyToList);
  }

  if (input.attachments && input.attachments.length > 0) {
    message.attachments = input.attachments.map((att) => ({
      '@odata.type': '#microsoft.graph.fileAttachment',
      name: att.name,
      contentType: att.contentType || 'application/octet-stream',
      contentBytes: att.contentBytes,
    }));
  }

  const saveToSentItems = input.saveToSentItems ?? config.saveToSentItems ?? false;
  const payload = JSON.stringify({
    message,
    saveToSentItems,
  });

  const fetchFn = options?.fetchImpl ?? fetch;
  const sendUrl = `${GRAPH_BASE_URL}/users/${encodeURIComponent(fromEmail)}/sendMail`;

  const dispatch = async (forceRefresh: boolean): Promise<Response & { _clientRequestId: string }> => {
    const accessToken = await getMicrosoftGraphAccessToken(config, {
      forceRefresh,
      fetchImpl: fetchFn,
    });
    const clientRequestId = crypto.randomUUID();
    const res = await fetchFn(sendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'client-request-id': clientRequestId,
      },
      body: payload,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return Object.assign(res, { _clientRequestId: clientRequestId });
  };

  let res = await dispatch(false);

  if (res.status === 401) {
    const cacheKey = getTokenCacheKey(config);
    tokenCache.delete(cacheKey);
    if (!options?.fetchImpl) {
      try {
        await getRedisClient()?.del(`${REDIS_TOKEN_PREFIX}${cacheKey}`);
      } catch {
        // Ignore cache eviction error
      }
    }
    res = await dispatch(true);
  }

  const requestId = res.headers.get('request-id') ?? res.headers.get('client-request-id') ?? res._clientRequestId;

  if (!res.ok) {
    const err = await parseErrorResponse(res);
    throw new MicrosoftMailError(`Microsoft Graph sendMail error: ${err.message}`, {
      statusCode: res.status,
      graphCode: err.code,
      requestId,
    });
  }

  return {
    ok: true,
    messageId: res.headers.get('client-request-id') ?? requestId,
    requestId,
    fromEmail,
  };
}
