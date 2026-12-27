BEGIN;
CREATE TABLE IF NOT EXISTS users (
 id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
 password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS matches (
 id VARCHAR(50) PRIMARY KEY, team1 TEXT NOT NULL, team2 TEXT NOT NULL,
 runs INT DEFAULT 0 NOT NULL, wickets INT DEFAULT 0 NOT NULL, legal_balls INT DEFAULT 0 NOT NULL,
 innings INT DEFAULT 1 NOT NULL, last_seq INT DEFAULT 0 NOT NULL, status TEXT DEFAULT 'live' NOT NULL,
 striker INT DEFAULT 0 NOT NULL, non_striker INT DEFAULT 1 NOT NULL, next_batsman INT DEFAULT 2 NOT NULL,
 target INT, innings_finished BOOLEAN DEFAULT false NOT NULL, created_at TIMESTAMPTZ DEFAULT now()
);
INSERT INTO matches(id,team1,team2) VALUES('demo','Mumbai Meteors','Delhi Falcons') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS balls (
 id SERIAL PRIMARY KEY, match_id VARCHAR(50) NOT NULL REFERENCES matches(id), seq INT NOT NULL,
 innings INT NOT NULL, over_number INT NOT NULL, ball_number INT NOT NULL, runs INT NOT NULL,
 is_wicket BOOLEAN NOT NULL, is_legal BOOLEAN NOT NULL, ball_type TEXT NOT NULL,
 batsman TEXT NOT NULL, bowler TEXT NOT NULL, commentary TEXT, commentary_source TEXT, created_at TIMESTAMPTZ DEFAULT now(),
 UNIQUE(match_id,seq)
);
CREATE TABLE IF NOT EXISTS predictions (
 id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id),
 match_id VARCHAR(50) NOT NULL REFERENCES matches(id), innings INT NOT NULL,
 over_number INT NOT NULL CHECK (over_number BETWEEN 1 AND 20),
 bucket TEXT CHECK(bucket IN ('0-5','6-10','11+')) NOT NULL, points INT DEFAULT NULL,
 created_at TIMESTAMPTZ DEFAULT now(), UNIQUE(user_id,match_id,innings,over_number)
);
CREATE TABLE IF NOT EXISTS krik_fan_messages (
 id SERIAL PRIMARY KEY, match_id VARCHAR(50) NOT NULL REFERENCES matches(id),
 user_id INT NOT NULL REFERENCES users(id), body TEXT NOT NULL CHECK(char_length(body) BETWEEN 1 AND 500),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS balls_innings_idx ON balls(match_id,innings,seq);
CREATE INDEX IF NOT EXISTS chat_recent_idx ON krik_fan_messages(match_id,id);
ALTER TABLE balls ADD COLUMN IF NOT EXISTS commentary_source TEXT;
COMMIT;
