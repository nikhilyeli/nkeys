import { loadBundledPacks, PackStore } from '@nkeys/catalog';
import { Engine, type BadgeModel, type Platform } from '@nkeys/core';
import { describe, expect, it } from 'vitest';
import { DEMO_APP_ID, demoScript } from '../src/main/demoScript.ts';

function play(platform: Platform): BadgeModel[] {
  const store = new PackStore();
  store.setLayer('bundled', loadBundledPacks().packs);
  const engine = new Engine({ platform });
  engine.setPack(store.active(DEMO_APP_ID) ?? null);
  const out = demoScript(platform).steps.flatMap((s): BadgeModel[] => {
    if ('pack' in s) {
      engine.setPack(store.active(s.pack) ?? null);
      return [];
    }
    if ('mode' in s) {
      engine.setDisplayMode(s.mode);
      return [];
    }
    if ('mouse' in s) return engine.handleMouse({ ...s.mouse, time: s.at });
    return engine.handle({ ...s.event, time: s.at });
  });
  return out.filter((b) => !b.pending && !b.dismiss); // waiting cards (D26) are tested in core
}

describe.each<Platform>(['win', 'mac', 'linux'])('demo script on %s', (platform) => {
  const badges = play(platform);

  it('shows the scripted Photoshop shortcuts in order', () => {
    expect(badges.map((b) => b.action ?? `(${b.combo})`)).toEqual([
      'Duplicate Layer (New Layer via Copy)',
      'Free Transform',
      'Increase Brush Size',
      'Increase Brush Size',
      'Increase Brush Size',
      'Increase Brush Hardness',
      'Hand Tool (hold)',
      'Hand Tool (hold)',
      'Create Clipping Mask',
      '(Mod+Q)',
      'Format Document',
      'Toggle Terminal',
      ...Array.from({ length: 11 }, () => '(typing)'),
      '(Enter)',
      'Duplicate While Moving',
      'Duplicate While Moving',
      'Zoom',
      'Zoom',
      'Zoom',
      'Stamp Visible',
      // Ctrl + wheel during the ring's zoom scene (D27): Photoshop's horizontal scroll; Control on a Mac has no label
      ...Array<string>(2).fill(platform === 'mac' ? '(MacCtrl+Scroll)' : 'Scroll Left / Right'),
    ]);
  });

  it('counts the brush-size auto-repeat on one card', () => {
    const brush = badges.filter((b) => b.combo === 'BracketRight');
    expect(brush.map((b) => b.repeat)).toEqual([1, 2, 3]);
    expect(new Set(brush.map((b) => b.id)).size).toBe(1);
  });

  it('holds Space until release', () => {
    const space = badges.filter((b) => b.combo === 'Space');
    expect(space.map((b) => b.held)).toEqual([true, false]);
  });

  it('shows per-platform keys for VS Code', () => {
    expect(badges.find((b) => b.action === 'Format Document')?.columns).toEqual({
      win: ['Alt', 'Shift', 'F'],
      mac: ['⌥', '⇧', 'F'],
      linux: ['Ctrl', 'Shift', 'I'],
    });
    expect(badges.find((b) => b.action === 'Toggle Terminal')?.columns).toEqual({
      win: ['Ctrl', '`'],
      mac: ['⌃', '`'],
      linux: ['Ctrl', '`'],
    });
  });

  it('types "Hello nKeys" into one typing card in every-key mode', () => {
    const typing = badges.filter((b) => b.combo === 'typing');
    expect(typing.at(-1)?.typed).toBe('Hello nKeys');
    expect(new Set(typing.map((b) => b.id)).size).toBe(1);
  });

  it('shows Alt + drag held while dragging, then Alt + scroll on one card without a count', () => {
    const drag = badges.filter((b) => b.combo === 'Alt+Drag');
    expect(drag.map((b) => b.held)).toEqual([true, false]);
    expect(badges.filter((b) => b.combo === 'Alt+Scroll').map((b) => b.repeat)).toEqual([1, 1, 1]);
  });

  it('captures the mouse ring scenes from the ring window (D27)', () => {
    const ring = demoScript('win').shots.filter((s) => s.target === 'pointer').map((s) => s.name);
    expect(ring).toEqual(['ring-double-click', 'ring-right-button', 'ring-drag', 'ring-scroll', 'ring-zoom']);
  });

  it('uses the same neutral combos on every platform', () => {
    expect(badges[0]).toMatchObject({ combo: 'Mod+J', columns: { win: ['Ctrl', 'J'], mac: ['⌘', 'J'] } });
  });
});

describe('demo script', () => {
  it('names a screenshot for each scene, in time order, within the loop', () => {
    const { shots, loopMs, steps } = demoScript('win');
    expect(shots.length).toBeGreaterThanOrEqual(6);
    const times = shots.map((s) => s.at);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(Math.max(...times, ...steps.map((s) => s.at))).toBeLessThan(loopMs);
    expect(new Set(shots.map((s) => s.name)).size).toBe(shots.length);
  });
});
