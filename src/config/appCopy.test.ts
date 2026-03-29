import { describe, expect, it } from 'vitest';
import { appCopy } from './appCopy';

describe('appCopy', () => {
  it('describes the borders and conflict stage', () => {
    expect(appCopy.title).toBe('Epoch');
    expect(appCopy.tagline).toContain('civilisations');
    expect(appCopy.description).toContain('Stage 4');
  });
});
