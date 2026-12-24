import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Activity,ArrowRight,ArrowUpRight,Check,ChevronDown,CircleAlert,Clock3,Database,LogIn,LogOut,Menu,MessageCircle,Radio,Send,Sparkles,Target,Trophy,Wifi,WifiOff,X} from 'lucide-react';
import './style.css';

import {sampleMatch,sampleBalls} from './sample.js';
const preview=import.meta.env.VITE_USE_API!=='true';
const base='/api/matches/demo';
const formatTime=t=>new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
const getSession=()=>{try{return JSON.parse(sessionStorage.getItem('krikbuzz-session'))}catch{return null}};
async function api(path,{token,...opts}={}){
  if(preview)throw Error('This feature needs your backend. Preview shows sample data only.');
  const res=await fetch(path,{...opts,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...opts.headers}});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Request failed');
  return data;
}
const post=(path,body,token)=>api(path,{method:'POST',body:JSON.stringify(body),token});
function BallChip({ball}){
  const label=ball.kind==='wicket'?'W':ball.kind==='wide'?'Wd':ball.kind==='no-ball'?'Nb':String(ball.runs);
  return <span className={'ball-chip '+(ball.wicket?'wicket':ball.runs>=4?'boundary':!ball.legal?'extra':'')} title={ball.kind} aria-label={ball.kind+' '+ball.runs+' runs'}>{label}</span>;
}
function Panel({title,icon:Icon,aside,children,className=''}){return <section className={'panel '+className}><header className="panel-heading"><div className="flex items-center gap-2">{Icon&&<Icon size={18}/>}<h2>{title}</h2></div>{aside}</header>{children}</section>;}
function Notice({children,error=false}){return <p role={error?'alert':'status'} className={'notice '+(error?'error':'')}>{children}</p>;}
function AuthModal({close,onSuccess}){
  const [signup,setSignup]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState('');
  const dialog=useRef(null);
  useEffect(()=>{dialog.current?.showModal(); const previous=document.activeElement;return()=>previous?.focus()},[]);
  async function submit(e){e.preventDefault();setBusy(true);setError('');try{onSuccess(await post('/api/auth/'+(signup?'signup':'login'),{email,password,...(signup?{name}:{})}));close();}catch(e){setError(e.message)}finally{setBusy(false)}}
  return <dialog ref={dialog} onCancel={close} className="auth-modal">
    <div className="flex items-center justify-between"><div className="brand small"><div className="brand-mark"><Activity size={21}/></div>Krikbuzz<span>Live</span></div><button className="icon-btn" aria-label="Close sign in" onClick={close}><X size={22}/></button></div>
    <h2>{signup?'Join the match':'Welcome back'}</h2><p className="muted">Sign in to predict overs and join fan chat.</p>
    <form onSubmit={submit} className="auth-form">
      {signup&&<label>Your name<input required maxLength={80} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>}
      <label>Email<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Password<input required type="password" minLength={8} maxLength={72} autoComplete={signup?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      {error&&<Notice error>{error}</Notice>}
      <button className="primary" disabled={busy}>{busy?'Please wait…':signup?'Create account':'Sign in'}<ArrowRight size={16}/></button>
    </form><button className="link-btn" onClick={()=>{setSignup(!signup);setError('')}}>{signup?'Already a fan? Sign in':'New here? Create an account'}</button>
  </dialog>;
}
function App(){
  const [session,setSession]=useState(preview?null:getSession),[authOpen,setAuthOpen]=useState(false);
  const [match,setMatch]=useState(null),[balls,setBalls]=useState([]),[leaderboard,setLeaderboard]=useState([]),[messages,setMessages]=useState([]);
  const [connection,setConnection]=useState('Connecting'),[initialError,setInitialError]=useState(''),[attempt,setAttempt]=useState(0);
  const [aiConfigured,setAiConfigured]=useState(null),[predictions,setPredictions]=useState([]),[tab,setTab]=useState('feed');
  const [predBusy,setPredBusy]=useState(false),[predStatus,setPredStatus]=useState(null),[pendingBucket,setPendingBucket]=useState('');
  const [chatText,setChatText]=useState(''),[chatBusy,setChatBusy]=useState(false),[chatError,setChatError]=useState('');
  const [question,setQuestion]=useState(''),[askBusy,setAskBusy]=useState(false),[answers,setAnswers]=useState([]),[askError,setAskError]=useState('');
  const lastSeq=useRef(0), token=session?.token;
  const feedRef=useRef(null);
  function mergeMessage(message){setMessages(old=>[...old.filter(m=>m.id!==message.id),message].sort((a,b)=>a.id-b.id).slice(-60))}
  function takeBall(ball){
    if(ball.seq<=lastSeq.current)return;
    if(ball.seq!==lastSeq.current+1)throw Error('Sequence gap');
    lastSeq.current=ball.seq;
    setMatch(old=>({...old,...ball.score,lastSeq:ball.seq}));
    setBalls(old=>[ball,...old.filter(b=>b.seq!==ball.seq)].slice(0,80));
    if(ball.overComplete||ball.inningsComplete)refreshPredictions();
  }
  async function refreshPredictions(){
    if(token){try{const d=await api(base+'/predictions/me',{token});setPredictions(d.predictions)}catch{}}
  }
  useEffect(()=>{refreshPredictions();},[token]);
  useEffect(()=>{
    if(preview){
      setMatch(sampleMatch);setBalls(sampleBalls);setConnection('Preview');
      setLeaderboard([{id:1,name:'Riya',rank:1,correct:1,predictions:1,points:10}]);
      setMessages([{id:1,name:'Riya',text:'What a start!',timestamp:Date.now()}]);
      return;
    }
    let socket,timer,stopped=false,initialized=false,retry=1000;
    lastSeq.current=0;setInitialError('');setConnection('Connecting');
    async function load(){
      try{
        const [matches,board,chat,status]=await Promise.all([api('/api/matches'),api(base+'/leaderboard'),api(base+'/chat'),api('/api/status')]);
        if(stopped)return;
        const current=Array.isArray(matches)?matches.find(m=>m.id==='demo'):matches.matches?.find(m=>m.id==='demo');
        if(!current)throw Error('Demo match is not available');
        const {balls:history}=await api(base+'/balls?since='+Math.max(0,current.lastSeq-70));
        if(stopped)return;
        const latest=history.at(-1);
        lastSeq.current=latest?.seq??current.lastSeq;
        setMatch({...current,...latest?.score,lastSeq:lastSeq.current});setBalls(history.slice(-80).reverse());
        setLeaderboard(board.leaderboard);setMessages(chat.messages);setAiConfigured(status.aiConfigured);
        initialized=true;connect();
      }catch(e){if(!stopped){setInitialError(e.message);setConnection('Offline')}}
    }
    function connect(){
      if(stopped)return;
      setConnection('Connecting');
      socket=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws?matchId=demo&since='+lastSeq.current);
      socket.onopen=()=>{};
      socket.onmessage=message=>{
        if(stopped)return;
        const data=JSON.parse(message.data);
        try{
          if(data.type==='ball')takeBall(data);
          if(data.type==='ready'){
            setConnection('Live');retry=1000;
            Promise.all([api(base+'/chat'),api(base+'/leaderboard')]).then(([chat,board])=>{
              if(stopped)return;
              setMessages(old=>[...new Map([...chat.messages,...old].map(m=>[m.id,m])).values()].sort((a,b)=>a.id-b.id).slice(-60));
              setLeaderboard(board.leaderboard);
            }).catch(()=>{});
          }
          if(data.type==='commentary')setBalls(old=>old.map(b=>b.seq===data.seq?{...b,commentary:data.commentary,commentarySource:data.commentarySource}:b));
          if(data.type==='leaderboard')setLeaderboard(data.leaderboard);
          if(data.type==='chat')mergeMessage(data.message);
        }catch{socket.close()}
      };
      socket.onerror=()=>socket.close();
      socket.onclose=()=>{
        if(stopped)return;setConnection('Reconnecting');
        timer=setTimeout(connect,retry);retry=Math.min(retry*2,10000);
      };
    }
    load();
    return()=>{stopped=true;clearTimeout(timer);socket?.close();if(!initialized)setConnection('Offline')};
  },[attempt]);
  useEffect(()=>{if(match?.lastSeq)refreshPredictions()},[match?.prediction?.innings,match?.prediction?.over]);
  function login(data){setSession(data);sessionStorage.setItem('krikbuzz-session',JSON.stringify(data));}
  function logout(){setSession(null);sessionStorage.removeItem('krikbuzz-session');setPredictions([]);setPredStatus(null);}
  const next=match?.prediction;
  const selected=predictions.find(p=>p.innings===next?.innings&&p.over===next?.over)?.bucket;
  async function predict(bucket){
    if(!session){setAuthOpen(true);return}if(!next||predBusy)return;
    setPredBusy(true);setPendingBucket(bucket);setPredStatus(null);
    try{const {prediction}=await post(base+'/predictions',{innings:next.innings,over:next.over,bucket},token);
      setPredictions(old=>[prediction,...old.filter(p=>p.innings!==prediction.innings||p.over!==prediction.over)]);
      setPredStatus({text:'Prediction saved!',error:false});
    }catch(e){setPredStatus({text:e.message,error:true})}finally{setPredBusy(false);setPendingBucket('')}
  }
  async function sendChat(e){e.preventDefault();if(!session){setAuthOpen(true);return}if(!chatText.trim())return;
    setChatBusy(true);setChatError('');try{const {message}=await post(base+'/chat',{text:chatText},token);mergeMessage(message);setChatText('')}
    catch(e){setChatError(e.message)}finally{setChatBusy(false)}
  }
  async function ask(text){if(!text.trim()||askBusy)return;setAskBusy(true);setAskError('');
    try{const {answer,source}=await post(base+'/ask',{question:text});setAnswers(old=>[{question:text,answer,source},...old].slice(0,10));setQuestion('')}
    catch(e){setAskError(e.message)}finally{setAskBusy(false)}
  }
  const currentBalls=match?balls.filter(b=>b.innings===match.innings):[];
  const latest=currentBalls[0];const recent=currentBalls.filter(b=>b.over===latest?.over).slice(0,12).reverse();
  const userRow=leaderboard.find(r=>r.id===session?.user?.id);
  const displayTabs=[['feed','Live feed'],['scorecard','Scorecard'],['chat','Fan chat']];
  return <div className="app">
    <header className="site-header"><div className="header-inner">
      <a href="/" className="brand" aria-label="Krikbuzz Live home"><span className="brand-mark"><Activity size={24} strokeWidth={2.8}/></span>Krikbuzz<span>Live</span></a>
      <nav aria-label="Main navigation"><a className="active-nav" href="#match">Match centre</a><a href="#predictions">Predictions</a><a href="#ask">Ask AI</a></nav>
      <div className="header-actions">
        <span className={'connection '+(connection==='Live'?'online':'')} role="status">{connection==='Live'?<Wifi size={15}/>:<WifiOff size={15}/>}<span>{connection}</span></span>
        {session?<button className="signin" onClick={logout} title={'Signed in as '+session.user.name}><LogOut size={16}/><span>Sign out</span></button>:<button className="signin" onClick={()=>setAuthOpen(true)}><LogIn size={16}/><span>Sign in</span></button>}
      </div>
    </div></header>
    <main className="main-wrap" id="match">
      <div className="page-intro"><div><div className="eyebrow"><span className="mini-live"/>{connection==='Live'?'LIVE MATCH CENTRE':'MATCH CENTRE'}</div><h1>Every ball. Every moment.</h1><p>{preview?'Frontend preview. Sign-in, predictions, chat and AI need your backend.':'Follow the live demo match, make your picks and talk cricket.'}</p></div><span className="simulation"><Database size={14}/> {preview?'Sample data · offline':'Simulated match'}</span></div>
      {initialError?<section className="panel p-8"><h2>Match could not load</h2><Notice error>{initialError}</Notice><button className="primary mt-4" onClick={()=>setAttempt(a=>a+1)}>Retry connection</button></section>:!match?<section className="panel skeleton-card" aria-busy="true"><div className="loading-dot"/>Loading match…</section>:<>
      <section className="hero-panel" aria-label="Match scoreboard">
        <div className="hero-top"><span className="live-label"><span className="mini-live"/> {connection==='Live'?'LIVE':preview?'SAMPLE':'RECONNECTING'}</span><span>T20 · Match {match.matchNumber} · Innings {match.inningsNumber}</span><span>DEMO</span></div>
        <div className="score-main">
          <div className="team-block">
            <div className={'team-emblem '+(match.battingShort==='MUM'?'mumbai':'delhi')}><span>{match.battingShort?.slice(0,1)}</span></div>
            <div><div className="team-name">{match.batting}</div><span className="batting-tag">BATTING</span></div>
          </div>
          <div className="score-core"><div className="score" aria-label={match.runs+' runs for '+match.wickets+' wickets'}>{match.runs}<span>/{match.wickets}</span></div><div className="score-overs">{match.overs} / 20 overs</div></div>
          <div className="team-block opponent"><div><div className="team-name">{match.bowling}</div><span className="bowling-tag">FIELDING</span></div><div className={'team-emblem '+(match.bowlingShort==='MUM'?'mumbai':'delhi')}><span>{match.bowlingShort?.slice(0,1)}</span></div></div>
        </div>
        <div className="hero-stats">
          <div><span>CURRENT RUN RATE</span><strong>{match.runRate.toFixed(2)}</strong></div>
          <div><span>BALLS BOWLED</span><strong>{match.legalBalls}<small>/120</small></strong></div>
          <div><span>{match.target!==null?'RUNS TO WIN':'CURRENT OVER'}</span><strong>{match.target!==null?Math.max(0,match.target-match.runs):match.overRuns}<small> runs</small></strong></div>
          <div className="last-delivery"><span>THIS OVER</span><div className="flex gap-1.5 flex-wrap">{recent.length?recent.map(b=><BallChip key={b.seq} ball={b}/>):<small>Awaiting first ball</small>}</div></div>
        </div>
        {match.finished&&<div className="innings-end"><Check size={15}/> {match.result?match.result+'. ':''}Innings complete. Next innings begins with the next delivery.</div>}
      </section>
      <div className="content-grid">
        <div className="left-column">
          <Panel title="Match activity" icon={Radio} aside={<span className="small-label"><span className="pulse-dot"/> {preview?'Sample over':'Every 3 seconds'}</span>}>
            <div className="tab-strip" role="tablist" aria-label="Match details">{displayTabs.map(([key,label])=><button key={key} role="tab" aria-selected={tab===key} onClick={()=>setTab(key)} className={tab===key?'selected-tab':''}>{label}</button>)}</div>
            {tab==='feed'&&<div className="feed" role="tabpanel" aria-label="Live feed" ref={feedRef}>
              {currentBalls.length?currentBalls.map((b,i)=><article key={b.seq} className={'delivery '+(i===0?'latest':'')}>
                <div className="delivery-over"><strong>{b.over-1}.{b.ballInOver}</strong><span>{formatTime(b.timestamp)}</span></div>
                <BallChip ball={b}/><div className="delivery-info"><p><b>{b.bowler}</b> to <b>{b.batter}</b> <span className="outcome">{b.kind==='wicket'?'WICKET':b.kind==='four'?'FOUR':b.kind==='six'?'SIX':b.kind.replace('-',' ')}</span></p><p className="commentary">{b.commentary}</p><span className="commentary-source">{b.commentarySource?.startsWith('ai')?<><Sparkles size={11}/> AI commentary</>:<>Match data</>}</span></div>
                <div className="delivery-score">{b.score.runs}/{b.score.wickets}</div>
              </article>):<div className="empty-state"><Radio/><p>Waiting for the first delivery.</p></div>}
            </div>}
            {tab==='scorecard'&&<div role="tabpanel" className="table-wrap"><div className="scorecard-caption"><strong>{match.batting}</strong><span>{match.runs}/{match.wickets} ({match.overs})</span></div><table><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>{match.batters.filter(b=>b.balls||b.out||[match.striker,match.nonStriker].includes(b.name)).map(b=><tr key={b.name}><td>{b.name} {b.name===match.striker&&!b.out?'*':''}<small>{b.out?' out':' not out'}</small></td><td className="font-bold">{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls?(b.runs*100/b.balls).toFixed(1):'0.0'}</td></tr>)}</tbody></table>{match.completed?.length>0&&<div className="completed"><h3>Previous innings</h3>{match.completed.map(s=><p key={s.innings}>{s.team} · {s.runs}/{s.wickets} ({s.overs})</p>)}</div>}</div>}
            {tab==='chat'&&<div role="tabpanel" className="chat-panel"><div className="chat-banner"><MessageCircle size={15}/> AI-moderated fan chat <span>{messages.length} recent</span></div><div className="chat-log" role="log">{messages.length?messages.map(m=><div className="chat-line" key={m.id}><span className="avatar">{m.name.slice(0,1).toUpperCase()}</span><div><p><b>{m.name}</b> <small>{formatTime(m.timestamp)}</small></p><p>{m.text}</p></div></div>):<div className="empty-state"><MessageCircle/><p>Be the first fan to start the conversation.</p></div>}</div>{chatError&&<Notice error>{chatError}</Notice>}<form onSubmit={sendChat} className="chat-form"><input aria-label="Chat message" placeholder={session?'Say something…':'Sign in to join chat'} value={chatText} maxLength={500} onChange={e=>setChatText(e.target.value)} disabled={chatBusy||!session}/><button aria-label={session?"Send message":"Sign in to chat"} className="primary" type={session?'submit':'button'} onClick={()=>!session&&setAuthOpen(true)} disabled={chatBusy||!!session&&!chatText.trim()}>{session?<Send size={17}/>:<LogIn size={16}/>}<span>{session?'Send':'Sign in'}</span></button></form></div>}
          </Panel>
          <Panel title="Ask the match" className="ask-panel" icon={Sparkles} aside={<span className="ai-pill">{aiConfigured?'GEMINI':'DATA MODE'}</span>}>
            <div id="ask" className="ask-body"><p>Get answers from the live scorecard, not guesses.</p><div className="suggestions">{['Who is the top scorer?','What is the run rate?','What happened on the last ball?'].map(q=><button key={q} onClick={()=>ask(q)} disabled={askBusy}>{q}<ArrowUpRight size={12}/></button>)}</div>
              <form className="ask-form" onSubmit={e=>{e.preventDefault();ask(question)}}><input value={question} maxLength={400} onChange={e=>setQuestion(e.target.value)} aria-label="Ask a match question" placeholder="Ask anything about this match…"/><button className="primary" disabled={askBusy||!question.trim()}>{askBusy?'Thinking…':'Ask'}<Sparkles size={16}/></button></form>
              {askError&&<Notice error>{askError}</Notice>}
              <div className="answers" aria-live="polite">{answers.map((a,i)=><div key={i} className="answer"><div className="question-line">{a.question}</div><div className="answer-body"><Sparkles size={18}/><div>{a.answer}<small>{a.source==='gemini+stored-data'?'Gemini + verified match data':'Verified match data'}</small></div></div></div>)}</div>
            </div>
          </Panel>
        </div>
        <aside className="right-column">
          <Panel title="Predict the next over" icon={Target} aside={<span className="points-pill">+10 pts</span>}>
            <div className="prediction-body" id="predictions"><div className="prediction-meta"><div><span>NEXT OPEN OVER</span><strong>{next?.over??'—'} <small>· Innings {next?.innings??'—'}</small></strong></div><Clock3 size={21}/></div><p>How many runs will be scored?</p>
              <div className="bucket-options">{[['0-5','0–5','Low scoring'],['6-10','6–10','Balanced'],['11+','11+','Big over']].map(([key,label,hint])=><button key={key} onClick={()=>predict(key)} disabled={!!selected||predBusy||!next||connection!=='Live'} className={'bucket '+(selected===key||pendingBucket===key?'chosen':'')}><strong>{label}</strong><small>{hint}</small>{selected===key&&<Check size={15} className="chosen-check"/>}</button>)}</div>
              <div className="prediction-footer"><span>{selected?<><Check size={14}/> Your pick: {selected}</>:<>Locks when the over begins</>}</span><span>+3 for adjacent</span></div>
              {predStatus&&<Notice error={predStatus.error}>{predStatus.text}</Notice>}
              {!session&&<button className="secondary w-full mt-3" onClick={()=>setAuthOpen(true)}>Sign in to predict <ArrowRight size={15}/></button>}
            </div>
          </Panel>
          <Panel title="Fan leaderboard" icon={Trophy} aside={<span className="small-label">Live rankings</span>}>
            {userRow&&<div className="my-rank"><span>Your rank #{userRow.rank}</span><strong>{userRow.points} pts</strong></div>}
            <div className="leader-head"><span>RANK / FAN</span><span>POINTS</span></div>
            {leaderboard.length?<div className="leader-list">{leaderboard.slice(0,12).map(row=><div className="leader-row" key={row.id}><strong className={'rank rank-'+row.rank}>{String(row.rank).padStart(2,'0')}</strong><span className="avatar">{row.name.slice(0,1).toUpperCase()}</span><div className="grow min-w-0"><b title={row.name}>{row.name}</b><small>{row.correct} correct · {row.predictions} picks</small></div><strong className="leader-points">{row.points}</strong></div>)}</div>:<div className="empty-state"><Trophy/><p>No predictions yet. Make the first pick!</p></div>}
          </Panel>
          <Panel title="Match details" icon={Activity}><div className="details-body"><div><span>Format</span><b>T20 simulation</b></div><div><span>Match ID</span><b>demo</b></div><div><span>Delivery sequence</span><b>#{match.lastSeq}</b></div><div><span>Connection</span><b className={connection==='Live'?'text-green':'muted'}>{connection==='Live'?'WebSocket live':connection}</b></div><div><span>AI service</span><b>{aiConfigured?'Configured':'Fallback mode'}</b></div></div></Panel>
        </aside>
      </div></>}
      <footer className="footer"><span>Krikbuzz Live · Simulated cricket experience</span><span>{preview?'Static sample data':'Match data is fictional and updated in real time.'}</span></footer>
    </main>
    {authOpen&&<AuthModal close={()=>setAuthOpen(false)} onSuccess={login}/>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
