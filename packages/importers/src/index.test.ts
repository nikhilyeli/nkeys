import { expect, it } from 'vitest';
import { SUPPORTED_IMPORTERS } from './index.ts';

it('has no importers before phase 7', () => {
  expect(SUPPORTED_IMPORTERS).toHaveLength(0);
});
