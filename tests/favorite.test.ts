import { expect, it } from 'vitest';
import { useAtlasStore } from '@/lib/store';

it('marks the page as a favorite, takes it back, and forgets it on reset', () => {
  const favorite = () => useAtlasStore.getState().settings.favorite;
  expect(favorite()).toBe(false);
  useAtlasStore.getState().toggleFavorite();
  expect(favorite()).toBe(true);
  useAtlasStore.getState().toggleFavorite();
  expect(favorite()).toBe(false);
  useAtlasStore.getState().toggleFavorite();
  useAtlasStore.getState().resetDemo();
  expect(favorite()).toBe(false);
});
