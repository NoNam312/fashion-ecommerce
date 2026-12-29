# Y2K Fit Room

Working title. An online clothing store where shoppers dress a living 3D character before they buy.

The full brief is in [CLAUDE.md](CLAUDE.md). Current progress is in [docs/phase-0.md](docs/phase-0.md).

## Run it

Needs Node 24+, pnpm, and Chrome for the browser tests.

```
pnpm install
pnpm dev
```

| Command | Does |
|---|---|
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests |
| `pnpm e2e` | Builds with the test clothes switched on, then runs browser tests at desktop and phone sizes |
| `pnpm models:test` | Re-creates the plain test clothes used to check swapping |
| `pnpm models:drape` | Cuts, sews and drapes the garments modelled from real listings (about a minute) |
| `pnpm poster` | Re-captures the still image shown without 3D (needs `pnpm dev` running) |
