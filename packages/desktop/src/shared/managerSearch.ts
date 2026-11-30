import { PLATFORMS } from '@nkeys/core';
import type { ManagerApp, ManagerBinding } from './managerTypes';

export interface SearchResult {
  readonly app: ManagerApp;
  readonly bindings: readonly ManagerBinding[];
}

/** Every word must appear in the app name, action, keys as written, or keycaps (joined with or without "+"). */
export function searchApps(apps: readonly ManagerApp[], query: string): SearchResult[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return apps.map((app) => ({ app, bindings: app.bindings }));
  const results: SearchResult[] = [];
  for (const app of apps) {
    const bindings = app.bindings.filter((b) => {
      const caps = PLATFORMS.flatMap((p) => {
        const col = b.columns[p];
        return col ? [col.join('+'), col.join('')] : [];
      });
      const hay = [app.name, b.action, ...Object.values(b.keys), ...caps].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    if (bindings.length > 0) results.push({ app, bindings });
  }
  return results;
}
