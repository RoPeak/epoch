import { describe, expect, it } from 'vitest';
import { appCopy } from './appCopy';

describe('appCopy', () => {
  it('keeps the runtime copy terse', () => {
    expect(appCopy.title).toBe('Epoch');
    expect(appCopy.tagline).toBe('Watch a world rise and collapse.');
    expect(appCopy.description).toBe('Map-first observer view.');
  });
});
