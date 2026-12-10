// Part 2: health endpoint for uptime monitors and Sentry privacy scrubbing.
import mongoose from 'mongoose';
import request from 'supertest';
import type { ErrorEvent } from '@sentry/node';
import { createApp } from '../src/app';
import { resetHealthCache } from '../src/modules/health/health';
import { scrubEvent, stripQuery } from '../src/config/sentry';
import { startDb, stopDb } from './helpers';

const app = createApp();

describe('GET /api/health', () => {
  beforeAll(startDb);
  afterAll(stopDb);
  beforeEach(resetHealthCache);

  it('reports status, uptime, database and queue without auth', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toEqual({
      status: 'ok',
      uptime: expect.any(Number),
      db: 'up',
      queue: { driver: 'inline', status: 'up', waiting: expect.any(Number), active: expect.any(Number), failed: expect.any(Number) },
    });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('exposes nothing secret', async () => {
    const res = await request(app).get('/api/health').expect(200);
    const text = JSON.stringify(res.body).toLowerCase();
    for (const word of ['mongodb://', 'redis', 'password', 'secret', 'key', 'version', 'host']) {
      expect(text).not.toContain(word);
    }
  });

  it('returns 503 when the database is down', async () => {
    // Shadow the prototype getter on this connection instance only.
    Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, get: () => 0 });
    try {
      const res = await request(app).get('/api/health').expect(503);
      expect(res.body).toMatchObject({ status: 'down', db: 'down' });
    } finally {
      delete (mongoose.connection as unknown as Record<string, unknown>).readyState;
    }
    expect(mongoose.connection.readyState).toBe(1);
  });
});

describe('Sentry scrubbing', () => {
  it('strips query strings', () => {
    expect(stripQuery('/api/search?q=private%20words')).toBe('/api/search');
    expect(stripQuery('https://x.test/a#frag')).toBe('https://x.test/a');
    expect(stripQuery('/plain')).toBe('/plain');
  });

  it('drops bodies, cookies, auth headers, emails and console breadcrumbs', () => {
    const event = {
      type: undefined,
      server_name: 'render-instance-1',
      user: { id: 'u1', email: 'me@example.com', ip_address: '1.2.3.4', username: 'me' },
      request: {
        method: 'POST',
        url: 'https://api.test/api/items?q=secret',
        data: { content: 'my private note' },
        cookies: { kw_access: 'token' },
        query_string: 'q=secret',
        headers: { Cookie: 'kw_access=token', Authorization: 'Bearer x', 'User-Agent': 'jest', 'content-type': 'application/json' },
      },
      breadcrumbs: [
        { category: 'console', message: 'note text: my private note' },
        { category: 'http', data: { url: '/api/search?q=secret', body: 'x' } },
      ],
    } as unknown as ErrorEvent;

    const out = scrubEvent(event);
    expect(out.user).toEqual({ id: 'u1' });
    expect(out.request).toEqual({
      method: 'POST',
      url: 'https://api.test/api/items',
      headers: { 'User-Agent': 'jest', 'content-type': 'application/json' },
    });
    expect(out.breadcrumbs).toEqual([{ category: 'http', data: { url: '/api/search' } }]);
    expect(out.server_name).toBeUndefined();
    const json = JSON.stringify(out);
    for (const leak of ['me@example.com', 'private note', 'secret', 'token', '1.2.3.4']) expect(json).not.toContain(leak);
  });

  it('drops a user with no id entirely', () => {
    const out = scrubEvent({ type: undefined, user: { email: 'me@example.com' } } as unknown as ErrorEvent);
    expect(out.user).toBeUndefined();
  });
});
