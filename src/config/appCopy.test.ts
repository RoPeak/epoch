import { describe, expect, it } from 'vitest';
import { appCopy } from './appCopy';

describe('appCopy', () => {
  it('describes the observer ui stage', () => {
    expect(appCopy.title).toBe('Epoch');
    expect(appCopy.tagline).toContain('map-first');
    expect(appCopy.description).toContain('Stage 6');
  });
});
