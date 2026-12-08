import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface KeepaliveOptions {
  supabaseUrl?: string;
  apiKey?: string;
  cronSecret?: string;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

export interface KeepaliveResult {
  ok: true;
  pingedAt: string;
  payload: null;
}

export function isAuthorizedCronRequest(
  authHeader: string | string[] | undefined,
  cronSecret: string | undefined
): boolean {
  const secret = cronSecret?.trim() ?? '';
  if (!secret) return true;

  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!raw) return false;
  const prefix = 'Bearer ';
  if (!raw.startsWith(prefix)) return false;

  const provided = raw.slice(prefix.length);
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(secret, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function executeKeepalive(
  options: KeepaliveOptions = {}
): Promise<KeepaliveResult> {
  const supabaseUrl = (
    options.supabaseUrl ??
    process.env.VITE_SUPABASE_URL ??
    process.env.SUPABASE_URL ??
    ''
  )
    .trim()
    .replace(/\/+$/, '');

  const apiKey = (
    options.apiKey ??
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.VITE_SUPABASE_ANON_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    ''
  ).trim();

  if (!supabaseUrl || !apiKey) {
    throw new Error('Supabase environment variables are not configured.');
  }

  const fetchImpl = options.fetchFn ?? fetch;
  const pingedAt = (options.now ? options.now() : new Date()).toISOString();

  const reqHeaders: Record<string, string> = {
    apikey: apiKey,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=minimal'
  };
  if (!apiKey.startsWith('sb_')) {
    reqHeaders.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetchImpl(`${supabaseUrl}/rest/v1/keepalive?on_conflict=id`, {
    method: 'POST',
    headers: reqHeaders,
    body: JSON.stringify({
      id: 1,
      payload: null,
      pinged_at: pingedAt
    })
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(
      `Supabase keepalive upsert failed (${String(res.status)})${body ? `: ${body}` : ''}`
    );
  }

  return {
    ok: true,
    pingedAt,
    payload: null
  };
}

export async function handleNodeKeepaliveRequest(
  req: IncomingMessage,
  res: ServerResponse,
  options: KeepaliveOptions = {}
): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  const cronSecret = options.cronSecret ?? process.env.CRON_SECRET;
  if (!isAuthorizedCronRequest(req.headers.authorization, cronSecret)) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: 'Unauthorized' }));
    return;
  }

  try {
    const result = await executeKeepalive(options);
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Keepalive failed.';
    res.statusCode = message.includes('not configured') ? 503 : 502;
    res.end(JSON.stringify({ error: message }));
  }
}
