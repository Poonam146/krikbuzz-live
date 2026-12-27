const pool = require("../db");

const { settlePredictions } = require("../services/predictionService");

// Create Prediction
async function createPrediction(req, res) {
  const { innings, over, bucket } = req.body || {};

  const matchId = req.params.id;
  const userId = req.user.id;

  if (
    !Number.isInteger(innings) ||
    innings < 1 ||
    !Number.isInteger(over) ||
    over < 1 ||
    over > 20 ||
    !["0-5", "6-10", "11+"].includes(bucket)
  ) {
    return res.status(400).json({
      error: "Invalid prediction",
    });
  }

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    const matchResult = await client.query(
      `SELECT * FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId],
    );

    if (!matchResult.rows.length) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        error: "Match not found",
      });
    }

    const match = matchResult.rows[0];

    const lastBall = await client.query(
      `SELECT over_number
       FROM balls
       WHERE match_id = $1
       AND innings = $2
       ORDER BY seq DESC
       LIMIT 1`,
      [matchId, match.innings],
    );

    let nextInnings = Number(match.innings);

    let nextOver = lastBall.rows.length
      ? Number(lastBall.rows[0].over_number) + 1
      : 1;

    if (match.innings_finished || nextOver > 20) {
      nextInnings++;
      nextOver = 1;
    }

    if (innings !== nextInnings || over !== nextOver) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        error: "Prediction window closed",
      });
    }

    const result = await client.query(
      `INSERT INTO predictions
       (user_id, match_id, innings, over_number, bucket)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING
       id,
       innings,
       over_number AS "over",
       bucket,
       points`,
      [userId, matchId, innings, over, bucket],
    );

    await client.query("COMMIT");

    return res.status(201).json({
      prediction: result.rows[0],
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Prediction error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        error: "Already predicted for this over",
      });
    }

    return res.status(500).json({
      error: "Internal server error",
    });
  } finally {
    client?.release();
  }
}

// Get User Predictions
async function getMyPredictions(req, res) {
  try {
    await settlePredictions(pool, req.params.id);

    const result = await pool.query(
      `SELECT
       id,
       innings,
       over_number AS "over",
       bucket,
       points
       FROM predictions
       WHERE match_id = $1
       AND user_id = $2
       ORDER BY id DESC`,
      [req.params.id, req.user.id],
    );

    return res.json({
      predictions: result.rows,
    });
  } catch (error) {
    console.error("My predictions error:", error);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// Calculate Leaderboard
async function fetchLeaderboard(matchId) {
  await settlePredictions(pool, matchId);

  const result = await pool.query(
    `WITH scores AS (
      SELECT
        u.id,
        u.name,
        COALESCE(SUM(p.points), 0)::int AS points,
        COUNT(*)::int AS predictions,
        COUNT(*) FILTER (
          WHERE p.points = 10
        )::int AS correct

      FROM predictions p

      JOIN users u
      ON u.id = p.user_id

      WHERE p.match_id = $1

      GROUP BY u.id, u.name
    )

    SELECT *,
      RANK() OVER (
        ORDER BY points DESC
      )::int AS rank

    FROM scores

    ORDER BY points DESC, id ASC`,
    [matchId],
  );

  return result.rows;
}

// Get Leaderboard
async function getLeaderboard(req, res) {
  try {
    const leaderboard = await fetchLeaderboard(req.params.id);

    return res.json({
      leaderboard,
    });
  } catch (error) {
    console.error("Leaderboard error:", error);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

module.exports = {
  createPrediction,
  getMyPredictions,
  getLeaderboard,
  fetchLeaderboard,
};
