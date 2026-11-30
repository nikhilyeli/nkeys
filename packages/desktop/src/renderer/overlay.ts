import { isPlatform } from '@nkeys/core';

const platformEl = document.getElementById('platform');
if (platformEl) {
  const raw = window.nkeys.platform;
  const id = raw === 'win32' ? 'win' : raw === 'darwin' ? 'mac' : raw;
  platformEl.textContent = isPlatform(id) ? id : `${raw} (unsupported)`;
}
