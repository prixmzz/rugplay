# Rugplay Website

The website is built with SvelteKit. For complete local development and single-server Docker deployment instructions, see the repository [README](../README.md).

## Local Development

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL`, `REDIS_URL`, `PUBLIC_BETTER_AUTH_URL=http://localhost:5173`, `PUBLIC_WEBSOCKET_URL=ws://localhost:8080`, and your Discord OAuth credentials.
3. Configure Backblaze B2 for image uploads. `OPENROUTER_API_KEY` is optional and enables AI-assisted prediction features.
4. Install dependencies and migrate the database:

   ```bash
   npm install
   npm run db:migrate
   ```

5. Start the website with `npm run dev`. Run the WebSocket server separately as documented in the repository README.
