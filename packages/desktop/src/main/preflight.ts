import type { Platform } from '@nkeys/core';

/** Pure checks before starting the global keyboard hook (PLAN §10: macOS permissions, Wayland). */

export type Preflight =
  | { readonly kind: 'ready' }
  | { readonly kind: 'mac-permission' }
  /** `canTry`: an X server (XWayland) is present, so X11 apps may still be seen. */
  | { readonly kind: 'wayland'; readonly canTry: boolean };

export type HookProblem = Exclude<Preflight, { kind: 'ready' }> | { readonly kind: 'start-failed'; readonly error: string; readonly platform: Platform };

export interface PreflightInput {
  readonly platform: Platform;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** macOS: `systemPreferences.isTrustedAccessibilityClient(false)`. Ignored elsewhere. */
  readonly accessibilityTrusted: boolean;
}

export function hookPreflight({ platform, env, accessibilityTrusted }: PreflightInput): Preflight {
  if (platform === 'mac' && !accessibilityTrusted) return { kind: 'mac-permission' };
  if (platform === 'linux') {
    const session = env['XDG_SESSION_TYPE']?.toLowerCase();
    const wayland = session === 'wayland' || (session !== 'x11' && Boolean(env['WAYLAND_DISPLAY']));
    if (wayland) return { kind: 'wayland', canTry: Boolean(env['DISPLAY']) };
  }
  return { kind: 'ready' };
}

export interface Guidance {
  readonly title: string;
  readonly message: string;
  readonly detail: string;
  /** Deep link to the relevant system settings page, if there is one. */
  readonly settingsUrl?: string;
}

const MAC_ACCESSIBILITY_URL = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';

export function guidanceFor(problem: HookProblem): Guidance {
  switch (problem.kind) {
    case 'mac-permission':
      return {
        title: 'nKeys needs Accessibility access',
        message: 'Allow nKeys in System Settings › Privacy & Security › Accessibility so it can see keyboard shortcuts.',
        detail:
          'Some macOS versions also need nKeys under Input Monitoring. When running from source, allow the terminal or Electron app instead. ' +
          'nKeys starts listening as soon as access is granted. Keystrokes never leave this Mac and are never saved.',
        settingsUrl: MAC_ACCESSIBILITY_URL,
      };
    case 'wayland':
      return {
        title: 'Keyboard capture is limited on Wayland',
        message: problem.canTry
          ? 'This is a Wayland session. nKeys can only see shortcuts typed into X11 (XWayland) apps.'
          : 'This is a Wayland session without XWayland, so nKeys cannot see keyboard shortcuts.',
        detail: 'For full support, log in with an X11 session (often called "Xorg" on the login screen). You can still try the overlay with demo mode (npm run demo).',
      };
    case 'start-failed': {
      const hint =
        problem.platform === 'mac'
          ? 'Check that nKeys is allowed under both Accessibility and Input Monitoring in System Settings › Privacy & Security, then restart it.'
          : problem.platform === 'win'
            ? 'If the app you are recording runs as administrator, run nKeys as administrator too.'
            : 'nKeys needs an X11 session with the XTest extension.';
      return {
        title: 'nKeys could not start listening to the keyboard',
        message: 'The keyboard hook failed to start.',
        detail: `${hint}\n\nError: ${problem.error}`,
        ...(problem.platform === 'mac' ? { settingsUrl: MAC_ACCESSIBILITY_URL } : {}),
      };
    }
  }
}
