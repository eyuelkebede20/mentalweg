import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app';

describe('Admin portal obfuscated route (/adminme)', () => {
  let app: any;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
  });

  it('returns 404 on /admin and /amdin without leaking /adminme', async () => {
    for (const path of ['/admin', '/admin/', '/admin/settings', '/amdin', '/amdin/']) {
      const res = await app.inject({ method: 'GET', url: path });
      expect(res.statusCode).toBe(404);
      expect(res.headers.location).toBeUndefined();
      expect(res.body).not.toContain('/adminme');
    }
  });

  it('redirects /adminme -> /adminme/ and serves admin SPA at /adminme/', async () => {
    const redir = await app.inject({ method: 'GET', url: '/adminme' });
    expect(redir.statusCode).toBe(302);
    expect(redir.headers.location).toBe('/adminme/');

    const res = await app.inject({ method: 'GET', url: '/adminme/' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('/adminme/');
  });
});
