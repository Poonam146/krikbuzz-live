// Optional single-terminal mode. Never stop an existing server.
let child;
function stopOwnedServer() {
  if (child && child.exitCode === null && !child.killed) child.kill();
}
process.once("exit", stopOwnedServer);
process.once("SIGINT", () => process.exit(130));
async function ensureReady() {
  const url = "http://127.0.0.1:8080/api/health";
  for (let i = 0; i < 60 && !done; i++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(2500)});
      if (!response.ok || (await response.json()).status !== "ok")
        throw Error("Unexpected health response on port 8080");
      console.log("Backend ready on port 8080");
      return;
    } catch (e) {
      if (e.cause?.code !== "ECONNREFUSED") throw e;
      if (!process.argv.includes("--start-server"))
        throw Error("Backend offline. Run node loadTest.cjs --start-server");
      if (!child) {
        console.log("Starting Krikbuzz backend for this test...");
        child = require("node:child_process").spawn(process.execPath, ["server.js"], {
          cwd: __dirname, stdio: "inherit", env: {...process.env, PORT: "8080"}
        });
        child.once("error", err => finish(err.message));
        child.once("exit", code => {
          if (!done) finish("Backend exited (" + code + "). See server output above.");
        });
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  if (!done) throw Error("Server not ready after 30 seconds. Check database connection.");
}
// Local Krikbuzz Live test. Node 24, no credentials or database writes.
const count = 50;
const sockets = new Set();
const arrivals = new Map();
let done = false, ready = 0, target = Infinity, checked = 0, highest;
const timeout = setTimeout(() => finish("Timed out waiting for clients, deliveries or replay"), 60000);
function finish(error) {
  if (done) return;
  done = true;
  clearTimeout(timeout);
  stopOwnedServer();
  console.log(error ? "FAIL: " + error : "PASS: 50 clients, 3 live deliveries and reconnect replay");
  if (error) process.exitCode = 1;
  for (const ws of sockets) ws.close();
}
function join(id, since, replayEnd) {
  const ws = new WebSocket("ws://127.0.0.1:8080/ws?matchId=demo&since=" + since);
  sockets.add(ws);
  let last = since, active = false;
  ws.onerror = () => finish("Socket error for client " + id);
  ws.onclose = () => { if (sockets.has(ws)) finish("Unexpected disconnect " + id); };
  ws.onmessage = ({data}) => {
    if (done) return;
    try {
      const b = JSON.parse(data);
      if (b.type === "ready") {
        if (active || Number(b.seq) !== last) return finish("Invalid ready sequence for " + id);
        active = true;
        if (replayEnd != null) {
          if (last < replayEnd) return finish("Missed replay at " + last);
          console.log("Replay verified through #" + replayEnd);
          return finish();
        }
        if (++ready === count) {
          target = highest + 1;
          console.log("50/50 ready. First live sequence to check: " + target);
        }
        return;
      }
      if (b.type !== "ball") return;
      const seq = Number(b.seq);
      if (seq !== last + 1) return finish("Client " + id + " expected " + (last + 1) + " got " + seq);
      last = seq;
      highest = Math.max(highest, seq);
      if (replayEnd != null || seq < target || seq >= target + 3) return;
      const now = performance.now();
      const row = arrivals.get(seq) || {first: now, n: 0};
      arrivals.set(seq, row);
      if (++row.n === count) {
        const spread = now - row.first;
        console.log("#" + seq + " 50/50 arrival spread " + spread.toFixed(1) + " ms");
        if (spread > 1000) return finish("Arrival spread exceeded 1 second");
        if (++checked === 3) {
          const old = sockets.values().next().value;
          sockets.delete(old);
          old.close();
          join("replay", target, target + 2);
        }
      }
    } catch (e) { finish(e.message); }
  };
}
(async () => {
  await ensureReady();
  if (done) return;
  const r = await fetch("http://127.0.0.1:8080/api/matches", {signal: AbortSignal.timeout(8000)});
  if (!r.ok) throw Error("GET matches HTTP " + r.status);
  const data = await r.json();
  highest = Number((data.matches || data).find(m => m.id === "demo")?.last_seq);
  if (!Number.isSafeInteger(highest)) throw Error("Missing demo last_seq");
  for (let i = 1; i <= count; i++) join(i, highest);
})().catch(e => finish(e.cause?.code || e.message));
