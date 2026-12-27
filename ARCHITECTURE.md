# Krikbuzz Live architecture

```mermaid
flowchart LR
  UI[React match centre] -->|HTTP and JWT| API[Express]
  API --> DB[(PostgreSQL)]
  Timer[Simulator] -->|Transaction| DB
  Timer -->|Committed ball| WS[ws broadcast]
  DB -->|Ordered replay| WS
  WS --> UI
  API --> AI[Gemini]
  Timer -->|Async commentary| AI
```

## Storage and consistency

- users holds unique emails, password hashes and roles. JWT middleware protects fan writes and admin simulation.
- matches holds the current score, strike, target, innings and cursor. balls is the ordered delivery history keyed by match and sequence. Wides and no-balls do not consume legal balls.
- predictions has a unique user, match, innings and over tuple. A match row lock orders picks against deliveries. The first delivered ball closes the window even on a wide. Settlement awards 10, 3 or 0 points. SQL rank shares places on ties.
- krik_fan_messages stores accepted chat. Moderation happens before publication. An unavailable moderator blocks new messages.

## Walkthrough

**What if Wi-Fi drops?** The client requests events after its last applied sequence. While PostgreSQL returns ordered history, new balls queue per socket. The server suppresses duplicates and drains that queue before ready. The UI ignores old sequences, rebuilds figures on replay and reloads the snapshot on a gap. The offline page shows only the last saved public scorecard with a timestamp.

**How do you limit hallucinations?** Ask supports a limited set of match questions. The model can select a statistic but the server formats the values from PostgreSQL. Unsupported requests get a refusal. Recap accepts only three distinct sequence IDs from real deliveries. Commentary uses reusable Gemini phrasing with match fields inserted by code. Quota errors trigger backoff and a data fallback. Scores never wait for generation.

**What breaks at 100,000 viewers?** A single process holds all sockets and chat limits. Fan-out, slow readers and replay queries compete for memory and CPU. Use one elected simulator, an outbox, Redis pub/sub to multiple gateways, shared rate limits and bounded queues. Disconnect lagging clients and recover by cursor. Keep PostgreSQL as durable history. Load-test those gateways before claiming that capacity.

## Vercel and replay

The Vercel browser connects at /ws on its own host. A Node function opens one WSS connection to the fixed Render demo stream per client, forwarding the sequence cursor. Render retains the single simulator and delivery log. This adds a network hop and function time limits. A closed relay or backpressure causes the browser to reconnect from the last applied sequence. Chat and predictions use HTTP rewrites. The Render URL serves the same frontend without a relay.
