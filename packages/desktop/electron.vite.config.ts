import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';

// Workspace packages ship TypeScript source, so bundle them instead of leaving them external.
const workspacePackages = ['@nkeys/core', '@nkeys/catalog', '@nkeys/importers'];

export default defineConfig({
  main: {
    build: {
      externalizeDeps: { exclude: workspacePackages },
      rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.ts') } },
    },
  },
  preload: {
    build: {
      // Sandboxed preloads can't load other local files: build each one standalone, with everything bundled.
      isolatedEntries: true,
      externalizeDeps: false,
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts'), manager: resolve(__dirname, 'src/preload/manager.ts') },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          manager: resolve(__dirname, 'src/renderer/manager.html'),
          pointer: resolve(__dirname, 'src/renderer/pointer.html'),
        },
      },
    },
  },
});
