<img style="width: 128px; height: 128px" src="website/static/favicon.svg" /><h1 style="font-size: 48px"><a href="https://rugplay.com">Rugplay.com</a> - the fake crypto simulator.</h1>

[Privacy Policy](https://rugplay.com/legal/privacy) | [Terms of Service](https://rugplay.com/legal/terms) | [License](LICENSE) | [YouTube video](https://www.youtube.com/watch?v=nRUkvPMphRc)

## About

Rugplay is a realistic cryptocurrency trading simulator that lets you experience the risks and mechanics of decentralized exchanges without real financial consequences. Create coins, trade with liquidity pools, and learn about "rug pulls" in a... relatively safe environment :)

## Features

- 🪙 Create coins
- 🟢 Buy coins
- 🔴 Sell coins
- ⚖️ Predict on questions (similar to Polymarket)
- 🎲 Play arcade games
- 📊 View a Treemap graph of the entire market
- 🏆 Compete on leaderboards

![Preview 2](github_assets/preview2.png)
![Preview](github_assets/preview.png)

## Development Setup

### Prerequisites

- [Node.js](https://nodejs.org/) (LTS recommended)
- [Bun](https://bun.sh/) (WebSocket server)
- [Docker](https://www.docker.com/) (local PostgreSQL and Redis)

### Local Development

1. Clone the repository:

   ```bash
   git clone https://github.com/outpoot/rugplay.git
   cd rugplay
   ```

2. Start local PostgreSQL and Redis:

   ```bash
   docker run -d --name rugplay-postgres -e POSTGRES_USER=pguser -e POSTGRES_PASSWORD=pgpass -e POSTGRES_DB=rugplay -p 5432:5432 -v rugplay_pgdata:/var/lib/postgresql/data pgvector/pgvector:pg16
   docker run -d --name rugplay-redis -p 6379:6379 -v rugplay_redisdata:/data redis:8-alpine redis-server --save 60 1
   ```

3. Create a Discord application in the [Discord Developer Portal](https://discord.com/developers/applications). Add `http://localhost:5173/api/auth/callback/discord` as an OAuth2 redirect URL. Discord must provide an email address for each user.

4. Copy `website/.env.example` to `website/.env`. For local development, set:

   ```ini
   DATABASE_URL=postgresql://pguser:pgpass@localhost:5432/rugplay
   REDIS_URL=redis://localhost:6379
   PUBLIC_BETTER_AUTH_URL=http://localhost:5173
   PUBLIC_WEBSOCKET_URL=ws://localhost:8080
   ```

   Fill in the Discord client ID and secret, plus Backblaze B2 credentials for image uploads. `OPENROUTER_API_KEY` is optional; AI-assisted prediction features will be unavailable without it.

5. Install dependencies and migrate the database:

   ```bash
   cd website
   npm install
   npm run db:migrate
   cd websocket
   bun install
   ```

6. Start the WebSocket server with `bun run src/main.ts` from `website/websocket`. In a second terminal, start the website with `npm run dev` from `website`. Visit http://localhost:5173.

## Single-Server Deployment (Docker)

The included Docker Compose setup runs the website, WebSocket server, PostgreSQL, and Redis on one Linux server. You can use the host-installed Cloudflare Tunnel or enable the optional Caddy profile for direct HTTPS.

1. Point DNS A records for `your-domain.com` and `ws.your-domain.com` to the server. Allow inbound TCP ports 80 and 443 (and UDP 443 for HTTP/3).
2. Install Docker Engine with the Compose plugin, clone this repository, and copy the environment template:

   ```bash
   git clone https://github.com/outpoot/rugplay.git
   cd rugplay
   cp website/.env.example website/.env
   ```

3. Edit `website/.env`:
   - Set `DOMAIN`, `PUBLIC_BETTER_AUTH_URL=https://your-domain.com`, and `PUBLIC_WEBSOCKET_URL=wss://ws.your-domain.com`.
   - Set a strong alphanumeric `POSTGRES_PASSWORD`, and use the same password in `DATABASE_URL`.
   - Generate `PRIVATE_BETTER_AUTH_SECRET` with `openssl rand -hex 32`.
   - Add your Discord client ID and secret. Register `https://your-domain.com/api/auth/callback/discord` in the Discord Developer Portal.
   - Add Backblaze B2 credentials for image uploads. `OPENROUTER_API_KEY` is optional.

4. Start the stack with Caddy:

   ```bash
   docker compose --env-file website/.env --profile direct up -d --build
   docker compose --env-file website/.env --profile direct ps
   ```

   Database migrations run automatically before the app starts. The cleanup migration preserves any non-empty legacy gem transaction table and stops with an error so its records can be archived first. Once Caddy has obtained certificates, visit `https://your-domain.com`.

5. View app logs with `docker compose --env-file website/.env logs -f app`. To deploy updates, run `git pull` followed by the `up -d --build` command above. PostgreSQL, Redis, and Caddy state persist in Docker volumes. **Do not run `docker compose down -v` unless you intend to delete that data.**

### Deploying with Cloudflare Tunnel

Use the `cloudflared` service already running on the host; no tunnel token is needed in this repository. The Compose file publishes the app and WebSocket on host loopback, using `APP_HOST_PORT` (default `32123`) and `WEBSOCKET_HOST_PORT` (default `32124`). It does not start Caddy unless the `direct` profile is enabled.

1. In `website/.env`, set `PUBLIC_BETTER_AUTH_URL=https://your-domain.com` and `PUBLIC_WEBSOCKET_URL=wss://ws.your-domain.com`.
2. In your existing Cloudflare Tunnel configuration, route the public hostnames to these local services:
   - `your-domain.com` → `http://localhost:32123`
   - `ws.your-domain.com` → `http://localhost:32124`
3. Start the stack without the `direct` profile:

   ```bash
   docker compose --env-file website/.env up -d --build
   ```

The host's `cloudflared` process can reach the published loopback ports; no inbound firewall ports are needed. Register `https://your-domain.com/api/auth/callback/discord` in Discord. For updates, run `git pull` and repeat the same Compose command.

### Deploying with Coolify

Use the dedicated [`docker-compose.coolify.yml`](docker-compose.coolify.yml) file. It leaves HTTP routing to Coolify's proxy, so it does not bind ports 80/443 or require Caddy.

1. In Coolify, create a Docker Compose application from this Git repository. Set the base directory to `/` and the Compose file to `docker-compose.coolify.yml`. Enable automatic deployments for your branch.
2. Provide PostgreSQL and Redis externally; this Compose file does not create either service. Add the environment variables declared in the Compose file in Coolify's **Environment Variables** page. Set `DATABASE_URL` and `REDIS_URL` to the connection URLs for your external services, reachable from the app containers. Use the other application credentials from `website/.env.example`.
   - Set `PORT` to the app's internal listening port (defaults to `3000`); the app listens on that port and the Compose service exposes it to Coolify's proxy.
   - Mark credentials and secrets as secret variables in Coolify. `OPENROUTER_API_KEY` is optional.
3. Configure the Discord callback URL as `https://your-domain.com/api/auth/callback/discord`.
4. In **Domains**, route `https://your-domain.com` to service `app`, setting its internal port to the value of `PORT` (or `3000`), and `https://ws.your-domain.com` to service `websocket` on port `8080`. In the environment variables, set `PUBLIC_BETTER_AUTH_URL=https://your-domain.com` and `PUBLIC_WEBSOCKET_URL=wss://ws.your-domain.com`.
5. Deploy once in Coolify. After that, push changes to the connected branch to trigger automatic deployments. The one-command redeploy is:

   ```bash
   git push origin main
   ```

Change `main` if Coolify is configured to deploy a different branch. PostgreSQL and Redis data remain managed by your external services.

### Granting Admin Access

After signing in once with Discord, connect to the database:

```bash
docker compose --env-file website/.env exec postgres psql -U rugplay_user -d rugplay
```

Replace the username and database if you changed them in `website/.env`, then run:

```sql
UPDATE "user"
SET is_admin = TRUE
WHERE email = 'your-discord-email@example.com'
RETURNING id, username, email, is_admin;
```

Sign out and back in for the change to take effect. Set `is_admin = FALSE` to revoke access.

## License

This project is licensed under the **Creative Commons Attribution-NonCommercial 4.0 International** License (**CC BY-NC 4.0**). See the [LICENSE](LICENSE) file for details.
