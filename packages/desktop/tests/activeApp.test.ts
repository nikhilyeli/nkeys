import { loadBundledPacks, PackStore } from '@nkeys/catalog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveAppWatcher, identify, sameApp, type ForegroundIdentity } from '../src/main/activeApp.ts';
import { PackSelector } from '../src/main/packSelector.ts';

const win = (path: string, pid = 100) => ({ platform: 'windows' as const, owner: { name: 'x', processId: pid, path } });
const mac = (bundleId: string, pid = 100) => ({ platform: 'macos' as const, owner: { name: 'x', processId: pid, bundleId } });
const linux = (name: string, pid = 100) => ({ platform: 'linux' as const, owner: { name, processId: pid } });

describe('identify', () => {
  it('uses the exe name on Windows, without the path', () => {
    expect(identify(win('C:\\Program Files\\Adobe\\Photoshop 2026\\Photoshop.exe'))).toEqual({ platform: 'win', exe: 'Photoshop.exe', pid: 100 });
  });

  it('uses the bundle id on macOS and WM_CLASS on Linux', () => {
    expect(identify(mac('com.adobe.Photoshop'))).toEqual({ platform: 'mac', bundleId: 'com.adobe.Photoshop', pid: 100 });
    expect(identify(linux('code'))).toEqual({ platform: 'linux', wmClass: 'code', pid: 100 });
  });

  it('returns undefined when nothing is focused or the result is incomplete', () => {
    expect(identify(undefined)).toBeUndefined();
    expect(identify({ platform: 'windows', owner: { name: 'x', processId: 1 } })).toBeUndefined();
    expect(identify(mac(''))).toBeUndefined();
  });

  it('never carries the window title', () => {
    const withTitle = { ...win('C:\\a\\Code.exe'), title: 'secret.txt — Visual Studio Code' };
    expect(JSON.stringify(identify(withTitle))).not.toMatch(/secret/);
  });

  it('compares identities by app and process', () => {
    const a: ForegroundIdentity = { platform: 'win', exe: 'Code.exe', pid: 1 };
    expect(sameApp(a, { ...a })).toBe(true);
    expect(sameApp(a, { ...a, pid: 2 })).toBe(false);
    expect(sameApp(a, undefined)).toBe(false);
    expect(sameApp(undefined, undefined)).toBe(true);
  });
});

describe('PackSelector', () => {
  const store = new PackStore();
  store.setLayer('bundled', loadBundledPacks().packs);
  const OWN_PID = 4242;
  const ps = identify(win('C:\\Adobe\\Photoshop.exe', 10));
  const code = identify(win('C:\\VS\\Code.exe', 20));
  const edge = identify(win('C:\\Edge\\msedge.exe', 30));

  it('automatic mode follows the focused app', () => {
    const s = new PackSelector(store, { mode: 'auto' }, OWN_PID);
    expect(s.foreground(ps)).toEqual({ packId: 'adobe.photoshop', appName: 'Adobe Photoshop', source: 'detected' });
    expect(s.foreground(code)).toEqual({ packId: 'microsoft.vscode', appName: 'Visual Studio Code', source: 'detected' });
  });

  it('an app without a pack shows keycaps only', () => {
    const s = new PackSelector(store, { mode: 'auto' }, OWN_PID);
    s.foreground(ps);
    expect(s.foreground(edge)).toEqual({ packId: null, source: 'none' });
  });

  it('reports no change when the pack stays the same', () => {
    const s = new PackSelector(store, { mode: 'auto' }, OWN_PID);
    s.foreground(ps);
    expect(s.foreground(identify(win('C:\\Other\\Photoshop.exe', 11)))).toBeNull();
  });

  it('ignores nKeys itself and failed detections, keeping the last pack', () => {
    const s = new PackSelector(store, { mode: 'auto' }, OWN_PID);
    s.foreground(ps);
    expect(s.foreground(identify(win('C:\\nkeys\\electron.exe', OWN_PID)))).toBeNull();
    expect(s.foreground(undefined)).toBeNull();
    expect(s.current.packId).toBe('adobe.photoshop');
  });

  it('a pinned pack wins over detection', () => {
    const s = new PackSelector(store, { mode: 'pinned', packId: 'microsoft.vscode' }, OWN_PID);
    expect(s.current).toEqual({ packId: 'microsoft.vscode', appName: 'Visual Studio Code', source: 'pinned' });
    expect(s.foreground(ps)).toBeNull();
  });

  it('pinning "none" shows keycaps only everywhere', () => {
    const s = new PackSelector(store, { mode: 'pinned', packId: null }, OWN_PID);
    expect(s.foreground(ps)).toBeNull();
    expect(s.current).toEqual({ packId: null, source: 'pinned' });
  });

  it('switching back to automatic uses the last focused app', () => {
    const s = new PackSelector(store, { mode: 'pinned', packId: null }, OWN_PID);
    s.foreground(code);
    expect(s.setChoice({ mode: 'auto' })).toEqual({ packId: 'microsoft.vscode', appName: 'Visual Studio Code', source: 'detected' });
    expect(s.choice).toEqual({ mode: 'auto' });
  });

  it('a pin to an unknown pack falls back to keycaps only', () => {
    const s = new PackSelector(store, { mode: 'pinned', packId: 'nope.app' }, OWN_PID);
    expect(s.current).toEqual({ packId: null, source: 'pinned' });
  });
});

describe('ActiveAppWatcher', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('polls, and reports only when the focused app changes', async () => {
    const sequence = [win('C:\\a\\Photoshop.exe', 1), win('C:\\a\\Photoshop.exe', 1), win('C:\\a\\Code.exe', 2)];
    let i = 0;
    const changes: (ForegroundIdentity | undefined)[] = [];
    const watcher = new ActiveAppWatcher({
      detect: async () => sequence[Math.min(i++, sequence.length - 1)],
      onChange: (fg) => changes.push(fg),
      intervalMs: 500,
    });
    watcher.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(500);
    watcher.stop();
    expect(changes.map((c) => c?.exe)).toEqual(['Photoshop.exe', 'Code.exe']);
  });

  it('never runs two detections at once', async () => {
    let running = 0;
    let maxRunning = 0;
    const watcher = new ActiveAppWatcher({
      detect: async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 1_200));
        running--;
        return win('C:\\a\\Code.exe');
      },
      onChange: () => {},
      intervalMs: 500,
    });
    watcher.start();
    await vi.advanceTimersByTimeAsync(5_000);
    watcher.stop();
    expect(maxRunning).toBe(1);
  });

  it('keeps polling after a detection error and reports each distinct error once', async () => {
    let n = 0;
    const errors: string[] = [];
    const changes: unknown[] = [];
    const watcher = new ActiveAppWatcher({
      detect: async () => {
        n++;
        if (n <= 3) throw new Error('xprop not found');
        return linux('code');
      },
      onChange: (fg) => changes.push(fg),
      onError: (e) => errors.push(e),
      intervalMs: 500,
    });
    watcher.start();
    await vi.advanceTimersByTimeAsync(2_500);
    watcher.stop();
    expect(errors).toEqual(['xprop not found']);
    expect(changes).toHaveLength(1);
  });

  it('stops polling when stopped', async () => {
    const detect = vi.fn(async () => undefined);
    const watcher = new ActiveAppWatcher({ detect, onChange: () => {}, intervalMs: 500 });
    watcher.start();
    await vi.advanceTimersByTimeAsync(0);
    watcher.stop();
    const calls = detect.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(detect.mock.calls.length).toBe(calls);
  });
});
