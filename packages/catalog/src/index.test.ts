import { expect, it } from 'vitest';
import { PACK_SCHEMA_VERSION } from './index.ts';

it('starts at pack schema 1', () => {
  expect(PACK_SCHEMA_VERSION).toBe(1);
});
