const pool = require("../db");

// Get all matches
const getMatches = async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM matches
             ORDER BY created_at DESC`
        );

        return res.status(200).json(result.rows);

    } catch (error) {
        console.error("Match Error:", error.message);

        return res.status(500).json({
            error: "Internal server error"
        });
    }
};

// Get ball history
const getBalls = async (req, res) => {
    try {
        const matchId = req.params.id;

        const rawSince = req.query.since ?? "0";

        const since = Number(rawSince);

        if (
            typeof rawSince !== "string" ||
            !/^\d+$/.test(rawSince) ||
            !Number.isSafeInteger(since) ||
            since > 2147483647
        ) {
            return res.status(400).json({
                error: "Invalid sequence number"
            });
        }

        const match = await pool.query(
            "SELECT id FROM matches WHERE id = $1",
            [matchId]
        );

        if (match.rows.length === 0) {
            return res.status(404).json({
                error: "Match not found"
            });
        }

        const result = await pool.query(
            `SELECT *
             FROM balls
             WHERE match_id = $1
             AND seq > $2
             ORDER BY seq ASC`,
            [matchId, since]
        );

        const balls = result.rows.map((row) => ({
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
            commentary: row.commentary,
            timestamp: row.created_at
        }));

        return res.status(200).json({
            balls
        });

    } catch (error) {
        console.error("Ball History Error:", error.message);

        return res.status(500).json({
            error: "Internal server error"
        });
    }
};

module.exports = {
    getMatches,
    getBalls
};
