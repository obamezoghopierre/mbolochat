import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Les DTO portent les décorateurs class-validator : `Reflect.getMetadata` doit
    // exister avant le chargement du premier DTO importé directement par une spec
    // (`src/publications/dto/media-edit.dto.spec.ts`), sans passer par Nest.
    setupFiles: ['reflect-metadata'],
    include: ['**/*.spec.ts'],
    passWithNoTests: true,
  },
});
