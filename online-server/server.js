const http = require('http');
const WebSocket = require('ws');
const crypto = require('crypto');
const server = http.createServer((req,res)=>{
  if(req.url==='/health'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,service:'sinuca2d-online'}));}
  res.writeHead(200,{'content-type':'text/plain'});res.end('Sinuca 2D online server');
});
const wss = new WebSocket.Server({server});
const rooms = new Map();
const code = () => crypto.randomBytes(3).toString('hex').toUpperCase();
function send(ws,obj){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj));}
function leave(ws){if(!ws.room)return;const r=rooms.get(ws.room);if(r){r.players.delete(ws);for(const p of r.players)send(p,{type:'peer',connected:false});if(!r.players.size)rooms.delete(ws.room);}ws.room=null;}
wss.on('connection',ws=>{
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw.toString())}catch{return}
    if(m.type==='create'){
      leave(ws);let c;do{c=code()}while(rooms.has(c));
      const r={players:new Set([ws]),host:ws};rooms.set(c,r);ws.room=c;ws.seat=0;send(ws,{type:'room',code:c,seat:0});
    } else if(m.type==='join'){
      const c=String(m.code||'').toUpperCase(),r=rooms.get(c);
      if(!r){send(ws,{type:'error',message:'Sala não encontrada'});return}
      if(r.players.size>=2){send(ws,{type:'error',message:'Sala cheia'});return}
      leave(ws);r.players.add(ws);ws.room=c;ws.seat=1;
      send(ws,{type:'room',code:c,seat:1});for(const p of r.players)send(p,{type:'peer',connected:true});
    } else if(m.type==='state'){
      const r=rooms.get(ws.room);if(!r||r.host!==ws)return;
      for(const p of r.players)if(p!==ws)send(p,{type:'state',payload:m.payload});
    } else if(m.type==='shot'){
      const r=rooms.get(ws.room);if(!r||r.host!==ws&&ws.seat!==1)return;
      if(r.host!==ws)send(r.host,{type:'shot',x:Number(m.x),y:Number(m.y),power:Number(m.power)});
    }
  });
  ws.on('close',()=>leave(ws));ws.on('error',()=>leave(ws));
});
const port=process.env.PORT||8080;
server.listen(port,'0.0.0.0',()=>console.log('Sinuca online server listening on '+port));