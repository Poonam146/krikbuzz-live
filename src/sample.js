// Static UI fixture only. Replace with your API by setting VITE_USE_API=true.
const batters = [
  {name:'A. Shah',runs:8,balls:4,fours:1,sixes:0,out:false},
  {name:'R. Patil',runs:7,balls:2,fours:0,sixes:1,out:false}
]
export const sampleMatch = {
  id:'demo', matchNumber:1, innings:1, inningsNumber:1, batting:'Mumbai Meteors',
  bowling:'Delhi Falcons', battingShort:'MUM', bowlingShort:'DEL', runs:15,
  wickets:0, overs:'1.0', legalBalls:6, runRate:15, overRuns:0, target:null,
  striker:'A. Shah', nonStriker:'R. Patil', batters, prediction:{innings:1,over:2},lastSeq:6
}
export const sampleBalls = [
  ['four',4,'Four to start the innings.'],['two',2,'Two more runs.'],
  ['single',1,'A quick single.'],['six',6,'Six for Patil!'],
  ['single',1,'Patil rotates the strike.'],['single',1,'A single to close the over.']
].map(([kind,runs,commentary],i)=>({
  kind,runs,commentary,seq:i+1,innings:1,over:1,ballInOver:i+1,legal:true,
  batter:batters[i===3||i===4?1:0].name,bowler:'T. Sen',
  timestamp:Date.now()-(5-i)*3000,score:{runs:[4,6,7,13,14,15][i],wickets:0}
})).reverse()
