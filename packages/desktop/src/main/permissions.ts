import { dialog, shell, systemPreferences } from 'electron';
import type { Guidance } from './preflight';

/** macOS Accessibility trust. `prompt` also asks macOS to show its own permission prompt. Always true elsewhere. */
export function accessibilityTrusted(prompt = false): boolean {
  if (process.platform !== 'darwin') return true;
  return systemPreferences.isTrustedAccessibilityClient(prompt);
}

/** Show guidance without blocking the app; offers to open the relevant settings page. */
export async function showGuidance(guidance: Guidance): Promise<void> {
  const buttons = guidance.settingsUrl ? ['Open System Settings', 'Not now'] : ['OK'];
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: guidance.title,
    message: guidance.message,
    detail: guidance.detail,
    buttons,
    defaultId: 0,
    noLink: true,
  });
  if (guidance.settingsUrl && response === 0) await shell.openExternal(guidance.settingsUrl);
}

/** Resolve once Accessibility is granted, checking every `intervalMs`. */
export function waitForAccessibility(intervalMs = 2_000): Promise<void> {
  return new Promise((resolve) => {
    const check = (): void => {
      if (accessibilityTrusted(false)) resolve();
      else setTimeout(check, intervalMs);
    };
    check();
  });
}
