import { defineConfig } from 'tsup';
export default defineConfig({
  entry: [
    'apps/server/src/main.ts',
    'apps/server/src/password-cli.ts',
    'apps/server/src/backup-cli.ts',
    'apps/server/src/restore-cli.ts',
  ],
  outDir: 'apps/server/dist',
  format: ['esm'],
  target: 'node24',
  sourcemap: true,
  clean: true,
  noExternal: ['@absolute/domain', '@absolute/contracts'],
});
