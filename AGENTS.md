<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Outearn project notes

- Checks: `npm run lint`, `npm run typecheck`, `npm test` (Vitest), `npm run test:e2e` (Playwright, Edge channel, replay model on port 3200), `npm run build`.
- The calculator (`src/lib/engine`) does all money maths with decimal.js; the model never calculates.
- After changing a public PDF or an authored fixture, run `node scripts/build-fixtures.mjs` to regenerate `public/examples/*/pages.json` and `tests/fixtures/model-responses/`.
- Never commit `.env.local`, uploaded contracts, or model credentials.
