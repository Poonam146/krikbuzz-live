const {
  settlePredictions,
} = require("./predictionService");
const pool = require("../db");
const teams = require("./players");

// Generate random ball
const generateBall = () => {
    const random = Math.random();

    if (random < 0.05) {
        return {
            runs: 0,
            isWicket: true,
            isLegal: true,
            ballType: "wicket"
        };
    }

    if (random < 0.10) {
        return {
            runs: 1,
            isWicket: false,
            isLegal: false,
            ballType: "wide"
        };
    }

    if (random < 0.12) {
        return {
            runs: 1,
            isWicket: false,
            isLegal: false,
            ballType: "no-ball"
        };
    }

    const possibleRuns = [0, 0, 0, 1, 1, 1, 2, 3, 4, 6];

    const runs = possibleRuns[
        Math.floor(Math.random() * possibleRuns.length)
    ];

    return {
        runs,
        isWicket: false,
        isLegal: true,
        ballType: "normal"
    };
};

// Simulate and save a ball
const simulateBall = async (matchId) => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Fetch current match
        const result = await client.query(
            "SELECT * FROM matches WHERE id = $1 FOR UPDATE",
            [matchId]
        );

        if (result.rows.length === 0) {
            throw new Error("Match not found");
        }

        const match = result.rows[0];

        // Start new innings
        if (match.innings_finished) {
            if (match.innings % 2 === 1) {
                match.target = match.runs + 1;
            } else {
                match.target = null;
            }

            match.innings++;
            match.runs = 0;
            match.wickets = 0;
            match.legal_balls = 0;
            match.striker = 0;
            match.non_striker = 1;
            match.next_batsman = 2;
            match.innings_finished = false;
        }

        // Select batting and bowling teams
        const battingTeam =
            match.innings % 2 === 1 ? teams[0] : teams[1];

        const bowlingTeam =
            match.innings % 2 === 1 ? teams[1] : teams[0];

        // Select players
        let striker = match.striker;
        let nonStriker = match.non_striker;
        let nextBatsman = match.next_batsman;

        const batsman = battingTeam.players[striker];

        const bowlerIndex =
            10 - (Math.floor(match.legal_balls / 6) % 5);

        const bowler = bowlingTeam.players[bowlerIndex];

        // Generate delivery
        const ball = generateBall();

        const seq = match.last_seq + 1;

        // Calculate updated score
        const newRuns = match.runs + ball.runs;

        const newWickets =
            match.wickets + (ball.isWicket ? 1 : 0);

        const legalBalls =
            match.legal_balls + (ball.isLegal ? 1 : 0);

        // Check innings completion
        const isAllOut = newWickets >= 10;

        const oversCompleted = legalBalls >= 120;

        const targetAchieved =
            match.innings % 2 === 0 &&
            match.target !== null &&
            newRuns >= match.target;

        const inningsFinished =
            isAllOut || oversCompleted || targetAchieved;

        // Calculate winner
        let winner = null;

        if (inningsFinished && match.innings % 2 === 0) {
            if (newRuns >= match.target) {
                winner = battingTeam.name;
            } else if (newRuns === match.target - 1) {
                winner = "Match Tied";
            } else {
                winner = bowlingTeam.name;
            }
        }

        // Calculate over and ball number
        const overNumber =
            Math.floor(match.legal_balls / 6) + 1;

        const ballNumber =
            (match.legal_balls % 6) + 1;

        // Strike rotation
        if (ball.isWicket) {
            if (nextBatsman < 11) {
                striker = nextBatsman;
                nextBatsman++;
            }
        } else if (ball.isLegal && ball.runs % 2 !== 0) {
            [striker, nonStriker] = [nonStriker, striker];
        }

        // Change strike after over completion
        if (ball.isLegal && legalBalls % 6 === 0) {
            [striker, nonStriker] = [nonStriker, striker];
        }

        // Always persist a verified line, even if a provider is offline.
        const commentary=require('./commentary').render({...ball,batsman,bowler});
        // Save ball in database
        await client.query(
            `INSERT INTO balls
            (match_id, seq, innings, over_number,
             ball_number, runs, is_wicket, is_legal,
             ball_type, batsman, bowler, commentary)
            VALUES
            ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            [
                matchId,
                seq,
                match.innings,
                overNumber,
                ballNumber,
                ball.runs,
                ball.isWicket,
                ball.isLegal,
                ball.ballType,
                batsman,
                bowler,
                commentary
            ]
        );

        // Update match details
        await client.query(
            `UPDATE matches
             SET runs = $1,
                 wickets = $2,
                 legal_balls = $3,
                 last_seq = $4,
                 striker = $5,
                 non_striker = $6,
                 next_batsman = $7,
                 innings = $8,
                 target = $9,
                 innings_finished = $10
             WHERE id = $11`,
            [
                newRuns,
                newWickets,
                legalBalls,
                seq,
                striker,
                nonStriker,
                nextBatsman,
                match.innings,
                match.target,
                inningsFinished,
                matchId
            ]
        );
        if (inningsFinished || (ball.isLegal && legalBalls % 6 === 0)) {
            await settlePredictions(client, matchId, match.innings, overNumber);
        }
        await client.query("COMMIT");

        // Calculate overs and run rate
        const overs =
            `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

        const runRate = legalBalls > 0
            ? Number(((newRuns * 6) / legalBalls).toFixed(2))
            : 0;

        // Return ball details
        return {
            type: "ball",
            matchId,
            seq,
            ...ball,
            batsman,
            bowler,
            commentary,
            commentarySource: "data",
            battingTeam: battingTeam.name,
            bowlingTeam: bowlingTeam.name,
            innings: match.innings,
            over: overNumber,
            ballNumber,
            totalRuns: newRuns,
            totalWickets: newWickets,
            legalBalls,
            overs,
            runRate,
            target: match.target,
            inningsFinished,
            winner
        };

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
};

// Automatic ball generation
const startSimulator = () => {
    let isRunning = false;

    return setInterval(async () => {
        if (isRunning) return;

        isRunning = true;

        try {
            const ball = await simulateBall("demo");

            console.log("New Ball:", ball);

        } catch (error) {
            console.error("Simulator Error:", error.message);

        } finally {
            isRunning = false;
        }

    }, 3000);
};

module.exports = {
    generateBall,
    simulateBall,
    startSimulator
};
