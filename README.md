# Krikbuzz Live — frontend
React, Tailwind CSS and Vite. Requires Node 22.13+ and npm.

Run `npm ci` then `npm run dev`. Open the URL printed by Vite.
The default mode uses a static six-ball sample in src/sample.js. Explore Live feed, Scorecard and Fan chat. Authentication, predictions, AI and live updates require a backend.

For API mode create .env.local containing VITE_USE_API=true and restart Vite. The development proxy forwards /api and /ws to localhost:8080. The UI expects GET /api/matches, /api/status, /api/matches/demo/balls?since=0, /api/matches/demo/chat and /api/matches/demo/leaderboard at startup. See src/main.jsx for response shapes. Never put API keys in VITE variables.

Production build: npm run build. Set VITE_USE_API=true at build time for integration, then serve dist alongside /api and /ws on the same origin.

## AI assistance log
24 December — ChatGPT wrote the React/Tailwind interface, sample data, API client and setup instructions. Earlier AI-assisted server drafts were excluded from main. Poonam will implement the backend independently. This is a frontend milestone only.
