import { defineConfig } from 'orval';

/**
 * OpenAPI codegen — same setup as the POS web app.
 * Input: ./openapi.json (copy of the API spec). Output: TanStack Query hooks in
 * src/api/generated, routed through the axios mutator at src/api/mutator.ts.
 * Regenerate with `npm run generate:api`. Never hand-edit src/api/generated.
 */
export default defineConfig({
  staff: {
    input: { target: './openapi.json' },
    output: {
      mode: 'tags-split',
      target: './src/api/generated',
      schemas: './src/api/generated/model',
      client: 'react-query',
      httpClient: 'axios',
      clean: true,
      override: {
        mutator: { path: './src/api/mutator.ts', name: 'apiRequest' },
        query: { useQuery: true, useInfinite: false, signal: true },
      },
    },
  },
});
