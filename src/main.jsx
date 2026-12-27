import {build,append,overs} from './cricket.mjs';
import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Activity,ArrowRight,ArrowUpRight,Check,ChevronDown,CircleAlert,Clock3,Database,LogIn,LogOut,Menu,MessageCircle,Radio,Send,Sparkles,Target,Trophy,Wifi,WifiOff,X} from 'lucide-react';
import './style.css';

import {sampleMatch,sampleBalls} from './sample.js';
const preview=import.meta.env.VITE_USE_API==='false';
const base='/api/matches/demo';
const formatTime=t=>new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
const getSession=()=>{try{return JSON.parse(sessionStorage.getItem('krikbuzz-session'))}catch{return null}};
async function api(path,{token,...opts}={}){
  if(preview)throw Error('This feature needs your backend. Preview shows sample data only.');
  const res=await fetch(path,{...opts,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...opts.headers}});
  const body=await res.text();
  let data;
  try{data=JSON.parse(body)}catch{throw Error('Backend response missing for '+path.split('?')[0]+' ('+res.status+'). Check port 8080.') }
  if(!res.ok)throw Error(data.error||'Request failed');
  return data;
}
const post=(path,body,token)=>api(path,{method:'POST',body:JSON.stringify(body),token});
function WicketAlerts({token,login}){
  const [sub,setSub]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const supported='serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  useEffect(()=>{
    if(!supported)return;
    navigator.serviceWorker.ready.then(reg=>reg.pushManager.getSubscription()).then(setSub).catch(()=>setNotice('Unable to check this device.'));
  },[]);
  async function toggle(){
    if(!token&&!sub)return login();
    setBusy(true);setNotice('');
    try{
      if(sub){
        await sub.unsubscribe();
        setSub(null);
        if(token)await post('/api/push/remove',{endpoint:sub.endpoint},token).catch(()=>{});
        setNotice('Wicket alerts off on this device.');
        return;
      }
      if(await Notification.requestPermission()!=='granted'){
        setNotice('Alerts off. Allow notifications in browser settings to enable them.');
        return;
      }
      const {publicKey}=await api('/api/push/key');
      const applicationServerKey=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      const registration=await navigator.serviceWorker.getRegistration();
      if(!registration?.active)throw Error('Reload the page to activate alerts.');
      const device=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
      try{await post('/api/push/subscribe',device.toJSON(),token)}
      catch(error){await device.unsubscribe();throw error}
      setSub(device);setNotice('Alerts stay on after sign-out. Turn them off here anytime.');
    }catch(error){setNotice('Could not update alerts. '+error.message)}
    finally{setBusy(false)}
  }
  if(preview)return null;
  return <div style={{marginBottom:16}}>{supported?
    <button className="signin" disabled={busy} onClick={toggle} aria-pressed={!!sub}>
      {busy?'Updating…':sub?'Turn off wicket alerts':token?'Enable wicket alerts':'Sign in for wicket alerts'}
    </button>:<small>Push alerts unavailable in this browser.</small>}
    <small role="status" style={{display:'block',marginTop:4}}>{notice}</small></div>
}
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
  useEffect(()=>{const previous=document.activeElement;const modal=dialog.current;modal.showModal();return()=>{modal.close();if(previous?.isConnected)previous.focus();else document.querySelector('.header-actions button')?.focus()}},[]);
  async function submit(e){e.preventDefault();setBusy(true);setError('');try{onSuccess(await post('/api/auth/'+(signup?'signup':'login'),{email,password,...(signup?{name}:{})}));close();}catch(e){setError(e.message)}finally{setBusy(false)}}
  return <dialog aria-labelledby="auth-title" ref={dialog} onCancel={close} className="auth-modal">
    <div className="flex items-center justify-between"><div className="brand small"><div className="brand-mark"><Activity size={21}/></div>Krikbuzz<span>Live</span></div><button className="icon-btn" aria-label="Close sign in" onClick={close}><X size={22}/></button></div>
    <h2 id="auth-title">{signup?'Join the match':'Welcome back'}</h2><p className="muted">Sign in to predict overs and join fan chat.</p>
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
  const [chatLoadError,setChatLoadError]=useState(false);
  const [chatText,setChatText]=useState(''),[chatBusy,setChatBusy]=useState(false),[chatError,setChatError]=useState('');
  const [question,setQuestion]=useState(''),[askBusy,setAskBusy]=useState(false),[answers,setAnswers]=useState([]),[askError,setAskError]=useState('');
  const lastSeq=useRef(0), token=session?.token;
  const [listening,setListening]=useState(false),[recap,setRecap]=useState(null);
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  function dictate(){
    try{
      const mic=new Speech();
      mic.lang='en-IN';
      mic.onresult=e=>setQuestion(e.results[0][0].transcript.slice(0,400));
      mic.onerror=()=>setAskError('Voice input unavailable. Please type your question.');
      mic.onend=()=>setListening(false);
      setAskError('');setListening(true);mic.start();
    }catch{setListening(false);setAskError('Please type your question.')}
  }
  useEffect(()=>{
    if(preview||!match||tab!=='scorecard')return;
    let active=true;
    setRecap(null);
    api(base+'/recap').then(r=>{if(active)setRecap(r)}).catch(()=>{if(active)setRecap({error:true})});
    return ()=>{active=false}
  },[tab,match?.innings,match?.finished]);
  const feedRef=useRef(null);
  function mergeMessage(message){setMessages(old=>[...old.filter(m=>m.id!==message.id),message].sort((a,b)=>a.id-b.id).slice(-60))}
  const next=match?.prediction;
  const [revision,bump]=useState(0), [rankingError,setRankingError]=useState('');

  useEffect(()=>{
    if(preview||!match)return;
    let off=false,timer;
    async function refresh(){
      try{
        const board=await api(base+'/leaderboard');
        if(off)return;
        setLeaderboard(board.leaderboard);
        if(token){
          const mine=await api(base+'/predictions/me',{token});
          if(!off)setPredictions(mine.predictions);
        }
        if(!off)setRankingError('');
      }catch(e){if(!off)setRankingError(e.message)}
      finally{if(!off)timer=setTimeout(refresh,10000)}
    }
    refresh();
    return ()=>{off=true;clearTimeout(timer)}
  },[token,revision,next?.innings,next?.over,match?.finished,Math.floor((match?.legalBalls ?? 0) / 6),connection]);
  useEffect(()=>{setPredStatus(null)},[next?.innings,next?.over]);
  useEffect(()=>{
    if(preview){
      setMatch(sampleMatch);setBalls(sampleBalls);setConnection('Preview');
      setLeaderboard([{id:1,name:'Riya',rank:1,correct:1,predictions:1,points:10}]);
      setMessages([{id:1,name:'Riya',text:'What a start!',timestamp:Date.now()}]);
      return;
    }
    let socket,timer,stopped=false,initialized=false,retry=1000;
    lastSeq.current=0;setInitialError('');setConnection('Connecting');
    let state, retries=0;
    function renderState(){
      try{localStorage.setItem('krik-public',JSON.stringify({at:Date.now(),match:state.match}))}catch{}
      lastSeq.current=state.match.lastSeq;
      setMatch(state.match);setBalls(state.balls);
    }
    async function load(){
      try{
        const matches=await api('/api/matches');
        const current=(matches.matches||matches).find(m=>m.id==='demo');
        if(!current)throw Error('Demo match unavailable');
        let since=Math.max(0,Number(current.last_seq)-180),history=[];
        while(true){
          const data=await api(base+'/balls?since='+since);
          if(stopped)return;
          history=data.balls.filter(b=>+b.seq<=+current.last_seq).sort((a,b)=>a.seq-b.seq);
          if(!since||history.some(b=>+b.innings<+current.innings))break;
          since=Math.max(0,since-180);
        }
        state=build(current,history);
        renderState();initialized=true;connect();
      }catch(e){
        if(stopped)return;
        if(retries++<2){timer=setTimeout(load,1000);return}
        setInitialError(e.message);setConnection('Offline')
      }
    }
    function connect(){
      if(stopped)return;
      setConnection('Connecting');
      socket=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws?matchId=demo&since='+lastSeq.current);
      let resync=false;
      socket.onmessage=message=>{
        if(stopped)return;
        try{
          const data=JSON.parse(message.data);
          if(data.type==='ball'){
            const updated=append(state,data);
            if(!updated)throw Error('Resync');
            state=updated;renderState();
          }
          if(data.type==='ready'){
            setConnection('Live');retry=1000;retries=0;
            api(base+'/chat').then(chat=>{if(!stopped){setChatLoadError(false);setMessages(old=>[...new Map([...chat.messages,...old].map(m=>[m.id,m])).values()].slice(-60))}}).catch(()=>{if(!stopped)setChatLoadError(true)});
            api('/api/status').then(s=>{if(!stopped)setAiConfigured(s.aiConfigured)}).catch(()=>{});
          }
          if(data.type==='commentary'){
            state.balls=state.balls.map(b=>b.seq===data.seq?{...b,commentary:data.commentary,commentarySource:data.commentarySource}:b);
            setBalls(state.balls);
          }
          if(data.type==='leaderboard')bump(v=>v+1);
          if(data.type==='chat')mergeMessage(data.message);
        }catch{resync=true;socket.onmessage=null;socket.close()}
      };
      socket.onerror=()=>socket.close();
      socket.onclose=()=>{
        if(stopped)return;setConnection('Reconnecting');
        timer=setTimeout(resync?load:connect,retry);retry=Math.min(retry*2,10000);
      };
    }
    load();
    return()=>{stopped=true;clearTimeout(timer);socket?.close();if(!initialized)setConnection('Offline')};
  },[attempt]);
  function login(data){setSession(data);sessionStorage.setItem('krikbuzz-session',JSON.stringify(data));}
  function logout(){setSession(null);sessionStorage.removeItem('krikbuzz-session');setPredictions([]);setPredStatus(null);}

  const selected=predictions.find(p=>p.innings===next?.innings&&p.over===next?.over)?.bucket;
  async function predict(bucket){
    if(!session){setAuthOpen(true);return}if(!next||predBusy)return;
    setPredBusy(true);setPendingBucket(bucket);setPredStatus(null);
    try{const {prediction}=await post(base+'/predictions',{innings:next.innings,over:next.over,bucket},token);
      setPredictions(old=>[prediction,...old.filter(p=>p.innings!==prediction.innings||p.over!==prediction.over)]);
      setPredStatus({text:'Prediction saved!',error:false});
    }catch(e){setPredStatus({text:e.message,error:true})}finally{bump(v=>v+1);setPredBusy(false);setPendingBucket('')}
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
    <a className="skip-link" href="#match">Skip to match</a><header className="site-header"><div className="header-inner">
      <a href="/" className="brand" aria-label="KrikbuzzLive home"><span className="brand-mark"><Activity size={24} strokeWidth={2.8}/></span>Krikbuzz<span>Live</span></a>
      <nav aria-label="Main navigation"><a className="active-nav" href="#match">Match centre</a><a href="#predictions">Predictions</a><a href="#ask">Ask AI</a></nav>
      <div className="header-actions">
        <span className={'connection '+(connection==='Live'?'online':'')} role="status">{connection==='Live'?<Wifi size={15}/>:<WifiOff size={15}/>}<span>{connection}</span></span>
        {session?<button className="signin" onClick={logout} aria-label="Sign out" title={'Signed in as '+session.user.name}><LogOut size={16}/><span>Sign out</span></button>:<button className="signin" aria-label="Sign in" onClick={()=>setAuthOpen(true)}><LogIn size={16}/><span>Sign in</span></button>}
      </div>
    </div></header>
    <main className="main-wrap" id="match" tabIndex={-1}>
      <div className="page-intro"><div><div className="eyebrow"><span className="mini-live"/>{connection==='Live'?'LIVE MATCH CENTRE':'MATCH CENTRE'}</div><h1>Every ball. Every moment.</h1><p>{preview?'Frontend preview. Sign-in, predictions, chat and AI need your backend.':'Follow the live demo match, make your picks and talk cricket.'}</p></div><span className="simulation"><Database size={14}/> {preview?'Sample data · offline':'Simulated match'}</span></div>
      <WicketAlerts token={token} login={()=>setAuthOpen(true)}/>
      {initialError?<section className="panel p-8"><h2>Match could not load</h2><Notice error>{initialError}</Notice><button className="primary mt-4" onClick={()=>setAttempt(a=>a+1)}>Retry connection</button></section>:!match?<section className="panel skeleton-card" role="status" aria-busy="true"><div className="loading-dot"/>Loading match…</section>:<>
      <section className="hero-panel" aria-label="Match scoreboard">
        <div className="sr-only" role="status" aria-atomic="true">{match.batting} {match.runs} for {match.wickets}, {match.overs} overs</div>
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
            <div className="tab-strip" role="tablist" aria-label="Match details">{displayTabs.map(([key,label])=><button key={key} role="tab" id={'tab-'+key} tabIndex={tab===key?0:-1} aria-controls={tab===key?'activity-panel':undefined}
              onKeyDown={e=>{
                const i=displayTabs.findIndex(([id])=>id===key), n=displayTabs.length;
                const index={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1}[e.key];
                if(index===undefined)return;
                e.preventDefault();
                const id=displayTabs[index][0];setTab(id);
                document.getElementById('tab-'+id)?.focus();
              }} aria-selected={tab===key} onClick={()=>setTab(key)} className={tab===key?'selected-tab':''}>{label}</button>)}</div>
            {tab==='feed'&&<div className="feed" role="tabpanel" id="activity-panel" tabIndex={0} aria-labelledby={"tab-"+tab} ref={feedRef}>
              {currentBalls.length?currentBalls.slice(0,80).map((b,i)=><article key={b.seq} className={'delivery '+(i===0?'latest':'')}>
                <div className="delivery-over"><strong>{b.over-1}.{b.ballInOver}</strong><span>{formatTime(b.timestamp)}</span></div>
                <BallChip ball={b}/><div className="delivery-info"><p><b>{b.bowler}</b> to <b>{b.batter}</b> <span className="outcome">{b.kind==='wicket'?'WICKET':b.kind==='four'?'FOUR':b.kind==='six'?'SIX':b.kind.replace('-',' ')}</span></p><p className="commentary">{b.commentary}</p><span className="commentary-source">{b.commentarySource?.startsWith('ai')?<><Sparkles size={11}/> AI commentary</>:<>Match data</>}</span></div>
                <div className="delivery-score">{b.score.runs}/{b.score.wickets}</div>
              </article>):<div className="empty-state"><Radio/><p>Waiting for the first delivery.</p></div>}
            </div>}
            {tab==='scorecard'&&<div role="tabpanel" id="activity-panel" tabIndex={0} aria-labelledby={"tab-"+tab} className="table-wrap">{recap&&(recap.error?<p>Recap unavailable</p>:<details style={{padding:16}}><summary>Previous innings · {recap.runs}/{recap.wickets} · {recap.source} highlights</summary>{recap.highlights.map(line=><p key={line}>{line}</p>)}</details>)}<div className="scorecard-caption"><strong>{match.batting}</strong><span>{match.runs}/{match.wickets} ({match.overs})</span></div><table aria-label="Batting figures"><thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead><tbody>{match.batters.map(b=><tr key={b.name}><td>{b.name} <small>{b.out?' out':' not out'}</small></td><td className="font-bold">{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls?(b.runs*100/b.balls).toFixed(1):'0.0'}</td></tr>)}</tbody></table>
              {match.bowlers&&<>
                <div className="scorecard-caption"><span>Extras {match.extras}</span><b>Total {match.runs}/{match.wickets}</b></div>
                <div className="scorecard-caption"><b>{match.bowling}</b><span>Bowling</span></div>
                <table aria-label="Bowling figures"><thead><tr><th scope="col">Bowler</th><th scope="col">O</th><th scope="col">R</th><th scope="col">W</th><th scope="col">Economy</th></tr></thead>
                <tbody>{match.bowlers.map(p=><tr key={p.name}><td>{p.name}</td><td>{overs(p.balls)}</td><td>{p.runs}</td><td>{p.wickets}</td><td>{p.balls?(6*p.runs/p.balls).toFixed(2):'—'}</td></tr>)}</tbody></table>
              </>}{match.completed?.length>0&&<div className="completed"><h3>Previous innings</h3>{match.completed.map(s=><p key={s.innings}>{s.team} · {s.runs}/{s.wickets} ({s.overs})</p>)}</div>}</div>}
            {tab==='chat'&&<div role="tabpanel" id="activity-panel" tabIndex={0} aria-labelledby={"tab-"+tab} className="chat-panel"><div className="chat-banner"><MessageCircle size={15}/> AI-moderated fan chat <span>{messages.length} recent</span></div>{chatLoadError&&<Notice error>Chat history unavailable. Reconnect to retry.</Notice>}<div className="chat-log" role="log" aria-label="Fan messages" tabIndex={0}>{messages.length?messages.map(m=><div className="chat-line" key={m.id}><span className="avatar">{m.name.slice(0,1).toUpperCase()}</span><div><p><b>{m.name}</b> <small>{formatTime(m.timestamp)}</small></p><p>{m.text}</p></div></div>):<div className="empty-state"><MessageCircle/><p>Be the first fan to start the conversation.</p></div>}</div>{chatError&&<Notice error>{chatError}</Notice>}<form onSubmit={sendChat} className="chat-form"><input aria-label="Chat message" placeholder={session?'Say something…':'Sign in to join chat'} value={chatText} maxLength={500} onChange={e=>setChatText(e.target.value)} disabled={chatBusy||!session}/><button aria-label={session?"Send message":"Sign in to chat"} className="primary" type={session?'submit':'button'} onClick={()=>!session&&setAuthOpen(true)} disabled={chatBusy||!!session&&!chatText.trim()}>{session?<Send size={17}/>:<LogIn size={16}/>}<span>{session?'Send':'Sign in'}</span></button></form></div>}
          </Panel>
          <Panel title="Ask the match" className="ask-panel" icon={Sparkles} aside={<span className="ai-pill">{aiConfigured?'GEMINI':'DATA MODE'}</span>}>
            <div id="ask" className="ask-body"><p>Get answers from the live scorecard, not guesses.</p><div className="suggestions">{['Who is the top scorer?','What is the run rate?','What happened on the last ball?'].map(q=><button key={q} onClick={()=>ask(q)} disabled={askBusy}>{q}<ArrowUpRight size={12}/></button>)}</div>
              {Speech&&<div className="suggestions"><button type="button" disabled={listening||askBusy} onClick={dictate} aria-live="polite">{listening?'Listening…':'🎙 Dictate question'}</button></div>}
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
              {session&&predictions.slice(0,3).map(p=><div className="prediction-footer" key={p.id}><span>Innings {p.innings} · Over {p.over} · {p.bucket}</span><b>{p.points==null?'Pending':p.points+' pts'}</b></div>)}
              {predStatus&&<Notice error={predStatus.error}>{predStatus.text}</Notice>}
              {!session&&<button className="secondary w-full mt-3" onClick={()=>setAuthOpen(true)}>Sign in to predict <ArrowRight size={15}/></button>}
            </div>
          </Panel>
          <Panel title="Fan leaderboard" icon={Trophy} aside={<span className="small-label">Live rankings</span>}>
            {rankingError&&<Notice error>{rankingError}</Notice>}{userRow&&<div className="my-rank"><span>Your rank #{userRow.rank}</span><strong>{userRow.points} pts</strong></div>}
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


if(import.meta.env.PROD && !preview && 'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>console.warn('Offline mode unavailable'));
