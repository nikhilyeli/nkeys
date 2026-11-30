/**
 * Whether the OS has Sticky Keys turned on (D26), so the engine can combine a tapped modifier with the next key the
 * same way the OS does. Reads settings only; nothing here sees keystrokes.
 */

import { execFile } from 'node:child_process';
import type { Platform } from '@nkeys/core';

/** SKF_STICKYKEYSON in the Windows StickyKeys flags. */
const SKF_STICKYKEYSON = 0x1;

/** Parse `reg query "HKCU\Control Panel\Accessibility\StickyKeys" /v Flags` output. Pure; exported for tests. */
export function parseWindowsStickyKeys(output: string): boolean | undefined {
  const match = /\bFlags\s+REG_\w+\s+(\S+)/i.exec(output);
  if (!match?.[1]) return undefined;
  const raw = match[1];
  const value = /^0x/i.test(raw) ? Number.parseInt(raw, 16) : Number.parseInt(raw, 10);
  return Number.isNaN(value) ? undefined : (value & SKF_STICKYKEYSON) !== 0;
}

/** Parse `defaults read com.apple.universalaccess stickyKey` (macOS) or `gsettings get … stickykeys-enable` (GNOME). */
export function parseBooleanSetting(output: string): boolean | undefined {
  const v = output.trim().toLowerCase();
  if (v === '1' || v === 'true') return true;
  if (v === '0' || v === 'false') return false;
  return undefined;
}

const COMMANDS: Record<Platform, { file: string; args: string[]; parse: (out: string) => boolean | undefined }> = {
  win: { file: 'reg', args: ['query', 'HKCU\\Control Panel\\Accessibility\\StickyKeys', '/v', 'Flags'], parse: parseWindowsStickyKeys },
  mac: { file: 'defaults', args: ['read', 'com.apple.universalaccess', 'stickyKey'], parse: parseBooleanSetting },
  linux: { file: 'gsettings', args: ['get', 'org.gnome.desktop.a11y.keyboard', 'stickykeys-enable'], parse: parseBooleanSetting },
};

/** Read the OS setting. Resolves to false when it can't be read (setting never written, not GNOME, …). */
export function readStickyKeys(platform: Platform): Promise<boolean> {
  const { file, args, parse } = COMMANDS[platform];
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 3_000, windowsHide: true }, (error, stdout) => {
      resolve(error ? false : (parse(String(stdout)) ?? false));
    });
  });
}

/** Follow the OS setting: read now and every `everyMs` (Sticky Keys can be toggled with five Shift presses). */
export function watchStickyKeys(platform: Platform, onChange: (on: boolean) => void, everyMs = 10_000): () => void {
  let last: boolean | undefined;
  let stopped = false;
  const check = async (): Promise<void> => {
    const on = await readStickyKeys(platform);
    if (!stopped && on !== last) {
      last = on;
      onChange(on);
    }
  };
  void check();
  const timer = setInterval(() => void check(), everyMs);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
