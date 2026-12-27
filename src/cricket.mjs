export function nextPick(innings, over, done) {
  return done || over >= 20 ? {innings: innings+1, over:1} : {innings, over:over+1}
}
export const overs = n => Math.floor(n/6)+'.'+n%6
export function build(raw,history) {
  const innings=Number(raw.innings), lastSeq=Number(raw.last_seq)
  const batting=innings%2?raw.team1:raw.team2, bowling=innings%2?raw.team2:raw.team1
  const bat=new Map(), bowl=new Map(), balls=[]
  let runs=0,wickets=0,legal=0,overRuns=0,over=0,extras=0
  for(const b of history) {
    if(+b.innings!==innings || +b.seq>lastSeq) continue
    if(over!==+b.over){over=+b.over;overRuns=0}
    const n=Number(b.runs),wide=b.ballType==='wide',nb=b.ballType==='no-ball'
    const extra=wide?n:nb?1:0, hit=n-extra
    const a=bat.get(b.batsman)||{name:b.batsman,runs:0,balls:0,fours:0,sixes:0,out:false}
    const p=bowl.get(b.bowler)||{name:b.bowler,runs:0,balls:0,wickets:0}
    a.runs+=hit; a.balls+=Number(!wide); a.out ||= !!b.isWicket
    a.fours+=Number(hit===4); a.sixes+=Number(hit===6)
    p.runs+=n; p.balls+=Number(b.isLegal); p.wickets+=Number(b.isWicket)
    bat.set(a.name,a); bowl.set(p.name,p)
    legal+=+b.isLegal; extras+=extra; overRuns+=n; runs+=n; wickets+=+b.isWicket
    balls.push({...b,kind:b.isWicket?'wicket':wide||nb?b.ballType:hit===4?'four':hit===6?'six':'normal',
      batter:a.name,ballInOver:b.ballNumber,legal:b.isLegal,wicket:b.isWicket,
      score:{runs,wickets}})
  }
  if(runs!==+raw.runs||wickets!==+raw.wickets||legal!==+raw.legal_balls)
    throw Error('Incomplete innings history. Retry to sync.')
  const finished=!!raw.innings_finished
  return {match:{...raw,innings,lastSeq,batting,bowling,battingShort:batting.slice(0,3).toUpperCase(),
    bowlingShort:bowling.slice(0,3).toUpperCase(),runs,wickets,legalBalls:legal,overs:overs(legal),
    target:raw.target??null,runRate:legal?6*runs/legal:0,finished,extras,overRuns,
    matchNumber:Math.ceil(innings/2),inningsNumber:innings%2?1:2,batters:[...bat.values()],
    bowlers:[...bowl.values()],prediction:nextPick(innings,over,finished)},balls:balls.reverse()}
}
export function append(old,b) {
  const m=old.match
  if(+b.seq<=m.lastSeq)return old
  if(+b.seq!==m.lastSeq+1 || ![m.innings,m.innings+1].includes(+b.innings))return null
  const same=+b.innings===m.innings
  const runs=b.totalRuns??((same?m.runs:0)+Number(b.runs))
  const wickets=b.totalWickets??((same?m.wickets:0)+Number(b.isWicket))
  const legal=b.legalBalls??((same?m.legalBalls:0)+Number(b.isLegal))
  const target=b.target??(same?m.target:b.innings%2?null:m.runs+1)
  const done=b.inningsFinished??(legal>=120||wickets>=10||(target!=null&&runs>=target))
  return build({...m,innings:b.innings,last_seq:b.seq,runs,wickets,
    legal_balls:legal,innings_finished:done,target},
    [...old.balls].reverse().concat({...b,timestamp:b.timestamp||Date.now()}))
}
