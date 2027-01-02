import { afterEach, describe, expect, it, vi } from 'vitest';

describe('blocked browser storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('keeps the store usable when reading localStorage throws', async () => {
    vi.stubGlobal('window', {});
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('denied');
      },
    });

    try {
      const { useAtlasStore } = await import('@/lib/store');
      expect(useAtlasStore.persist.hasHydrated()).toBe(true);
      expect(useAtlasStore.getState().notes.length).toBeGreaterThan(0);

      useAtlasStore.getState().resetDemo();
      expect(useAtlasStore.getState().customNotes).toBeNull();
    } finally {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });
});
