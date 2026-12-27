// Vercel WebSocket entry. Render is the sole source of truth and owns replay.
import http from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';

const server = http.createServer((req,res) => {
  res.writeHead(426, {Upgrade:'websocket'}).end('WebSocket upgrade required');
});
const hub = new WebSocketServer({server, maxPayload:4096, perMessageDeflate:false});
hub.on('connection', (client, req) => {
  const query=new URL(req.url,'http://localhost').searchParams;
  const since=query.get('since')??'0';
  if(query.get('matchId')!=='demo'||!/^\d{1,10}$/.test(since)||Number(since)>2147483647){
    client.close(1008,'Invalid match or sequence');
    return;
  }
  const origin=new WebSocket('wss://krikbuzz-live-iel7.onrender.com/ws?matchId=demo&since='+since,
    {handshakeTimeout:35000,perMessageDeflate:false});
  const stop=()=>{
    if(origin.readyState<2) origin.terminate();
    if(client.readyState===WebSocket.OPEN) client.close(1012,'Reconnect from last sequence');
  };
  for(const socket of [client,origin]){
    socket.on('close',stop);
    socket.on('error',stop);
  }
  origin.on('message',(data,isBinary)=>{
    if(client.readyState!==WebSocket.OPEN)return;
    if(client.bufferedAmount>2*1024*1024)return stop();
    client.send(data,{binary:isBinary});
  });
});
export default server;
