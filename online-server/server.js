'use strict';
const http=require('http');
const crypto=require('crypto');
const {URL}=require('url');
const {getApps,initializeApp,cert,applicationDefault}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,FieldValue,Timestamp}=require('firebase-admin/firestore');
const {WebSocketServer,WebSocket}=require('ws');
const {simulateShot}=require('./physics');
const {resolveShot}=require('./rules');

function initFirebase(){
  if(getApps().length)return;
  const raw=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if(raw){initializeApp({credential:cert(JSON.parse(raw))});return;}
  if(process.env.GOOGLE_APPLICATION_CREDENTIALS){initializeApp({credential:applicationDefault()});return;}
  throw new Error('Configure FIREBASE_SERVICE_ACCOUNT_JSON no Render antes de iniciar o servidor.');
}
initFirebase();
const db=getFirestore(),auth=getAuth();
const PORT=Number(process.env.PORT)||8080;
const MAX_BODY=24*1024,MAX_WS=32*1024;
const rooms=new Map(),queue=[],tournamentWaiting=new Map();
const catalog={
 cues:[['Taco Clássico',0],['Taco de Carvalho',500],['Taco Rubi',1200],['Taco Lendário',2500],['Taco Dragão',4000],['Taco Neon',6000],['Taco Carbono',8500],['Taco Fênix',12000],['Taco Safira',18000],['Taco Imperial',25000],['Taco Prisma',32000],['Taco Eclipse',38000],['Taco Tempestade',46000],['Taco Cósmico',55000]].map(([name,price])=>({id:name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_'),name,price})),
 cloths:[['Verde Clássico',0],['Azul Torneio',900],['Vermelho Rubi',1400],['Verde Floresta',1800],['Azul Royal',2400],['Roxo Noturno',3200],['Bordô Premium',4200],['Carvão',5000],['Gelo Ártico',6200],['Jade Imperial',7400],['Magma',8600],['Nebulosa',9800]].map(([name,price])=>({id:name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,''),name,price})),
 tables:[['Brasil',0],['EUA',2150],['Japão',2800],['México',3450],['França',4100],['Reino Unido',4750],['Diamante',5400],['Vulcânica',6050],['Glacial',6700],['Cósmica',7350]].map(([name,price])=>({id:name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,''),name,price}))
};
const rate=new Map();
const now=()=>FieldValue.serverTimestamp();
const clean=(v,n=40)=>String(v??'').trim().replace(/[<>]/g,'').slice(0,n);
const json=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','access-control-allow-origin':'*','vary':'origin','x-content-type-options':'nosniff','referrer-policy':'no-referrer'});res.end(JSON.stringify(data));};
function limited(uid,key,limit=30,windowMs=60000){const k=uid+':'+key,t=Date.now(),a=(rate.get(k)||[]).filter(x=>t-x<windowMs);if(a.length>=limit){rate.set(k,a);return false;}a.push(t);rate.set(k,a);return true;}
async function readBody(req){let data='';for await(const chunk of req){data+=chunk;if(data.length>MAX_BODY)throw Object.assign(new Error('Corpo muito grande'),{status:413});}try{return data?JSON.parse(data):{};}catch{throw Object.assign(new Error('JSON inválido'),{status:400});}}
async function userFor(req){const h=req.headers.authorization||'',m=h.match(/^Bearer (.+)$/i);if(!m)throw Object.assign(new Error('Faça login para continuar.'),{status:401});try{return await auth.verifyIdToken(m[1],true);}catch{throw Object.assign(new Error('Sessão inválida ou expirada. Entre novamente.'),{status:401});}}
async function profile(uid){const ref=db.collection('users').doc(uid),snap=await ref.get(),p=snap.exists?snap.data():{};const patch={};if(!p.uid)patch.uid=uid;if(!p.playerTag)patch.playerTag=uid.slice(0,8).toUpperCase();if(!p.displayName)patch.displayName='Jogador';if(typeof p.xp!=='number')patch.xp=0;if(typeof p.wins!=='number')patch.wins=0;if(typeof p.losses!=='number')patch.losses=0;if(typeof p.coins!=='number')patch.coins=2500;if(!snap.exists)patch.createdAt=now();if(Object.keys(patch).length){patch.updatedAt=now();await ref.set(patch,{merge:true});Object.assign(p,patch);}const base=[['cues_taco_classico',{type:'cues',itemId:'taco_classico',name:'Taco Clássico'}],['cloths_verde_classico',{type:'cloths',itemId:'verde_classico',name:'Verde Clássico'}],['tables_brasil',{type:'tables',itemId:'brasil',name:'Brasil'}]];for(const [id,item] of base){const inv=ref.collection('inventory').doc(id);if(!(await inv.get()).exists)await inv.set({...item,ownedAt:now()});}return p;}
function safeProfile(d){return {uid:d.uid,playerTag:d.playerTag,displayName:d.displayName||'Jogador',avatar:d.avatar||'🎱',xp:d.xp||0,wins:d.wins||0,losses:d.losses||0,seasonXp:d.seasonXp||0,coins:d.coins||0,equippedCue:d.equippedCue||'Taco Clássico',equippedCloth:d.equippedCloth||'Verde Clássico',equippedTable:d.equippedTable||'Brasil'};}
async function handleApi(req,res,url){
 const path=url.pathname,method=req.method;
 if(path==='/health'&&method==='GET')return json(res,200,{ok:true,service:'sinuca2d-online',auth:'firebase',realtime:true});
 if(!path.startsWith('/api/'))return json(res,404,{error:'Rota não encontrada'});
 const u=await userFor(req),uid=u.uid;
 if(!limited(uid,path,60))return json(res,429,{error:'Muitas solicitações. Aguarde um pouco.'});
 const body=['POST','PATCH','PUT'].includes(method)?await readBody(req):{};
 if(path==='/api/store'&&method==='GET'){
  const p=await profile(uid),snap=await db.collection('users').doc(uid).collection('inventory').get();
  return json(res,200,{coins:p.coins||0,catalog,owned:snap.docs.map(d=>d.data()),equipped:{cue:p.equippedCue||'Taco Clássico',cloth:p.equippedCloth||'Verde Clássico',table:p.equippedTable||'Brasil'}});
 }
 if(path==='/api/store/purchase'&&method==='POST'){
  const type=['cues','cloths','tables'].includes(body.type)?body.type:null,item=catalog[type||'cues'].find(x=>x.id===clean(body.itemId,48));if(!type||!item)return json(res,400,{error:'Item inválido.'});
  const userRef=db.collection('users').doc(uid),itemRef=userRef.collection('inventory').doc(type+'_'+item.id);
  let balance=0;await db.runTransaction(async tx=>{const [u,i]=await Promise.all([tx.get(userRef),tx.get(itemRef)]);if(i.exists)throw Object.assign(new Error('Você já possui este item.'),{status:409});const coins=(u.data()?.coins)||0;if(coins<item.price)throw Object.assign(new Error('Moedas insuficientes.'),{status:400});balance=coins-item.price;tx.set(itemRef,{type,itemId:item.id,name:item.name,ownedAt:now()});tx.set(userRef,{coins:balance,updatedAt:now()},{merge:true});});
  return json(res,200,{ok:true,coins:balance,item});
 }
 if(path==='/api/store/equip'&&method==='POST'){
  const type=['cues','cloths','tables'].includes(body.type)?body.type:null,item=catalog[type||'cues'].find(x=>x.id===clean(body.itemId,48));if(!type||!item)return json(res,400,{error:'Item inválido.'});
  const userRef=db.collection('users').doc(uid),owned=await userRef.collection('inventory').doc(type+'_'+item.id).get();if(!owned.exists)return json(res,403,{error:'Você ainda não possui este item.'});
  const field=type==='cues'?'equippedCue':type==='cloths'?'equippedCloth':'equippedTable';await userRef.set({[field]:item.name,updatedAt:now()},{merge:true});return json(res,200,{ok:true,equipped:item.name});
 }
 if(path==='/api/store/upgrade'&&method==='POST'){
  const name=clean(body.name,48),item=catalog.cues.find(x=>x.name===name);if(!item)return json(res,400,{error:'Taco inválido.'});
  const userRef=db.collection('users').doc(uid),itemRef=userRef.collection('inventory').doc('cues_'+item.id);let level=0,balance=0,cost=0;
  await db.runTransaction(async tx=>{const [u,i]=await Promise.all([tx.get(userRef),tx.get(itemRef)]);if(!i.exists)throw Object.assign(new Error('Você não possui este taco.'),{status:403});level=Number(i.data().level)||0;if(level>=5)throw Object.assign(new Error('Taco no nível máximo.'),{status:409});cost=1000*(level+1);const coins=u.data()?.coins||0;if(coins<cost)throw Object.assign(new Error('Moedas insuficientes.'),{status:400});balance=coins-cost;level++;tx.set(itemRef,{level,updatedAt:now()},{merge:true});tx.set(userRef,{coins:balance,updatedAt:now()},{merge:true});});
  return json(res,200,{ok:true,level,coins:balance,cost});
 }
 if(path==='/api/rewards/daily'&&method==='GET'){
  const day=new Date().toISOString().slice(0,10),claim=await db.collection('dailyClaims').doc(uid+'_'+day).get(),p=await profile(uid);return json(res,200,{claimed:claim.exists,coins:p.coins||0,reward:750,day});
 }
 if(path==='/api/rewards/daily'&&method==='POST'){
  const day=new Date().toISOString().slice(0,10),claimRef=db.collection('dailyClaims').doc(uid+'_'+day),userRef=db.collection('users').doc(uid);let balance=0;
  await db.runTransaction(async tx=>{const [c,u]=await Promise.all([tx.get(claimRef),tx.get(userRef)]);if(c.exists)throw Object.assign(new Error('Recompensa diária já resgatada.'),{status:409});balance=(u.data()?.coins||0)+750;tx.set(claimRef,{uid,day,reward:750,claimedAt:now()});tx.set(userRef,{coins:balance,updatedAt:now()},{merge:true});});
  return json(res,200,{ok:true,coins:balance,reward:750});
 }
 if(path==='/api/me'&&method==='GET'){const p=await profile(uid);return json(res,200,safeProfile(p));}
 if(path==='/api/me'&&method==='PATCH'){
  const displayName=clean(body.displayName,18),avatar=clean(body.avatar,12);
  if(displayName.length<2)return json(res,400,{error:'Nome deve ter pelo menos 2 caracteres.'});
  await db.collection('users').doc(uid).set({uid,playerTag:uid.slice(0,8).toUpperCase(),displayName,avatar:avatar||'🎱',updatedAt:now()},{merge:true});
  return json(res,200,safeProfile(await profile(uid)));
 }
 if(path==='/api/friends'&&method==='GET'){
  const [a,b]=await Promise.all([db.collection('friendships').where('userA','==',uid).get(),db.collection('friendships').where('userB','==',uid).get()]);
  const ids=[...a.docs,...b.docs].map(d=>{const x=d.data();return x.userA===uid?x.userB:x.userA;});
  const people=await Promise.all(ids.map(async id=>{const p=await profile(id);return safeProfile(p)}));
  const incoming=await db.collection('friendRequests').where('to','==',uid).limit(30).get();
  return json(res,200,{friends:people,incoming:incoming.docs.filter(d=>d.data().status==='pending').map(d=>({id:d.id,from:d.data().from,fromTag:d.data().fromTag,fromName:d.data().fromName}))});
 }
 if(path==='/api/friends/request'&&method==='POST'){
  const tag=clean(body.playerTag,12).toUpperCase();if(!tag)return json(res,400,{error:'Informe o código do jogador.'});
  const found=await db.collection('users').where('playerTag','==',tag).limit(1).get();if(found.empty)return json(res,404,{error:'Jogador não encontrado.'});
  const target=found.docs[0].id;if(target===uid)return json(res,400,{error:'Você não pode adicionar a si mesmo.'});
  const id=[uid,target].sort().join('_'),fr=db.collection('friendships').doc(id);if((await fr.get()).exists)return json(res,409,{error:'Vocês já são amigos.'});
  const reqId=uid+'_'+target,ref=db.collection('friendRequests').doc(reqId);
  await ref.set({from:uid,to:target,fromTag:uid.slice(0,8).toUpperCase(),fromName:clean((await profile(uid)).displayName,18),status:'pending',createdAt:now()},{merge:true});
  return json(res,201,{ok:true,message:'Pedido de amizade enviado.'});
 }
 const accept=path.match(/^\/api\/friends\/requests\/([A-Za-z0-9_-]+)\/accept$/);
 if(accept&&method==='POST'){
  const ref=db.collection('friendRequests').doc(accept[1]);
  await db.runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists||s.data().to!==uid||s.data().status!=='pending')throw Object.assign(new Error('Pedido não encontrado.'),{status:404});const x=s.data(),id=[x.from,x.to].sort().join('_');tx.set(db.collection('friendships').doc(id),{userA:[x.from,x.to].sort()[0],userB:[x.from,x.to].sort()[1],createdAt:now()});tx.update(ref,{status:'accepted',acceptedAt:now()});});
  return json(res,200,{ok:true});
 }
 if(path==='/api/clubs'&&method==='GET'){
  const snap=await db.collection('clubMembers').where('uid','==',uid).limit(20).get();
  const clubs=await Promise.all(snap.docs.map(async d=>{const c=await db.collection('clubs').doc(d.data().clubId).get();return c.exists?{id:c.id,...c.data()}:null;}));
  return json(res,200,{clubs:clubs.filter(Boolean)});
 }
 if(path==='/api/clubs'&&method==='POST'){
  const name=clean(body.name,24);if(name.length<3)return json(res,400,{error:'Nome do clube deve ter pelo menos 3 caracteres.'});
  const ref=db.collection('clubs').doc(),tag=crypto.randomBytes(3).toString('hex').toUpperCase();
  await ref.set({name,tag,owner:uid,memberCount:1,createdAt:now(),description:clean(body.description,100)});
  await db.collection('clubMembers').doc(ref.id+'_'+uid).set({clubId:ref.id,uid,role:'owner',joinedAt:now()});
  return json(res,201,{id:ref.id,name,tag,role:'owner'});
 }
 if(path==='/api/clubs/join'&&method==='POST'){
  const tag=clean(body.tag,12).toUpperCase(),snap=await db.collection('clubs').where('tag','==',tag).limit(1).get();if(snap.empty)return json(res,404,{error:'Clube não encontrado.'});
  const c=snap.docs[0],ref=db.collection('clubMembers').doc(c.id+'_'+uid);
  await db.runTransaction(async tx=>{const m=await tx.get(ref);if(m.exists)return;tx.set(ref,{clubId:c.id,uid,role:'member',joinedAt:now()});tx.update(c.ref,{memberCount:FieldValue.increment(1)});});
  return json(res,200,{ok:true,club:{id:c.id,name:c.data().name,tag:c.data().tag}});
 }
 const clubChat=path.match(/^\/api\/clubs\/([A-Za-z0-9]+)\/messages$/);
 if(clubChat&&method==='GET'){
  const member=await db.collection('clubMembers').doc(clubChat[1]+'_'+uid).get();if(!member.exists)return json(res,403,{error:'Você não faz parte deste clube.'});
  const msgs=await db.collection('clubs').doc(clubChat[1]).collection('messages').orderBy('createdAt','desc').limit(40).get();
  return json(res,200,{messages:msgs.docs.reverse().map(d=>({id:d.id,...d.data()}))});
 }
 if(clubChat&&method==='POST'){
  const member=await db.collection('clubMembers').doc(clubChat[1]+'_'+uid).get();if(!member.exists)return json(res,403,{error:'Você não faz parte deste clube.'});
  const message=clean(body.message,240);if(!message)return json(res,400,{error:'Mensagem vazia.'});
  const p=await profile(uid),ref=db.collection('clubs').doc(clubChat[1]).collection('messages').doc(),payload={id:ref.id,uid,displayName:clean(p.displayName,18),message,createdAt:new Date().toISOString()};
  await ref.set({...payload,createdAt:now()});for(const client of wss.clients)if(client.clubSubscriptions?.has(clubChat[1]))send(client,{type:'club_message',message:payload});return json(res,201,payload);
 }
 if(path==='/api/tournaments'&&method==='GET'){
  const snap=await db.collection('tournaments').orderBy('createdAt','desc').limit(30).get();
  return json(res,200,{tournaments:snap.docs.map(d=>({id:d.id,...d.data()})).filter(t=>['open','running'].includes(t.status))});
 }
 if(path==='/api/tournaments'&&method==='POST'){
  const name=clean(body.name,36),mode=body.mode==='9ball'?'9ball':'8ball';if(name.length<3)return json(res,400,{error:'Dê um nome ao torneio.'});
  const ref=db.collection('tournaments').doc();await ref.set({name,mode,owner:uid,status:'open',maxPlayers:Math.min(16,Math.max(4,Number(body.maxPlayers)||8)),players:[uid],createdAt:now()});
  return json(res,201,{id:ref.id,name,mode,status:'open'});
 }
 const joinTournament=path.match(/^\/api\/tournaments\/([A-Za-z0-9]+)\/join$/);
 if(joinTournament&&method==='POST'){
  const ref=db.collection('tournaments').doc(joinTournament[1]);
  await db.runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists||s.data().status!=='open')throw Object.assign(new Error('Inscrições encerradas.'),{status:409});const p=s.data().players||[];if(p.includes(uid))return;if(p.length>=s.data().maxPlayers)throw Object.assign(new Error('Torneio lotado.'),{status:409});tx.update(ref,{players:FieldValue.arrayUnion(uid)});});
  return json(res,200,{ok:true});
 }
 if(path==='/api/leaderboard'&&method==='GET'){
  const snap=await db.collection('users').orderBy('xp','desc').limit(50).get();
  return json(res,200,{players:snap.docs.map(d=>{const p=d.data();return {playerTag:p.playerTag,displayName:p.displayName||'Jogador',avatar:p.avatar||'🎱',xp:p.xp||0,wins:p.wins||0};})});
 }
 if(path==='/api/season'&&method==='GET'){
  const ref=db.collection('seasons').doc('current'),s=await ref.get();if(!s.exists){const start=Date.now(),season={name:'Temporada Arena',status:'active',startsAt:Timestamp.fromMillis(start),endsAt:Timestamp.fromMillis(start+28*86400000),durationDays:28};await ref.set(season);return json(res,200,season);}
  return json(res,200,s.data());
 }
 const startTournament=path.match(/^\/api\/tournaments\/([A-Za-z0-9]+)\/start$/);
 if(startTournament&&method==='POST'){
  const ref=db.collection('tournaments').doc(startTournament[1]);
  await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists||snap.data().owner!==uid)throw Object.assign(new Error('Somente o organizador pode iniciar.'),{status:403});const t=snap.data();if(t.status!=='open'||(t.players||[]).length<4)throw Object.assign(new Error('O torneio precisa de pelo menos 4 inscritos.'),{status:409});const players=[...t.players].sort(()=>Math.random()-.5),matches=[];for(let i=0;i<players.length;i+=2)matches.push({id:matches.length,playerA:players[i],playerB:players[i+1]||null,status:players[i+1]?'pending':'complete',winner:players[i+1]?null:players[i]});tx.update(ref,{status:'running',round:1,matches,updatedAt:now()});});
  return json(res,200,{ok:true});
 }
 const reportMatch=path.match(/^\/api\/tournaments\/([A-Za-z0-9]+)\/matches\/(\d+)\/report$/);
 if(reportMatch&&method==='POST'){
  const ref=db.collection('tournaments').doc(reportMatch[1]),matchId=Number(reportMatch[2]),winner=clean(body.winnerUid,128);
  await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists||snap.data().status!=='running')throw Object.assign(new Error('Torneio não está em andamento.'),{status:409});const t=snap.data(),matches=t.matches||[],m=matches[matchId];if(!m||![m.playerA,m.playerB].includes(uid)||![m.playerA,m.playerB].includes(winner))throw Object.assign(new Error('Resultado ou participante inválido.'),{status:400});if(!m.serverResult||m.serverResult!==winner)throw Object.assign(new Error('O resultado precisa vir de uma sala do torneio concluída.'),{status:409});if(m.winner)throw Object.assign(new Error('Esta partida já foi decidida.'),{status:409});const reports={...(m.reports||{}),[uid]:winner};m.reports=reports;if(Object.keys(reports).length>=2){if(reports[m.playerA]!==reports[m.playerB]){m.status='disputed';tx.update(ref,{matches,updatedAt:now()});return;}m.winner=reports[m.playerA];m.status='complete';}else m.status='awaiting_confirmation';if(matches.every(x=>x.status==='complete')){const winners=matches.map(x=>x.winner).filter(Boolean);if(winners.length===1){const champRef=db.collection('users').doc(winners[0]),champSnap=await tx.get(champRef),champ=champSnap.data()||{};tx.set(champRef,{xp:(champ.xp||0)+300,seasonXp:(champ.seasonXp||0)+300,updatedAt:now()},{merge:true});tx.update(ref,{matches,status:'completed',champion:winners[0],updatedAt:now()});return;}const next=[];for(let i=0;i<winners.length;i+=2)next.push({id:next.length,playerA:winners[i],playerB:winners[i+1]||null,status:winners[i+1]?'pending':'complete',winner:winners[i+1]?null:winners[i]});tx.update(ref,{matches:next,round:(t.round||1)+1,updatedAt:now()});return;}tx.update(ref,{matches,updatedAt:now()});});
  return json(res,200,{ok:true,message:'Resultado registrado; aguardando confirmação do adversário.'});
 }
 if(path==='/api/progression'&&method==='POST')return json(res,403,{error:'XP competitivo só é concedido após resultado de partida registrado pelo servidor.'});

 return json(res,404,{error:'Rota não encontrada'});
}
function send(ws,obj){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj));}
function removeFromQueue(ws){const i=queue.indexOf(ws);if(i>=0)queue.splice(i,1);if(ws.tournamentWait){if(tournamentWaiting.get(ws.tournamentWait)===ws)tournamentWaiting.delete(ws.tournamentWait);ws.tournamentWait=null;}}
function leave(ws){removeFromQueue(ws);if(!ws.room)return;const r=rooms.get(ws.room);if(r){r.players.delete(ws);if(r.host===ws){for(const p of r.players){send(p,{type:'room_closed',message:'O anfitrião saiu. A sala foi encerrada.'});p.room=null;}r.players.clear();rooms.delete(r.code);}else{for(const p of r.players)send(p,{type:'peer',connected:false});if(!r.players.size)rooms.delete(r.code);}}ws.room=null;}
function roomCode(){return crypto.randomBytes(3).toString('hex').toUpperCase();}
function createInitialRack(mode){
 const colors=['#f5d52e','#2164d8','#d92f35','#7938a7','#ee8b25','#279c65','#8b2929','#171717'];
 const balls=[{x:390,y:360,vx:0,vy:0,angle:0,sideSpin:0,followSpin:0,n:0,color:'#ffffff'}];
 if(mode==='9ball'){
  const layout=[[1,800,360],[2,830,343],[3,830,377],[4,860,326],[9,860,360],[5,860,394],[6,890,343],[7,890,377],[8,920,360]];
  for(const [n,x,y] of layout)balls.push({x,y,vx:0,vy:0,angle:0,sideSpin:0,followSpin:0,n,color:colors[(n-1)%8]});
 }else{
  let k=0;for(let row=0;row<5;row++)for(let col=0;col<=row;col++){const n=k+1;balls.push({x:800+row*30,y:360+(col-row/2)*35,vx:0,vy:0,angle:0,sideSpin:0,followSpin:0,n,color:colors[k%8]});k++;}
 }
 return balls;
}
function createRoom(a,b,kind,tournament=null){let code;do{code=roomCode()}while(rooms.has(code));const room={code,players:new Set([a,...(b?[b]:[])]),host:a,turn:0,createdAt:Date.now(),lastState:null,lastStateAt:0,lastStateMeta:null,mode:tournament?.mode==='9ball'?'9ball':'8ball',tournament,started:!!tournament,shots:0,lastShotAt:0,ballInHand:false,group:null,authoritative:false,winner:null,simulating:false};if(room.started){room.lastState=createInitialRack(room.mode);room.lastStateAt=Date.now();room.lastStateMeta={winner:null,stationary:true,at:room.lastStateAt,ballCount:room.lastState.length};room.authoritative=true;}rooms.set(code,room);a.room=code;a.seat=0;if(b){b.room=code;b.seat=1;}for(const p of room.players)send(p,{type:'room',code,seat:p.seat,match:kind,tournament,players:[...room.players].map(x=>({uid:x.uid,seat:x.seat}))});if(b){for(const p of room.players)send(p,{type:'peer',connected:true});if(tournament)for(const p of room.players){send(p,{type:'start',mode:room.mode,host:p===room.host,tournament});send(p,{type:'authoritative_state',payload:room.lastState,turn:room.turn,ballInHand:false,group:null,winner:null,shot:null});}}}
async function verifySocket(req){const u=new URL(req.url,'http://localhost'),token=u.searchParams.get('token');if(!token)throw new Error('auth_required');return auth.verifyIdToken(token,true);}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 try{if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'});return res.end();}
 await handleApi(req,res,url);
 }catch(e){if(!res.headersSent)json(res,e.status||500,{error:e.status?e.message:'Erro interno do servidor.'});if(!e.status)console.error(e);}
});
const wss=new WebSocketServer({noServer:true,maxPayload:MAX_WS});
server.on('upgrade',async(req,socket,head)=>{try{const decoded=await verifySocket(req);wss.handleUpgrade(req,socket,head,ws=>{ws.uid=decoded.uid;ws.isAlive=true;wss.emit('connection',ws);});}catch{socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');socket.destroy();}});
wss.on('connection',ws=>{
 ws.on('pong',()=>ws.isAlive=true);
 ws.on('message',async raw=>{
  try {
  let m;try{m=JSON.parse(raw.toString())}catch{return send(ws,{type:'error',message:'Mensagem inválida.'});}
  if(!limited(ws.uid,'ws:'+String(m.type||''),90))return send(ws,{type:'error',message:'Limite de mensagens excedido.'});
  if(m.type==='subscribe_club'){
   const clubId=clean(m.clubId,64),member=await db.collection('clubMembers').doc(clubId+'_'+ws.uid).get();if(!member.exists)return send(ws,{type:'error',message:'Você não participa deste clube.'});
   ws.clubSubscriptions=ws.clubSubscriptions||new Set();ws.clubSubscriptions.clear();ws.clubSubscriptions.add(clubId);send(ws,{type:'club_subscribed',clubId});return;
  }
  if(m.type==='tournament_match'){
   if(ws.room)return send(ws,{type:'error',message:'Saia da partida atual antes de entrar em um confronto de torneio.'});
   const tournamentId=clean(m.tournamentId,64),matchId=Number(m.matchId),ref=db.collection('tournaments').doc(tournamentId),snap=await ref.get();
   if(!snap.exists||snap.data().status!=='running')return send(ws,{type:'error',message:'Torneio indisponível.'});
   const t=snap.data(),match=(t.matches||[])[matchId];if(!match||match.status!=='pending'||![match.playerA,match.playerB].includes(ws.uid))return send(ws,{type:'error',message:'Você não participa deste confronto ou ele já foi iniciado.'});
   const key=tournamentId+'_'+matchId,waiting=tournamentWaiting.get(key);
   if(!waiting){tournamentWaiting.set(key,ws);ws.tournamentWait=key;return send(ws,{type:'tournament_wait',message:'Aguardando o outro jogador do confronto.'});}
   if(waiting===ws||waiting.uid===ws.uid)return send(ws,{type:'error',message:'O adversário precisa entrar com outra conta.'});
   if(waiting.room||waiting.readyState!==WebSocket.OPEN){tournamentWaiting.delete(key);ws.tournamentWait=null;return send(ws,{type:'error',message:'O outro jogador desconectou. Tente novamente.'});}
   const playerA=waiting.uid===match.playerA?waiting:ws,playerB=waiting.uid===match.playerB?waiting:ws;
   if(playerA.uid!==match.playerA||playerB.uid!==match.playerB)return send(ws,{type:'error',message:'Participantes do confronto inválidos.'});
   tournamentWaiting.delete(key);waiting.tournamentWait=null;ws.tournamentWait=null;createRoom(playerA,playerB,'tournament',{tournamentId,matchId,mode:t.mode});return;
  }
  if(m.type==='quick_match'){
   leave(ws);let other;while(queue.length&&!other){const c=queue.shift();if(c!==ws&&c.readyState===WebSocket.OPEN&&!c.room)other=c;}
   if(!other){queue.push(ws);return send(ws,{type:'queue',status:'waiting'});}createRoom(other,ws,'quick');return;
  }
  if(m.type==='create'){leave(ws);createRoom(ws,null,'private');return;}
  if(m.type==='join'){
   const c=clean(m.code,6).toUpperCase(),r=rooms.get(c);if(!r)return send(ws,{type:'error',message:'Sala não encontrada.'});if(r.players.size>=2)return send(ws,{type:'error',message:'Sala cheia.'});leave(ws);r.players.add(ws);ws.room=c;ws.seat=1;for(const p of r.players){send(p,{type:'peer',connected:true});send(p,{type:'room',code:c,seat:p.seat});}return;
  }
  const r=rooms.get(ws.room);if(!r)return send(ws,{type:'error',message:'Entre em uma sala primeiro.'});
  if(m.type==='start'){if(ws!==r.host)return send(ws,{type:'error',message:'Somente o anfitrião pode iniciar a partida.'});if(r.players.size!==2)return send(ws,{type:'error',message:'Aguardando o segundo jogador.'});if(r.started)return send(ws,{type:'error',message:'A partida já foi iniciada.'});r.started=true;r.turn=0;r.mode=m.mode==='9ball'?'9ball':'8ball';r.lastState=createInitialRack(r.mode);r.lastStateAt=Date.now();r.lastStateMeta={winner:null,stationary:true,at:r.lastStateAt,ballCount:r.lastState.length};r.authoritative=true;r.ballInHand=false;r.group=null;r.winner=null;r.shots=0;r.lastShotAt=0;for(const p of r.players){send(p,{type:'start',mode:r.mode,host:p===r.host});send(p,{type:'authoritative_state',payload:r.lastState,turn:r.turn,ballInHand:false,group:null,winner:null,shot:null});}return;}
  if(m.type==='shot'){
   if(!r.started||r.players.size!==2||ws.seat!==r.turn)return send(ws,{type:'error',message:'A partida ainda não começou ou não é sua vez.'});
   if(r.winner!==null||r.simulating)return send(ws,{type:'error',message:'A partida está sendo finalizada.'});
   const x=Number(m.x),y=Number(m.y),power=Number(m.power),spinX=Number(m.spinX)||0,spinY=Number(m.spinY)||0;
   if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(power)||Math.abs(x)>1280||Math.abs(y)>720||power<0||power>1||Math.abs(spinX)>1||Math.abs(spinY)>1)return send(ws,{type:'error',message:'Tacada inválida.'});
   if(Date.now()-r.lastShotAt<350)return send(ws,{type:'error',message:'Aguarde a validação da tacada anterior.'});
   if(!r.lastState||!r.lastStateMeta||!r.lastStateMeta.stationary||Date.now()-r.lastStateAt>1500)return send(ws,{type:'error',message:'A mesa ainda não está pronta para outra tacada.'});
   const cue=r.lastState.find(b=>b.n===0);if(!cue)return send(ws,{type:'error',message:'Bola branca não encontrada no estado validado.'});
   if(r.ballInHand||cue.x<0||cue.y<0)return send(ws,{type:'error',message:'Posicione a bola branca antes de jogar.'});
   if(Math.hypot(cue.x-x,cue.y-y)<8)return send(ws,{type:'error',message:'Direção da tacada inválida.'});
   r.simulating=true;
   const initial=r.lastState.map(b=>({...b}));
   try{
    const simulation=simulateShot(initial,{x,y,power,spinX,spinY},{ballInHand:r.ballInHand,captureFrames:true});
    if(!simulation.settled)return send(ws,{type:'error',message:'A simulação excedeu o limite seguro. Tente outra tacada.'});
    const resolved=resolveShot({mode:r.mode,ballsBefore:initial,simulation,group:r.group,shooterSeat:ws.seat});
    if(resolved.respot.includes(9)){
     const nine=initial.find(b=>b.n===9);
     if(nine){
      const candidates=[[860,360],[830,360],[890,360],[860,330],[860,390],[800,360]];
      const spot=candidates.find(([sx,sy])=>!simulation.balls.some(b=>b.n!==9&&Math.hypot(b.x-sx,b.y-sy)<35));
      if(spot)simulation.balls.push({...nine,x:spot[0],y:spot[1],vx:0,vy:0,sideSpin:0,followSpin:0});
     }
    }
    const stamp=Date.now();
    r.lastState=simulation.balls.map(b=>({x:b.x,y:b.y,vx:b.vx,vy:b.vy,angle:Number(b.angle)||0,qw:Number.isFinite(b.qw)?b.qw:1,qx:Number.isFinite(b.qx)?b.qx:0,qy:Number.isFinite(b.qy)?b.qy:0,qz:Number.isFinite(b.qz)?b.qz:0,sideSpin:Number(b.sideSpin)||0,followSpin:Number(b.followSpin)||0,n:b.n,color:/^#[0-9a-f]{6}$/i.test(b.color)?b.color:'#ffffff'}));
    r.lastStateAt=stamp;r.lastStateMeta={winner:resolved.winnerSeat===null?null:resolved.winnerSeat+1,stationary:true,at:stamp,ballCount:r.lastState.length};
    r.authoritative=true;r.ballInHand=resolved.ballInHand;r.group=resolved.group;r.turn=resolved.turn;r.winner=resolved.winnerSeat;r.shots++;r.lastShotAt=stamp;
    const shotInfo={foul:resolved.foul,scratch:resolved.scratch,firstHit:resolved.firstHit,pocketed:resolved.pocketed,respot:resolved.respot,winnerSeat:resolved.winnerSeat};
    const playbackFrames=(simulation.frames||[]).map(frame=>frame.map(b=>({x:b.x,y:b.y,vx:b.vx,vy:b.vy,angle:Number(b.angle)||0,qw:Number.isFinite(b.qw)?b.qw:1,qx:Number.isFinite(b.qx)?b.qx:0,qy:Number.isFinite(b.qy)?b.qy:0,qz:Number.isFinite(b.qz)?b.qz:0,sideSpin:Number(b.sideSpin)||0,followSpin:Number(b.followSpin)||0,n:b.n,color:/^#[0-9a-f]{6}$/i.test(b.color)?b.color:'#ffffff'})));const payload={type:'authoritative_state',payload:r.lastState,frameCount:playbackFrames.length,frameIntervalMs:Math.max(1,Math.round((simulation.steps||1)*1000/120/Math.max(1,playbackFrames.length))),turn:r.turn,ballInHand:r.ballInHand,group:r.group,winner:r.winner,shot:shotInfo};
    for(const p of r.players)send(p,payload);
    for(let i=0;i<playbackFrames.length;i+=8){const chunk=playbackFrames.slice(i,i+8);for(const p of r.players)send(p,{type:'authoritative_frames',frames:chunk,final:i+8>=playbackFrames.length});}
    if(r.winner!==null){
     const players=[...r.players],winnerPlayer=players.find(p=>p.seat===r.winner),loserPlayer=players.find(p=>p.seat!==r.winner);
     if(winnerPlayer&&r.tournament){
      const tref=db.collection('tournaments').doc(r.tournament.tournamentId);
      await db.runTransaction(async tx=>{const ts=await tx.get(tref);if(!ts.exists)return;const t=ts.data(),matches=t.matches||[],mch=matches[r.tournament.matchId];if(!mch||mch.status!=='pending'||![mch.playerA,mch.playerB].includes(winnerPlayer.uid))return;mch.serverResult=winnerPlayer.uid;mch.serverRoom=r.code;mch.status='awaiting_confirmation';tx.update(tref,{matches,updatedAt:now()});});
     }
     if(winnerPlayer&&loserPlayer){
      const winnerRef=db.collection('users').doc(winnerPlayer.uid),loserRef=db.collection('users').doc(loserPlayer.uid);
      await db.runTransaction(async tx=>{const [w,l]=await Promise.all([tx.get(winnerRef),tx.get(loserRef)]);const wp=w.data()||{},lp=l.data()||{};tx.set(winnerRef,{xp:(wp.xp||0)+100,seasonXp:(wp.seasonXp||0)+100,wins:(wp.wins||0)+1,updatedAt:now()},{merge:true});tx.set(loserRef,{losses:(lp.losses||0)+1,updatedAt:now()},{merge:true});});
     }
     for(const p of r.players)send(p,{type:'result',winner:r.winner,winnerUid:winnerPlayer?.uid||null,tournament:r.tournament||null});
     rooms.delete(r.code);for(const p of r.players)p.room=null;
    }
   }catch(e){console.error('Authoritative shot simulation failed',e);send(ws,{type:'error',message:'Não foi possível validar a tacada. A mesa foi preservada.'});}
   finally{r.simulating=false;}
   return;
  }
  if(m.type==='state'){
   if(r.authoritative||ws!==r.host||!Array.isArray(m.payload)||m.payload.length<1||m.payload.length>16)return;
   const stamp=Date.now();if(stamp-r.lastStateAt<50)return;
   const seen=new Set(),payload=[];
   for(const b of m.payload){
    const n=Number(b.n),x=Number(b.x),y=Number(b.y),vx=Number(b.vx),vy=Number(b.vy),angle=Number(b.angle)||0,sideSpin=Number(b.sideSpin)||0,followSpin=Number(b.followSpin)||0,qw=Number(b.qw??1),qx=Number(b.qx)||0,qy=Number(b.qy)||0,qz=Number(b.qz)||0;
    if(!Number.isInteger(n)||n<0||n>15||seen.has(n)||![x,y,vx,vy,angle,sideSpin,followSpin,qw,qx,qy,qz].every(Number.isFinite)||Math.abs(sideSpin)>1||Math.abs(followSpin)>1||[qw,qx,qy,qz].some(v=>Math.abs(v)>1.001)||Math.abs(x)>1430||Math.abs(y)>870||Math.abs(vx)>2000||Math.abs(vy)>2000)return;
    seen.add(n);payload.push({x,y,vx,vy,angle,sideSpin,followSpin,qw,qx,qy,qz,n,color:/^#[0-9a-f]{6}$/i.test(b.color)?b.color:'#ffffff'});
   }
   if(!seen.has(0))return;
   // Reject implausible ball teleports between consecutive authoritative snapshots.
   if(r.lastState&&r.lastStateAt){
    const dt=Math.max(0.05,Math.min(0.75,(stamp-r.lastStateAt)/1000));
    const previous=new Map(r.lastState.map(b=>[b.n,b]));
    for(const b of payload){
     const old=previous.get(b.n);if(!old)continue;
     const moved=Math.hypot(b.x-old.x,b.y-old.y);
     const speed=Math.max(Math.hypot(old.vx,old.vy),Math.hypot(b.vx,b.vy));
     const allowance=Math.min(1700,Math.max(250,speed*1.35))*dt+38;
     const pocketed=(b.x<0||b.x>1280||b.y<0||b.y>720);
     if(moved>allowance&&!pocketed)return;
    }
   }
   const stationary=payload.every(b=>Math.hypot(b.vx,b.vy)<8);
   r.lastState=payload;r.lastStateAt=stamp;r.lastStateMeta={winner:null,stationary,at:stamp,ballCount:payload.length};
   for(const p of r.players)if(p!==ws)send(p,{type:'state',payload,turn:r.turn,ballInHand:r.ballInHand,group:r.group,winner:null});
  }
  if(m.type==='place_ball'){
   if(ws.seat!==r.turn)return send(ws,{type:'error',message:'Não é sua vez de posicionar a bola.'});
   const x=Number(m.x),y=Number(m.y);if(!Number.isFinite(x)||!Number.isFinite(y)||x<83||x>1197||y<73||y>647)return send(ws,{type:'error',message:'Posição inválida para a bola branca.'});
   if(r.authoritative){
    if(!r.ballInHand)return send(ws,{type:'error',message:'A bola branca não está em bola na mão.'});
    const cue=r.lastState?.find(b=>b.n===0);if(!cue)return send(ws,{type:'error',message:'Bola branca indisponível.'});
    if(r.lastState.some(b=>b.n!==0&&Math.hypot(b.x-x,b.y-y)<2*17+2))return send(ws,{type:'error',message:'Escolha um ponto livre da mesa.'});
    cue.x=x;cue.y=y;cue.vx=0;cue.vy=0;cue.sideSpin=0;cue.followSpin=0;r.ballInHand=false;r.lastStateAt=Date.now();r.lastStateMeta={winner:null,stationary:true,at:r.lastStateAt,ballCount:r.lastState.length};
    for(const p of r.players)send(p,{type:'authoritative_state',payload:r.lastState,turn:r.turn,ballInHand:false,group:r.group,winner:null,shot:null});
   }else if(ws!==r.host)send(r.host,{type:'place_ball',x,y,seat:ws.seat});
   return;
  }
  if(m.type==='leave'){leave(ws);send(ws,{type:'left'});}
  if(m.type==='turn_update'&&ws===r.host&&!r.authoritative){const seat=Number(m.seat);if(seat===0||seat===1){r.turn=seat;for(const p of r.players)send(p,{type:'turn',seat});}}
  if(m.type==='result')return send(ws,{type:'error',message:'O resultado é calculado exclusivamente pelo servidor.'});
  }catch(e){console.error('WebSocket operation failed',e);send(ws,{type:'error',message:'Falha interna no servidor. Tente novamente.'});}
 });
 ws.on('close',()=>leave(ws));ws.on('error',()=>leave(ws));
});
const heartbeat=setInterval(()=>{for(const ws of wss.clients){if(!ws.isAlive){ws.terminate();continue;}ws.isAlive=false;ws.ping();}},30000);
server.listen(PORT,'0.0.0.0',()=>console.log('Sinuca online listening on '+PORT));
process.on('SIGTERM',()=>{clearInterval(heartbeat);for(const ws of wss.clients)ws.close(1001,'Servidor reiniciando');server.close(()=>process.exit(0));});
