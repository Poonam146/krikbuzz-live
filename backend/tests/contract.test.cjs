const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const {once}=require('node:events');
const {WebSocket}=require('ws');

test('HTTP, auth, predictions, chat, AI and socket contract',async t=>{
  const pg=new PGlite();
  t.after(()=>pg.close());
  const sql=readFileSync(__dirname+'/../schema.sql','utf8');
  await pg.exec(sql);
  await pg.exec(sql);
  // Real PostgreSQL engine in memory. Do not open any connection to Neon.
  const pool={query:(...args)=>pg.query(...args),connect:async()=>({...pool,release(){}})};
  require.cache[require.resolve('../db')]={loaded:true,exports:pool};
  process.env.NODE_ENV='test';
  process.env.JWT_SECRET=require('node:crypto').randomBytes(32).toString('hex');
  process.env.GEMINI_API_KEY='stub';
  const actual=global.fetch;
  const {server,liveSockets}=require('../server');
  const sockets=[];
  t.after(()=>{for(const ws of sockets)ws.terminate();liveSockets.close();server.close();global.fetch=actual});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const game='/api/matches/demo';
  async function request(path,status,body,token){
    const r=await actual(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',
      ...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
    const data=await r.json();
    assert.equal(r.status,status,path+': '+data.error);
    return data;
  }
  global.fetch=async(url,opts)=>{
    assert.match(url,/generativelanguage/);
    const data=JSON.parse(JSON.parse(opts.body).contents[0].parts[0].text);
    const text=data.deliveries?JSON.stringify(data.deliveries.map(()=>data.formats[2])):data.text?(data.text.includes('spam')?'BLOCK':'ALLOW'):data.question?'leader':'{bowler} to {batter} — {result}.';
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]});
  };
  assert.deepEqual(await request('/api/health',200),{status:'ok'});
  assert.equal((await request('/api/matches',200))[0].id,'demo');
  const user={email:'fixture@example.invalid',password:'LocalFixture123',name:'Fixture',role:'admin'};
  const signup=await request('/api/auth/signup',201,user);
  assert.equal(signup.user.role,'fan');
  assert.ok(signup.token&&!signup.user.password_hash);
  await request('/api/auth/signup',409,user);
  await request('/api/auth/login',401,{...user,password:'wrong'});
  const fan=(await request('/api/auth/login',200,user)).token;
  const key=(await request('/api/push/key',200)).publicKey;
  assert.equal(key.length,87);
  const device={endpoint:'https://fcm.googleapis.com/fcm/send/example',keys:{auth:'a'.repeat(22),p256dh:'b'.repeat(87)}};
  await request('/api/push/subscribe',401,device);
  await request('/api/push/subscribe',400,{...device,endpoint:'https://example.invalid/'},fan);
  const push=require('web-push');
  const originalSend=push.sendNotification;
  const sent=[];
  push.sendNotification=async (subscription,payload)=>sent.push(JSON.parse(payload));
  t.after(()=>{push.sendNotification=originalSend});
  const notify=require('../services/wicketPush')(require('express')(),pool,()=>{});
  await request('/api/push/subscribe',200,device,fan);
  await request('/api/push/subscribe',200,device,fan);
  await notify({matchId:'demo',isWicket:false});
  assert.equal(sent.length,0);
  const wicket={matchId:'demo',isWicket:true,seq:42,bowler:'Roy',batsman:'Shah',battingTeam:'Delhi',totalRuns:50,totalWickets:1,overs:'6.1'};
  await notify(wicket);
  assert.equal(sent.length,1);
  assert.match(sent[0].body,/50\/1/);
  await request('/api/push/remove',200,device,fan);
  await notify(wicket);
  assert.equal(sent.length,1);
  assert.equal((await request('/api/push/key',200)).publicKey,key);
  await request(game+'/simulate',401,{});
  await request(game+'/simulate',403,{},fan);
  await pg.query("UPDATE users SET role='admin' WHERE id=1");
  const admin=(await request('/api/auth/login',200,user)).token;
  const pick={innings:1,over:1,bucket:'0-5'};
  await request(game+'/predictions',400,{...pick,bucket:'X'},fan);
  await request(game+'/predictions',201,pick,fan);
  await request(game+'/predictions',409,pick,fan);
  const connect=since=>{
    const ws=new WebSocket(base.replace('http','ws')+'/ws?matchId=demo&since='+since);
    sockets.push(ws);
    const events=[];
    ws.on('message',b=>events.push(JSON.parse(b)));
    return async type=>{
      const deadline=Date.now()+4000;
      while(!events.some(e=>e.type===type)){
        if(Date.now()>deadline)throw Error('Missing '+type);
        await new Promise(r=>setTimeout(r,15));
      }
      return events;
    };
  };
  const listen=connect(0);
  await listen('ready');
  // Force an opening wide, then six dots.
  const random=Math.random;
  try{
    for(let i=0;i<7;i++){
      Math.random=()=>i===0?0.08:0.13;
      const {ball}=await request(game+'/simulate',200,{},admin);
      assert.equal(ball.seq,i+1);
      if(!i)await request(game+'/predictions',409,pick,fan);
    }
  } finally {Math.random=random}
  assert.equal((await listen('leaderboard')).find(e=>e.type==='leaderboard').leaderboard[0].points,10);
  assert.equal((await request(game+'/leaderboard',200)).leaderboard[0].rank,1);
  assert.equal((await request(game+'/predictions/me',200,undefined,fan)).predictions[0].points,10);
  const until=Date.now()+3000;
  while((await listen('commentary')).filter(e=>e.type==='commentary').length<7 && Date.now()<until)await new Promise(done=>setTimeout(done,15));
  const captions=(await listen('commentary')).filter(e=>e.type==='commentary');
  assert.deepEqual(captions.map(e=>e.seq).sort(),[1,2,3,4,5,6,7]);
  assert.ok(captions.every(e=>e.commentarySource==='ai-gemini')); 
  const replay=await connect(5)('ready');
  assert.deepEqual(replay.map(m=>m.seq),[6,7,7]);
  assert.deepEqual((await request(game+'/balls?since=5',200)).balls.map(b=>b.seq),[6,7]);
  await request(game+'/balls?since=-1',400);
  assert.ok((await listen('commentary')).some(e=>e.commentarySource==='ai-gemini'));
  assert.match((await request(game+'/ask',200,{question:'Who is the top scorer?'})).answer,/Shah/);
  await request(game+'/chat',401,{text:'hello'});
  await request(game+'/chat',422,{text:'spam'},fan);
  for(let i=0;i<4;i++)await request(game+'/chat',201,{text:'Great match '+i},fan);
  await request(game+'/chat',429,{text:'one too many'},fan);
  assert.equal((await request(game+'/chat',200)).messages.length,4);
  await listen('chat');
  await pg.exec("UPDATE matches SET innings_finished=true");
  const recap=await request(game+"/recap",200);
  assert.equal(recap.highlights.length,3);
  assert.equal(recap.source,"data");
});
