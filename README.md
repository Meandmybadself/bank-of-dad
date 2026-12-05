# Bank of Benwald

Bank of Benwald is a browser-based allowance tracker built with [Lit](https://lit.dev/) that helps parents model savings, interest, and spending habits for their kids. The project is currently a small static prototype and will grow into a full TypeScript application as the scaffolding lands.

## Features
- Authenticate as the household admin and persist simple sessions in local storage.
- Manage multiple child accounts, including deposits, withdrawals, and running balances.
- Track transaction history with contextual memos so kids understand each change.
- Estimate and apply configurable interest payouts to reinforce savings habits.
- Edit the "parent" profile and credentials directly from the UI.

## Tech Stack
- [Lit](https://lit.dev/) custom elements rendered as a single-page experience.
- Vanilla Web Components served from a static `index.html` entry point.
- A Cloudflare Worker (`worker/index.js`) serves the static site from `public/` and a small `/api` backed by D1, so accounts and login are shared between devices.

## Project Structure
```
.
├── public/             # Static site (index.html, src/, assets/) served by the Worker
├── worker/index.js     # Worker: /api + D1 persistence
├── wrangler.jsonc
├── AGENTS.md           # Notes for collaborators experimenting with the codebase
└── README.md
```
As the domain model expands, prefer placing feature-specific logic under `src/accounts`, `src/ledger`, and `src/ui`, with shared utilities in `src/lib/` and contract types in `src/contracts/`.

## Local Development
```bash
npm install
npm run dev   # wrangler dev, with a local D1 database, on http://localhost:8787
```
Default login is `dad` / `bank-of-dad`; change it from the profile panel after the first login (it is stored, hashed, in D1).

## Deployment
Pushing to `main` runs `.github/workflows/deploy.yml`, which runs `wrangler deploy`. The D1 database is created automatically on the first deploy. Add these repository secrets first:
- `CLOUDFLARE_API_TOKEN` — token with *Workers Scripts: Edit* and *D1: Edit* (the "Edit Cloudflare Workers" template plus D1).
- `CLOUDFLARE_ACCOUNT_ID`

Data is one shared store with optimistic revisions: if two people save at the same moment, the later save is rejected and the app reloads the latest data. The app also refreshes every 20 seconds and when the tab regains focus.

We plan to add a `package.json` that wires up the following scripts once the TypeScript toolchain lands:
- `npm run dev` — Start the watched development server
- `npm run build` — Produce the production bundle and surface type errors
- `npm run lint` — Run ESLint with the React, Testing Library, and security plugins
- `npm run test` — Execute unit tests (Vitest/Jest + Testing Library)
- `npm run check` — Meta-task that runs lint, type-check, and test in sequence

## Testing
Unit specs should live next to their modules as `*.spec.ts` files, while higher-level flows and e2e journeys belong in `tests/e2e/*.spec.ts`. Target ≥80% statement coverage in the `accounts` and `ledger` areas. Snapshot tests are fine when paired with behavioral assertions. Run the planned `npm run check` command locally before opening a pull request.

## Configuration & Security
- Store secrets in `.env.local` or `.env.test` (never commit them). Document required variables in `docs/configuration.md` and provide safe defaults via `.env.example`.
- Rotate tokens before sharing debugging artifacts, and audit dependencies periodically (e.g., `npm audit resolve`).

## Contributing
Follow Conventional Commits (`feat:`, `fix:`, `chore:`) and keep each change focused. Every PR should include a short summary, verification steps, linked issues, and before/after screenshots for UI tweaks. Request review after CI passes and tag at least one maintainer.

Ready to help build the family bank of the future—just clone the repo, spin up a static server, and start iterating.
