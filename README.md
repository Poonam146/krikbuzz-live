# Krikbuzz Live

A simulated T20 match centre built with React, Tailwind, Vite, Express, PostgreSQL, native WebSockets (ws) and Gemini. The demo match alternates innings between Mumbai Meteors and Delhi Falcons.

## Run locally

Use Node 24 and npm. The backend needs an initialized PostgreSQL database with users, matches, balls and predictions, including the demo match. The chat table is created on first use. These steps assume the existing schema is available.

1. Run `npm ci` in the root and `npm ci --prefix backend` to install both sets of dependencies.
2. In backend/.env set DATABASE_URL, JWT_SECRET, GEMINI_API_KEY and GEMINI_MODEL. The configured model for the demo is gemini-3.5-flash-lite. Keep credentials out of source control.
3. Set VITE_USE_API=true in the root .env. Set it to false for the sample preview. Never expose secrets through VITE variables.
4. Run `npm run dev --prefix backend`. Wait for port 8080, then run `npm run dev` in a second terminal and open the URL printed by Vite.
5. Check `GET /api/health` for server readiness. The AI configuration flag at `GET /api/status` indicates key presence only.

## Match flow

The simulator attempts one delivery every three seconds. The match row lock serializes score updates and prediction writes. The server saves a delivery, updates the match and settles completed picks before broadcasting the committed ball. An admin can also request one delivery with POST /api/matches/demo/simulate.

The UI reads /api/matches and /api/matches/demo/balls?since=0 or a more recent cursor. It calculates player statistics from the current innings. The socket at /ws?matchId=demo&since=N replays deliveries after sequence N and queues concurrent updates during replay. The ready event marks the transition to live updates.

## Fan features

- Sign up or log in via POST /api/auth/signup or /api/auth/login. Protected calls use a Bearer token.
- POST /api/matches/demo/predictions accepts innings, over and bucket. Each user has one pick per over. The first delivery locks that over, including a wide. Buckets are 0-5, 6-10 and 11+. Exact picks earn 10 points, adjacent picks 3 and other picks 0.
- GET /api/matches/demo/predictions/me returns personal history. GET /api/matches/demo/leaderboard ranks users by points, sharing ranks on ties. The server broadcasts rankings at over and innings boundaries.
- GET and POST /api/matches/demo/chat read recent messages and submit text. Sending requires login. The server limits each user to five attempts per ten seconds. Blocked messages return 422. Unavailable moderation returns 503 and the message stays unpublished.
- POST /api/matches/demo/ask accepts a question. The server supplies stored innings facts to Gemini. If generation fails, supported questions use a data fallback. Commentary runs asynchronously. HTTP 429 triggers a cooldown and less frequent commentary requests. Match updates continue.

## WebSocket load test

Run `node backend/loadTest.cjs --start-server` from the root. The runner starts a backend if necessary and stops only its own child. Use the regular development server for a continuing demo. The test uses the configured database and simulator, so match state advances.

On 27 December 2026, the local backend connected to Neon and 50 clients reached ready. All received three consecutive deliveries. A reconnect using an earlier sequence replayed through #2114.

| Sequence | Recipients | First-to-last arrival gap |
| --- | --- | --- |
| 2112 | 50/50 | 3.3 ms |
| 2113 | 50/50 | 5.7 ms |
| 2114 | 50/50 | 2.9 ms |

These measurements compare arrival times in one local client process. Server-to-client latency and deployment performance remain unmeasured.

## Deployment notes

Build the UI with `npm run build`. Serve dist and reverse proxy /api and /ws to the backend on the same origin, including WebSocket upgrades. Run one persistent simulator instance and use HTTPS/WSS. Keep the database connection and Gemini credentials server-side.

## AI assistance log

- 24 December 2026 — ChatGPT drafted the React/Tailwind interface, sample data, API client and setup instructions. Earlier server drafts were excluded from the frontend milestone.
- 25–27 December 2026 — Poonam implemented and ran the project with ChatGPT guidance and generated code for backend routes, predictions, scorecards, WebSockets, Gemini and tests. ChatGPT also edited the server, middleware export, load runner, Gemini handling and documentation in VS Code. Poonam ran the Neon-backed test and supplied its output. ChatGPT checked the browser UI and used isolated tests with simulated dependencies.
