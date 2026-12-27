const formats=[
  '{bowler} to {batter} — {result}.',
  '{result}! {bowler} to {batter}.',
  '{batter} faces {bowler} — {result}.',
  '{bowler} bowls to {batter}: {result}.',
  '{result} as {batter} faces {bowler}.'
];
function describe(b){
  if(b.isWicket)return 'Wicket';
  if(!b.isLegal)return (b.ballType==='wide'?'Wide':'No-ball')+', '+b.runs+' extra'+(b.runs===1?'':'s');
  return ['Dot ball','Single','Two runs','Three runs','Four runs','Five runs','Six runs'][b.runs]??b.runs+' runs';
}
function render(b,phrase){
  return (formats.includes(phrase)?phrase:formats[0])
    .replace('{bowler}',b.bowler).replace('{batter}',b.batsman).replace('{result}',describe(b));
}
module.exports={formats,describe,render};
