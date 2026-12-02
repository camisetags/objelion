# Contributing

## Setup

Node.js 22 or newer.

```bash
npm ci
```

## Scripts

| Script | What it does |
|---|---|
| `npm test` | Unit and type tests with coverage (Vitest) |
| `npm run test:integration` | Redis tests; needs `REDIS_URL`, otherwise skipped |
| `npm run lint` | Biome lint and format check |
| `npm run format` | Apply Biome formatting |
| `npm run typecheck` | TypeScript, including `examples/` |
| `npm run build` | ESM + CJS + types into `dist/` (tsdown) |
| `npm run check:package` | Validate the published package (publint, attw) |

Run the Redis tests locally:

```bash
docker run -d --rm --name objelion-redis -p 6379:6379 redis:7
REDIS_URL=redis://localhost:6379 npm run test:integration
```

## Changes

- Write the failing test first.
- Every user-facing change needs a changeset: run `npx changeset` and describe the change for users.
- Merging to `master` releases automatically. Once CI passes (lint, types, tests, Redis), the `release` job runs. It applies pending changesets to bump the version and CHANGELOG and commits that to `master`. Then it publishes to npm with provenance any version npm doesn't have yet, and pushes the tag. A merge that doesn't change the version publishes nothing.
