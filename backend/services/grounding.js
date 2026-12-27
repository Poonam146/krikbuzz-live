// A model may choose a stat, but all values come from the database snapshot.
const refusal = "I can't answer that from the stored data for this innings.";
function answers(m) {
  const top = m.batters.filter(b=>b[1]===m.batters[0]?.[1]);
  const last=m.lastBall;
  return {
    leader:top.length ? "Top scorer: "+top.map(([name,n])=>name+" ("+n+" runs)").join(", ")+".":refusal,
    rate:"Current run rate: "+m.runRate+" runs per over.",
    score:m.batting+" "+m.runs+"/"+m.wickets+" after "+m.overs+" overs.",
    last:last ? last.bowler+" to "+last.batsman+" — "+last.ball_type+", "+last.runs+" run(s).":refusal,
    target:m.target==null?refusal:"Target: "+m.target+". Runs needed: "+Math.max(0,m.target-m.runs)+".",
    remaining:m.ballsLeft==null?refusal:m.ballsLeft+" legal balls left in the allocation.",
    required:m.target==null||!m.ballsLeft?refusal:"Required run rate: "+(Math.max(0,m.target-m.runs)*6/m.ballsLeft).toFixed(2)+" runs per over.",
    wickets:"Wickets lost: "+m.wickets+".",
    team:m.batting+" are batting.",
    unknown:refusal
  };
}
function classify(q) {
  const s=q.toLowerCase().trim().replace(/[?.!]+$/,"").replace(/['’]s\b/g," is").replace(/\s+/g," ");
  if (/^(who (is |has )?(the )?(current )?(top scorer|highest (run scorer|scorer)|most runs|scored (the )?most runs)|top scorer|sabse zyada runs kisne banaye)( (today|so far|in this innings))?$/.test(s)) return 'leader';
  if (/^(what (is )?(the )?)?(current )?(run rate|crr)( right now)?$/.test(s)) return 'rate';
  if (/^(what (is )?(the )?)?(current |live )?(score|scorecard|overs|match score)( now)?$/.test(s)) return 'score';
  if (/^(what happened (on |in )?(the )?)?(last|latest|previous) (ball|delivery)$/.test(s)) return 'last';
  if (/^(what (is )?(the )?target|target|how many runs (are )?(needed|required)( to win)?)$/.test(s)) return 'target';
  if (/^(how many )?(legal )?balls( are)? (left|remaining)( in this innings)?$/.test(s))return 'remaining';
  if (/^(what (is )?(the )?)?(required run rate|rrr)$/.test(s))return 'required';
  if (/^(how many )?wickets( (have fallen|lost|down))?$/.test(s)) return 'wickets';
  if (/^(who is|which team is) batting( now)?$/.test(s)) return 'team';
  return 'unknown';
}
async function groundedAnswer(question,match,generate) {
  const menu=answers(match);
  const intent=classify(question);
  if(intent==='unknown'||menu[intent]===refusal) return {answer:refusal,source:'stored-data'};
  try {
    const choice=await generate("Select the field answering the question. Output only one key from options. Choose unknown if unsupported.",{question,options:menu});
    if(choice===intent) return {answer:menu[intent],source:'gemini+stored-data'};
  } catch { /* Stored answer remains available during a provider outage. */ }
  return {answer:menu[intent],source:'stored-data'};
}
module.exports={groundedAnswer,refusal};
