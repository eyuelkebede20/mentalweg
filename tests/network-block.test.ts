import { describe, it, expect, vi } from 'vitest';

describe('Test network guard', () => {
  it('throws when calling unstubbed globalThis.fetch', async () => {
    await expect(fetch('https://example.com')).rejects.toThrow('Network is blocked in tests');
  });

  it('allows explicit stubbing via spyOn and restores the block afterwards', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    try {
      const res = await fetch('https://example.com');
      expect(res.ok).toBe(true);
      await expect(res.json()).resolves.toEqual({ ok: true });
    } finally {
      fetchSpy.mockRestore();
    }

    await expect(fetch('https://example.com')).rejects.toThrow('Network is blocked in tests');
  });

  it('allows explicit stubbing via stubGlobal and restores the block on unstubAllGlobals', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('stubbed', { status: 200 }))
    );

    try {
      const res = await fetch('https://example.com');
      expect(await res.text()).toBe('stubbed');
    } finally {
      vi.unstubAllGlobals();
    }

    await expect(fetch('https://example.com')).rejects.toThrow('Network is blocked in tests');
  });
});
