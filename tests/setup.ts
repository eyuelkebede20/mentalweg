const blockedFetch: typeof globalThis.fetch = async () => {
  throw new Error('Network is blocked in tests');
};

globalThis.fetch = blockedFetch;
