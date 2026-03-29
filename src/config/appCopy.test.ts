import { describe, expect, it } from 'vitest';
import { appCopy } from './appCopy';

describe('appCopy', () => {
  it('describes the decline and collapse stage', () => {
    expect(appCopy.title).toBe('Epoch');
    expect(appCopy.tagline).toContain('ruins');
    expect(appCopy.description).toContain('Stage 5');
  });
});
