// @vitest-environment node
import { IncomingMessage, type ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import {
  executeKeepalive,
  handleNodeKeepaliveRequest,
  isAuthorizedCronRequest
} from '../src/server/keepaliveHandler';

function makeMockReq(method: string, authorization?: string): IncomingMessage {
  const req = new IncomingMessage(new Socket());
  req.method = method;
  req.headers = authorization ? { authorization } : {};
  return req;
}

function makeMockRes() {
  let body = '';
  const headers = new Map<string, string>();
  const res = {
    statusCode: 200,
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
      return res;
    },
    end(chunk?: string | Buffer) {
      if (chunk) body += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      return res;
    }
  } as unknown as ServerResponse;

  return {
    res,
    getStatus: () => res.statusCode,
    getJson: () => JSON.parse(body) as Record<string, unknown>,
    getHeader: (name: string) => headers.get(name.toLowerCase())
  };
}

describe('Supabase Keep-Alive Handler', () => {
  it('Validates optional CRON_SECRET Bearer authorization', () => {
    expect(isAuthorizedCronRequest(undefined, undefined)).toBe(true);
    expect(isAuthorizedCronRequest(undefined, 'top-secret')).toBe(false);
    expect(isAuthorizedCronRequest('Bearer wrong', 'top-secret')).toBe(false);
    expect(isAuthorizedCronRequest('Bearer top-secret', 'top-secret')).toBe(true);
  });

  it('Upserts single null heartbeat row to Supabase REST without Bearer sb_ header', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const mockFetch: typeof fetch = (input, init) => {
      capturedUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      capturedInit = init;
      return Promise.resolve(new Response('', { status: 201 }));
    };

    const result = await executeKeepalive({
      supabaseUrl: 'https://example.supabase.co/',
      apiKey: 'sb_publishable_demo_key',
      fetchFn: mockFetch,
      now: () => new Date('2026-12-08T03:00:00.000Z')
    });

    expect(capturedUrl).toBe('https://example.supabase.co/rest/v1/keepalive?on_conflict=id');
    expect(capturedInit?.method).toBe('POST');
    const hdrs = capturedInit?.headers as Record<string, string>;
    expect(hdrs.apikey).toBe('sb_publishable_demo_key');
    expect(hdrs.Authorization).toBeUndefined();
    expect(typeof capturedInit?.body).toBe('string');
    expect(JSON.parse(capturedInit?.body as string)).toEqual({
      id: 1,
      payload: null,
      pinged_at: '2026-12-08T03:00:00.000Z'
    });
    expect(result).toEqual({
      ok: true,
      pingedAt: '2026-12-08T03:00:00.000Z',
      payload: null
    });
  });

  it('Handles HTTP methods, unauthorized requests, missing env, and success responses', async () => {
    const badMethod = makeMockRes();
    await handleNodeKeepaliveRequest(makeMockReq('DELETE'), badMethod.res);
    expect(badMethod.getStatus()).toBe(405);

    const unauthorized = makeMockRes();
    await handleNodeKeepaliveRequest(makeMockReq('GET', 'Bearer nope'), unauthorized.res, {
      cronSecret: 'expected-secret'
    });
    expect(unauthorized.getStatus()).toBe(401);

    const missingEnv = makeMockRes();
    await handleNodeKeepaliveRequest(makeMockReq('GET'), missingEnv.res, {
      supabaseUrl: '',
      apiKey: '',
      cronSecret: ''
    });
    expect(missingEnv.getStatus()).toBe(503);

    const okMock = makeMockRes();
    await handleNodeKeepaliveRequest(makeMockReq('GET', 'Bearer expected-secret'), okMock.res, {
      cronSecret: 'expected-secret',
      supabaseUrl: 'https://example.supabase.co',
      apiKey: 'sb_publishable_demo',
      fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 201 })),
      now: () => new Date('2026-12-08T03:00:00.000Z')
    });
    expect(okMock.getStatus()).toBe(200);
    expect(okMock.getHeader('cache-control')).toBe('no-store');
    expect(okMock.getJson()).toEqual({
      ok: true,
      pingedAt: '2026-12-08T03:00:00.000Z',
      payload: null
    });
  });
});
