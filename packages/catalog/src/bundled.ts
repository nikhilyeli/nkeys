import blender from '../packs/blender.json';
import figma from '../packs/figma.json';
import illustrator from '../packs/illustrator.json';
import photoshop from '../packs/photoshop.json';
import vscode from '../packs/vscode.json';
import { parsePack, type Pack, type PackIssue } from './schema.ts';

const RAW: readonly unknown[] = [photoshop, illustrator, vscode, blender, figma];

/** Packs shipped inside the app: the lowest layer, always available offline (PLAN §6.2). */
export function loadBundledPacks(): { packs: Pack[]; issues: PackIssue[] } {
  const packs: Pack[] = [];
  const issues: PackIssue[] = [];
  for (const raw of RAW) {
    const result = parsePack(raw, 'bundled');
    if (result.pack) packs.push(result.pack);
    issues.push(...result.issues);
  }
  return { packs, issues };
}
