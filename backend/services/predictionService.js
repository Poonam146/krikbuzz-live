// Caller owns the transaction. Settle only after six legal deliveries or innings end.
async function settlePredictions(client,matchId,innings,over) {
  await client.query(`
    WITH totals AS (
      SELECT b.match_id,b.innings,b.over_number,
        CASE WHEN SUM(b.runs)<=5 THEN 0 WHEN SUM(b.runs)<=10 THEN 1 ELSE 2 END AS bucket
      FROM balls b JOIN matches m ON m.id=b.match_id
      WHERE b.match_id=$1 AND ($2::int IS NULL OR b.innings=$2)
        AND ($3::int IS NULL OR b.over_number=$3)
        AND EXISTS (SELECT 1 FROM predictions x WHERE x.match_id=b.match_id
          AND x.innings=b.innings AND x.over_number=b.over_number AND x.points IS NULL)
      GROUP BY b.match_id,b.innings,b.over_number,m.innings,m.innings_finished
      HAVING count(*) FILTER(WHERE b.is_legal)>=6 OR b.innings<m.innings
        OR (b.innings=m.innings AND m.innings_finished)
    )
    UPDATE predictions p SET points=CASE abs(t.bucket-
      CASE p.bucket WHEN '0-5' THEN 0 WHEN '6-10' THEN 1 ELSE 2 END)
      WHEN 0 THEN 10 WHEN 1 THEN 3 ELSE 0 END
    FROM totals t WHERE p.match_id=t.match_id AND p.innings=t.innings
      AND p.over_number=t.over_number AND p.points IS NULL`,[matchId,innings??null,over??null])
}
module.exports={settlePredictions}
