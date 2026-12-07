import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages under any repo name or custom domain.
// The game builds into dist/play/; scripts/assembleSite.mjs puts the website (site/) at dist/.
export default defineConfig({
  base: './',
  build: { target: 'es2022', outDir: 'dist/play', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as never);
