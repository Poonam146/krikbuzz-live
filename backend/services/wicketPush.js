const webpush = require('web-push');
const hosts = new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com']);
function valid(sub) {
  try {
    const u = new URL(sub.endpoint);
    return u.protocol==='https:' && hosts.has(u.hostname) && !u.port && !u.username && !u.password &&
      u.href===sub.endpoint && u.href.length<2048 && u.pathname.length>1 && !u.hash &&
      /^[\w-]{87}$/.test(sub.keys.p256dh) && /^[\w-]{22}$/.test(sub.keys.auth);
  } catch { return false; }
}
module.exports = function mountPush(app,pool,authenticate,provider=webpush){
  // Keep one signing identity across deploys. Only the public key leaves the server.
  let setup;
  async function initialize(){
    await pool.query('CREATE TABLE IF NOT EXISTS wicket_identity (id int PRIMARY KEY CHECK(id=1),pub text NOT NULL,priv text NOT NULL)');
    await pool.query('CREATE TABLE IF NOT EXISTS wicket_devices (endpoint text PRIMARY KEY, owner_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE, keys jsonb NOT NULL)');
    const pair=provider.generateVAPIDKeys();
    await pool.query('INSERT INTO wicket_identity VALUES(1,$1,$2) ON CONFLICT DO NOTHING',[pair.publicKey,pair.privateKey]);
    const {rows:[key]}=await pool.query('SELECT pub,priv FROM wicket_identity WHERE id=1');
    return {subject:'https://krikbuzz-live-xi-green.vercel.app',publicKey:key.pub,privateKey:key.priv};
  }
  const ready=()=>setup??=initialize().catch(e=>{setup=null;throw e});
  const route=fn=>async(req,res)=>{
    try{await fn(req,res,await ready())}
    catch{res.status(503).json({error:'Wicket alerts temporarily unavailable'})}
  };
  app.get('/api/push/key',route((req,res,key)=>res.json({publicKey:key.publicKey})));
  app.post('/api/push/subscribe',authenticate,route(async(req,res)=>{
    const sub=req.body;
    if(!valid(sub))return res.status(400).json({error:'Unsupported subscription'});
    const {endpoint,keys:{auth,p256dh}}=sub;
    const result=await pool.query(`INSERT INTO wicket_devices(endpoint,owner_id,keys)
      SELECT $1,$2,$3 WHERE (SELECT count(*) FROM wicket_devices WHERE owner_id=$2)<5
      OR EXISTS(SELECT 1 FROM wicket_devices WHERE endpoint=$1 AND owner_id=$2)
      ON CONFLICT(endpoint) DO UPDATE SET keys=excluded.keys,owner_id=excluded.owner_id RETURNING owner_id`,
      [endpoint,req.user.id,JSON.stringify({auth,p256dh})]);
    if(!result.rows.length)return res.status(409).json({error:'Device limit reached'});
    res.json({enabled:true});
  }));
  app.post('/api/push/remove',authenticate,route(async(req,res)=>{
    await pool.query('DELETE FROM wicket_devices WHERE endpoint=$1 AND owner_id=$2',[req.body?.endpoint,req.user.id]);
    res.json({enabled:false});
  }));
  return async ball=>{
    if(!ball.isWicket||ball.matchId!=='demo')return;
    const vapidDetails=await ready();
    const {rows}=await pool.query('SELECT endpoint,keys FROM wicket_devices');
    const payload=JSON.stringify({seq:ball.seq,body:ball.bowler+' dismisses '+ball.batsman+' · '+ball.battingTeam+' '+ball.totalRuns+'/'+ball.totalWickets+' ('+ball.overs+' overs)'});
    for(let i=0;i<rows.length;i+=10)await Promise.all(rows.slice(i,i+10).map(async sub=>{
      if(!valid(sub))return;
      try{await provider.sendNotification(sub,payload,{vapidDetails,TTL:60,timeout:5000,urgency:'high'})}
      catch(e){
        if([404,410].includes(e.statusCode))await pool.query('DELETE FROM wicket_devices WHERE endpoint=$1',[sub.endpoint]);
        else console.warn('Wicket push delivery failed',e.statusCode||'network');
      }
    }));
  };
};
