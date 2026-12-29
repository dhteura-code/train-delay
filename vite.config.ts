import { defineConfig } from 'vitest/config';

// Relative paths, so the built app works from any folder of any host.
export default defineConfig({ base: './', test: { include: ['tests/**/*.test.ts'] } });
