import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  outDir: 'dist',
  clean: true,
  dts: true,
  fixedExtension: true,
  publint: true,
  deps: {
    neverBundle: ['@playwright/test'],
  },
  onSuccess() {
    const dmts = resolve('dist', 'index.d.mts');
    const dts = resolve('dist', 'index.d.ts');
    if (existsSync(dmts) && !existsSync(dts)) {
      copyFileSync(dmts, dts);
    }
  },
});
