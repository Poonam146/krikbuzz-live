if (require.main === module) require("dotenv").config();
const matchAI = require("./matchAI");
const predictionRoutes = require("./routes/predictionRoutes");
const {
  authenticate,
  isAdmin,
} = require("./middleware/authMiddleware");

const express = require("express");
const http = require("http");
const pool = require("./db");

const authRoutes = require("./routes/authRoutes");
const matchRoutes = require("./routes/matchRoutes");

const {
    simulateBall
} = require("./services/ballSimulator");

const {
    setupWebSocket,
    broadcastBall
} = require("./services/websocket");

const app = express();
app.disable("x-powered-by");

// Deploy Vite and the API on one origin. Only expose compiled public assets.
if (process.env.NODE_ENV === "production") {
  const dist = require("node:path").resolve(__dirname, "../dist");
  if (!require("node:fs").existsSync(require("node:path").join(dist, "index.html"))) {
    throw new Error("Missing frontend. Run npm run build from the repository root.");
  }
  app.use(express.static(dist, { dotfiles: "deny" }));
}

const server = http.createServer(app);

app.use(express.json());
matchAI.mount(app);
const notifyWicket = require("./services/wicketPush")(app,pool,authenticate);

app.use("/api/auth", authRoutes);
app.use("/api/matches", matchRoutes);
app.use("/api/matches", predictionRoutes);
app.post(
  "/api/matches/:id/simulate",
  authenticate,
  isAdmin,

  async (req, res) => {
    const matchId = req.params.id;

    if (matchId !== "demo") {
      return res.status(404).json({
        error: "Match not found",
      });
    }

    try {
      const ball = await simulateBall(matchId);

      if (!ball) {
        return res.status(409).json({
          error: "Delivery unavailable",
        });
      }

      publishDelivery(ball);

      return res.status(200).json({
        ball,
      });

    } catch (error) {
      console.error("Admin simulation:", error.message);

      return res.status(500).json({
        error: "Simulation failed",
      });
    }
  }
);
app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
});

// Bound clock skew without assuming the test runner shares our clock.
app.get("/api/clock", (req,res) => res.set("Cache-Control","no-store").json({now:Date.now()}));
const liveSockets = setupWebSocket(server);
const { fetchLeaderboard } = require("./controllers/predictionController");

// Both the admin endpoint and the timer publish committed deliveries here.
function publishDelivery(ball) {
    ball.sentAt = Date.now();
    broadcastBall(ball);
    void notifyWicket(ball).catch(()=>console.warn("Wicket alerts unavailable"));
    void matchAI.comment(ball).catch(error => console.error("Commentary:", error.message));
    if (ball.inningsFinished || (ball.isLegal && ball.legalBalls % 6 === 0)) {
        void sendRankings(ball.matchId).catch(error => console.error("Ranking update:", error.message));
    }
}

async function sendRankings(matchId) {
    const leaderboard = await fetchLeaderboard(matchId);
    const message = JSON.stringify({ type: "leaderboard", matchId, leaderboard });
    // The existing WebSocket server accepts only the demo match.
    for (const socket of liveSockets.clients) {
        if (socket.readyState === 1) socket.send(message);
    }
}

const PORT = process.env.PORT || 8080;

const startLiveMatch = () => {
    let isRunning = false;

    const generateAndBroadcast = async () => {
        if (isRunning) return;

        isRunning = true;

        try {
            const ball = await simulateBall("demo");

            if (!ball) return;
            publishDelivery(ball);

            console.log("Ball broadcast:", ball.seq);

        } catch (error) {
            console.error("Simulator Error:", error.message);

        } finally {
            isRunning = false;
        }
    };

    generateAndBroadcast();

    setInterval(generateAndBroadcast, 2700);
};

module.exports = {app, server, liveSockets};
if (require.main === module) pool.query("SELECT NOW()")
    .then(() => pool.query("ALTER TABLE balls ADD COLUMN IF NOT EXISTS commentary_source TEXT"))
    .then(() => {
        console.log("Database connected successfully");

        server.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);

            startLiveMatch();
        });
    })
    .catch((error) => {
        console.error("Database connection failed");
        console.error(error.message);
    });

