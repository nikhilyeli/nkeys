import { describe, expect, it } from 'vitest';
import { PLATFORMS, isPlatform } from './index.ts';

describe('core scaffold', () => {
  it('lists the v1 desktop platforms', () => {
    expect(PLATFORMS).toEqual(['win', 'mac', 'linux']);
  });

  it('recognises platform ids', () => {
    expect(isPlatform('mac')).toBe(true);
    expect(isPlatform('ios')).toBe(false);
  });
});
