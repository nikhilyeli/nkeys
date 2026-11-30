import { describe, expect, it } from 'vitest';
import { guidanceFor, hookPreflight } from '../src/main/preflight.ts';

describe('hookPreflight', () => {
  it('is ready on Windows', () => {
    expect(hookPreflight({ platform: 'win', env: {}, accessibilityTrusted: false })).toEqual({ kind: 'ready' });
  });

  it('is ready on macOS once Accessibility is granted', () => {
    expect(hookPreflight({ platform: 'mac', env: {}, accessibilityTrusted: true })).toEqual({ kind: 'ready' });
  });

  it('needs permission on macOS without Accessibility', () => {
    expect(hookPreflight({ platform: 'mac', env: {}, accessibilityTrusted: false })).toEqual({ kind: 'mac-permission' });
  });

  it('is ready on Linux X11', () => {
    expect(hookPreflight({ platform: 'linux', env: { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' }, accessibilityTrusted: false })).toEqual({
      kind: 'ready',
    });
  });

  it('flags Wayland and says whether XWayland lets us try', () => {
    expect(hookPreflight({ platform: 'linux', env: { XDG_SESSION_TYPE: 'wayland', DISPLAY: ':0' }, accessibilityTrusted: false })).toEqual({
      kind: 'wayland',
      canTry: true,
    });
    expect(hookPreflight({ platform: 'linux', env: { WAYLAND_DISPLAY: 'wayland-0' }, accessibilityTrusted: false })).toEqual({
      kind: 'wayland',
      canTry: false,
    });
  });

  it('trusts an explicit x11 session over a stray WAYLAND_DISPLAY', () => {
    expect(
      hookPreflight({ platform: 'linux', env: { XDG_SESSION_TYPE: 'x11', WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }, accessibilityTrusted: false }),
    ).toEqual({ kind: 'ready' });
  });
});

describe('guidanceFor', () => {
  it('macOS permission guidance names both settings and links to Accessibility', () => {
    const g = guidanceFor({ kind: 'mac-permission' });
    expect(g.message).toMatch(/Accessibility/);
    expect(g.detail).toMatch(/Input Monitoring/);
    expect(g.detail).toMatch(/terminal/i);
    expect(g.settingsUrl).toMatch(/^x-apple\.systempreferences:.*Privacy_Accessibility/);
  });

  it('Wayland guidance points to an X11 session and demo mode', () => {
    const g = guidanceFor({ kind: 'wayland', canTry: true });
    expect(g.detail).toMatch(/X11|Xorg/);
    expect(g.detail).toMatch(/demo/i);
    expect(g.settingsUrl).toBeUndefined();
  });

  it('start failure guidance includes the error and, on macOS, Input Monitoring', () => {
    const g = guidanceFor({ kind: 'start-failed', error: 'boom', platform: 'mac' });
    expect(g.detail).toMatch(/boom/);
    expect(g.detail).toMatch(/Input Monitoring/);
    expect(guidanceFor({ kind: 'start-failed', error: 'boom', platform: 'win' }).detail).toMatch(/administrator/);
  });
});
