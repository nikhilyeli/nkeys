/**
 * @nkeys/importers — parse app-native shortcut files into packs for the "imported" layer (PLAN §6.3).
 * Pure parsers: callers pass file contents in; nothing read is ever executed.
 */

import { importBlenderKeymap } from './blender';
import type { ImportResult } from './types';
import { importVSCodeKeybindings } from './vscode';
import type { Platform } from '@nkeys/core';

export * from './types';
export { importVSCodeKeybindings } from './vscode';
export { DEFAULT_BLENDER_KEYMAPS, importBlenderKeymap, parsePythonLiteral, type BlenderImportOptions } from './blender';

export const SUPPORTED_IMPORTERS = ['vscode', 'blender'] as const;
export type ImporterId = (typeof SUPPORTED_IMPORTERS)[number] | 'photoshop';

/** Guess the format from the file name and contents. Photoshop's Summarize export is recognised but not read yet. */
export function detectFormat(fileName: string, text: string): ImporterId | undefined {
  const name = fileName.toLowerCase();
  if (name.endsWith('.py') && /\bkeyconfig_data\s*=/.test(text)) return 'blender';
  if ((name.endsWith('.json') || name.endsWith('.jsonc')) && /"command"\s*:/.test(text)) return 'vscode';
  if (name.endsWith('.htm') || name.endsWith('.html')) return 'photoshop';
  return undefined;
}

/** Run the importer for a detected format. */
export function importFile(format: ImporterId, text: string, platform: Platform, knownIds?: ReadonlySet<string>): ImportResult | { readonly unsupported: string } {
  switch (format) {
    case 'vscode':
      return importVSCodeKeybindings(text, platform);
    case 'blender':
      return importBlenderKeymap(text, platform, knownIds ? { knownIds } : {});
    case 'photoshop':
      return { unsupported: 'Photoshop Summarize import needs a real export to build against (phase 7, pending).' };
  }
}
