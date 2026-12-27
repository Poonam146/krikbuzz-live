const matchAI = require("../matchAI");
const { WebSocketServer, WebSocket } = require("ws");
const pool = require("../db");

const clients = new Set();

const setupWebSocket = (server) => {
    const wss = new WebSocketServer({
        server,
        path: "/ws"
    });
    matchAI.attach(wss);

    wss.on("connection", async (ws, req) => {
        const url = new URL(req.url, "http://localhost");

        const matchId = url.searchParams.get("matchId");
        const rawSince = url.searchParams.get("since") || "0";
        const since = Number(rawSince);

        if (
            matchId !== "demo" ||
            !/^\d+$/.test(rawSince) ||
            !Number.isSafeInteger(since) ||
            since > 2147483647
        ) {
            ws.close(1008, "Invalid match or sequence");
            return;
        }

        const client = {
            ws,
            matchId,
            replaying: true,
            pending: [],
            lastSeq: since
        };

        clients.add(client);

        console.log("Client connected");
        console.log("Total clients:", clients.size);

        ws.on("close", () => {
            clients.delete(client);
            console.log("Client disconnected");
        });

        ws.on("error", (error) => {
            console.error("WebSocket error:", error.message);
            clients.delete(client);
        });

        try {
            const result = await pool.query(
                `SELECT * FROM balls
                 WHERE match_id = $1
                 AND seq > $2
                 ORDER BY seq ASC`,
                [matchId, since]
            );

            for (const row of result.rows) {
                const ball = {
                    type: "ball",
                    matchId: row.match_id,
                    seq: row.seq,
                    innings: row.innings,
                    over: row.over_number,
                    ballNumber: row.ball_number,
                    runs: row.runs,
                    isWicket: row.is_wicket,
                    isLegal: row.is_legal,
                    ballType: row.ball_type,
                    batsman: row.batsman,
                    bowler: row.bowler,
                    commentarySource: row.commentary_source || "data",
                    commentary: row.commentary
                };

                sendBall(client, ball);
            }

            for (const ball of client.pending) {
                sendBall(client, ball);
            }

            client.pending = [];
            client.replaying = false;

            if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                    type: "ready",
                    seq: client.lastSeq
                }));
            }

        } catch (error) {
            console.error("Replay error:", error.message);
            ws.close(1011, "Replay failed");
        }
    });

    return wss;
};

const sendBall = (client, ball) => {
    if (
        client.ws.readyState === WebSocket.OPEN &&
        ball.seq > client.lastSeq
    ) {
        client.ws.send(JSON.stringify(ball));
        client.lastSeq = ball.seq;
    }
};

const broadcastBall = (ball) => {
    for (const client of clients) {
        if (client.matchId !== ball.matchId) {
            continue;
        }

        if (client.replaying) {
            client.pending.push(ball);
        } else {
            sendBall(client, ball);
        }
    }
};

module.exports = {
    setupWebSocket,
    broadcastBall
};
