# Rugplay — unofficial fork

> [!WARNING]
> **This is an unofficial, privately maintained fork of the original Rugplay. Forking or deploying this repository is not recommended.**
>
> This fork is maintained for a specific instance and has its own gameplay changes, database migrations, and deployment configuration. It is independent of the original Rugplay team and does not offer support for third-party forks or installations.
>
> For the original project, see [outpoot/rugplay](https://github.com/outpoot/rugplay). To play the official version, visit [rugplay.com](https://rugplay.com).

## About this fork

Rugplay is a multiplayer crypto trading simulator that uses fictional money. Players can launch coins, trade against liquidity pools, track their portfolios, and compete in arcade games and ranked seasons.

This fork adds to that simulator with automated traders, an Earn page with allowances and savings, custom profile badges and cosmetics, and admin tools for managing users and settling closed markets. The stock-ticker listings are synthetic game assets and do not use live stock prices or represent ownership in real companies.

## Repository layout

| Path | Purpose |
| --- | --- |
| [`website/`](website) | SvelteKit app, API routes, and game logic |
| [`website/drizzle/`](website/drizzle) | PostgreSQL migrations |
| [`website/websocket/`](website/websocket) | Bun WebSocket service for live trades and notifications |

The Compose files and build workflow are kept for this fork’s own infrastructure.

## Local development

These steps are for working on an existing checkout locally. Use Node.js 24, npm, Bun, PostgreSQL, and Redis.

1. Start PostgreSQL and Redis. For example, with Docker:

   ```bash
   docker run -d --name rugplay-dev-postgres -e POSTGRES_USER=rugplay -e POSTGRES_PASSWORD=rugplay_dev -e POSTGRES_DB=rugplay -p 127.0.0.1:5432:5432 pgvector/pgvector:pg16
   docker run -d --name rugplay-dev-redis -p 127.0.0.1:6379:6379 redis:8-alpine
   ```

2. Copy [`website/.env.example`](website/.env.example) to `website/.env` and set the local service URLs:

   ```ini
   DATABASE_URL=postgresql://rugplay:rugplay_dev@localhost:5432/rugplay
   REDIS_URL=redis://localhost:6379
   PUBLIC_BETTER_AUTH_URL=http://localhost:5173
   PUBLIC_WEBSOCKET_URL=ws://localhost:8080
   BOTS_ENABLED=false
   ```

   Fill in the Discord OAuth credentials and `PRIVATE_BETTER_AUTH_SECRET`. Register `http://localhost:5173/api/auth/callback/discord` as the callback URL in the Discord Developer Portal. Configure S3-compatible storage to test image uploads.

3. Install the app dependencies, apply migrations, and start the dev server:

   ```bash
   cd website
   npm ci
   npm run db:migrate
   npm run dev
   ```

4. In a second terminal, from the repository root, start the WebSocket service:

   ```bash
   cd website/websocket
   bun install
   PORT=8080 bun run src/main.ts
   ```

Open [localhost:5173](http://localhost:5173). Run `npm run check` from `website/` to check Svelte and TypeScript changes.

## Credits and license

Original Rugplay by [outpoot](https://github.com/outpoot/rugplay). This repository uses the [Creative Commons Attribution-NonCommercial 4.0 International license](LICENSE).
