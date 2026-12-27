# Krikbuzz Live

A simulated T20 match centre built with React, Tailwind, Vite, Express, PostgreSQL, native WebSockets (ws) and Gemini. The demo match alternates innings between Mumbai Meteors and Delhi Falcons.

[Vercel website](https://krikbuzz-live-xi-green.vercel.app) · [Render demo](https://krikbuzz-live-iel7.onrender.com) · [Architecture and walkthrough](ARCHITECTURE.md)

## Review guide

Open Match centre, select Scorecard for individual figures and the last completed innings recap, then sign up with a fresh test email and password of at least eight characters. Try a next-over prediction, Fan chat and “Who is the top scorer?”. The hosted demo has no shared admin password. The isolated test creates fixture@example.invalid with LocalFixture123 and tests admin access separately. This login exists only in the test database.

The single-instance build includes fan authentication, simulation, replay, predictions, leaderboard, moderation and match Q&A. Gemini output depends on quota. Recap falls back to wicket and run ranking. Voice dictation uses browser speech recognition where supported and requires permission. Review the transcript before sending. For offline mode, visit the live demo online, wait for a score, disconnect and reload the home page. The saved scorecard is read-only. Redis scale-out is not deployed. Free hosting can sleep between visits.

## Run locally

Use Node 24 and npm. The backend needs an initialized PostgreSQL database with users, matches, balls and predictions, including the demo match. The chat table is created on first use. Use a fresh database. Copy .env.example and backend/.env.example to .env in their respective directories.

1. Run `npm ci` in the root and `npm ci --prefix backend` to install both sets of dependencies.
2. In backend/.env set DATABASE_URL, JWT_SECRET, GEMINI_API_KEY and GEMINI_MODEL. The configured model for the demo is gemini-3.5-flash-lite. Keep credentials out of source control.
3. Set VITE_USE_API=true in the root .env. Set it to false for the sample preview. Never expose secrets through VITE variables.
4. Generate a private random JWT secret. Run `npm run setup --prefix backend` to create the tables and seed demo. Run `npm run dev --prefix backend`. Wait for port 8080, then run `npm run dev` in a second terminal and open the URL printed by Vite.
5. Check `GET /api/health` for server readiness. The AI configuration flag at `GET /api/status` indicates key presence only.

## Match flow

The simulator attempts one delivery every 2.7 seconds. The match row lock serializes score updates and prediction writes. The server saves a delivery, updates the match and settles completed picks before broadcasting the committed ball. An admin can also request one delivery with POST /api/matches/demo/simulate.

The UI reads /api/matches and /api/matches/demo/balls?since=0 or a more recent cursor. It calculates player statistics from the current innings. The socket at /ws?matchId=demo&since=N replays deliveries after sequence N and queues concurrent updates during replay. The ready event marks the transition to live updates.

## Fan features

- Sign up or log in via POST /api/auth/signup or /api/auth/login. Protected calls use a Bearer token.
- POST /api/matches/demo/predictions accepts innings, over and bucket. Each user has one pick per over. The first delivery locks that over, including a wide. Buckets are 0-5, 6-10 and 11+. Exact picks earn 10 points, adjacent picks 3 and other picks 0.
- GET /api/matches/demo/predictions/me returns personal history. GET /api/matches/demo/leaderboard ranks users by points, sharing ranks on ties. The server broadcasts rankings at over and innings boundaries.
- GET and POST /api/matches/demo/chat read recent messages and submit text. Sending requires login. The server limits each user to five attempts per ten seconds. Blocked messages return 422. Unavailable moderation returns 503 and the message stays unpublished.
- POST /api/matches/demo/ask accepts a question. The server restricts answers to supported statistics and formats stored values itself. If generation fails, supported questions use a data fallback. Commentary runs asynchronously and reuses generated templates by outcome. HTTP 429 triggers a cooldown and less frequent commentary requests. Match updates continue.

## WebSocket load test

Run `node backend/loadTest.cjs --start-server` from the root. The runner starts a backend if necessary and stops only its own child. Use the regular development server for a continuing demo. The test uses the configured database and simulator, so match state advances.

On 27 December 2026, the local backend connected to Neon and 50 clients reached ready. All received three consecutive deliveries. A reconnect using an earlier sequence replayed through #2114.

| Sequence | Recipients | First-to-last arrival gap |
| --- | --- | --- |
| 2112 | 50/50 | 3.3 ms |
| 2113 | 50/50 | 5.7 ms |
| 2114 | 50/50 | 2.9 ms |

These measurements compare arrival times in one local client process. A separate remote test received #2394 through #2396 on all 50 sockets and verified replay. Run `npm run live --prefix backend` to check the clock-adjusted fan-out bound from one machine. Run `npm test --prefix backend` for PGlite, HTTP, WebSocket and scoring tests with a stubbed Gemini response.

## Deployment notes

Vercel builds the Vite frontend from the repository root. HTTP requests under /api are forwarded to Render. The same-origin `/ws` endpoint uses a Vercel Node function to relay Render events, including replay. On disconnect the client reconnects from the last applied sequence. Keep database, JWT and Gemini secrets on Render only.

Build the UI with `npm run build`. Serve dist and reverse proxy /api and /ws to the backend on the same origin, including WebSocket upgrades. Run one persistent simulator instance and use HTTPS/WSS. Keep the database connection and Gemini credentials server-side.

## AI assistance log

- 24 December 2026 — ChatGPT drafted the React/Tailwind interface, sample data, API client and setup instructions. Earlier server drafts were excluded from the frontend milestone.
- 25–27 December 2026 — Poonam implemented and ran the project with ChatGPT guidance and generated code for backend routes, predictions, scorecards, WebSockets, Gemini and tests. ChatGPT also edited the server, middleware export, load runner, Gemini handling and documentation in VS Code. Poonam ran the Neon-backed test and supplied its output. ChatGPT checked the browser UI and used isolated tests with simulated dependencies.


- 27 December 2026 — ChatGPT added database bootstrap, contract tests, clock calibration, grounding, recap, replay recovery, offline scorecard, voice input and walkthrough notes.

## Wicket alerts

Sign in on one HTTPS origin and choose **Enable wicket alerts**. Grant notifications only if wanted. Alerts are device-specific and continue after sign-out. Use **Turn off wicket alerts** on that same browser and origin to unsubscribe. Delivery requires an active simulator, browser push support and operating system permission. Sleeping hosts do not generate balls.

The backend initializes wicket_identity and wicket_devices in PostgreSQL on first use. Restrict database access to the server role. Never export the private VAPID key or device endpoints. Only the public key goes to browsers. New wickets trigger asynchronous Web Push with a 60-second TTL. Replay does not send alerts. Expired subscriptions are removed on 404 or 410.

## Additional AI assistance and verification

ChatGPT implemented opt-in Web Push, updated the service worker and fixed voice button state on rapid recognition. Tests use a fake push provider. A local 390px Chromium check used simulated speech results and errors, then disconnected the browser, reloaded the saved scorecard and reconnected to live scores. Real microphone recognition and OS delivery depend on device permissions.

## Evaluation checks

Run `node backend/loadTest.cjs --vercel` with Node 24 to check the Vercel domain directly. The test opens 50 clients, measures three deliveries and checks replay. The first Vercel bridge test received sequences 4772–4774 with measured upper bounds of 581, 571 and 569 ms. These are sample results from a single runner.

Every committed delivery starts with a factual line. A separate asynchronous Gemini request uses only the current delivery whenever the provider is available. HTTP 429 pauses requests with exponential backoff. Output is constrained to approved sentence formats. The server fills in names and results and updates the same delivery in place. If the provider fails, the server uses a verified phrase for the same outcome or keeps the data caption. The API and replay carry the source. The server database role needs permission to add balls.commentary_source on upgrade.

ChatGPT assisted with the WebSocket bridge, commentary validation, accessible labels, keyboard navigation and test runs. Local Chromium checks covered tab navigation, dialog focus restoration, failed-load retry and widths 320, 390, 768 and 1366. Automated axe checks are not a substitute for assistive technology user testing.
