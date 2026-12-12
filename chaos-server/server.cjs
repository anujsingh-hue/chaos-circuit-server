"use strict";
const http=require("node:http");
const {randomBytes,randomUUID}=require("node:crypto");
const {WebSocketServer,WebSocket}=require("ws");
const {createSimulation,K}=require("./engine.cjs");
const STEP=1/60,MAX_ROOMS=4,MAX_CONNECTIONS=64;
const rooms=new Map(),alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const pick=(v,a,d)=>a.includes(v)?v:d;
const clamp=(x,a,b)=>Number.isFinite(x)?Math.max(a,Math.min(b,x)):0;
const nickname=x=>String(x||"Driver").trim().slice(0,16)||"Driver";
const pref=x=>pick(x,["blue","red","auto"],"auto");
function config(x={}){
 if(!x||typeof x!=="object")x={};
 const competitive=x.competitive===true,mode=pick(x.mode,Object.keys(K),"duo");
 return {mode,map:pick(x.map,["neon","desert","ice","factory"],"neon"),
 duration:competitive?180:pick(Number(x.duration),[120,180,300],180),
 objective:mode==="ffa"?"dm":pick(x.objective,["dm","ctf","dom"],"dm"),
 maxHealth:competitive?100:pick(Number(x.maxHealth),[60,100,150],100),
 weaponRules:competitive?"basic":pick(x.weaponRules,["all","noTraps","basic"],"all"),
 difficulty:pick(x.difficulty,["easy","normal","hard"],"normal"),competitive,humanOnly:competitive||x.humanOnly===true};
}
function code(){let s;do{s=Array.from(randomBytes(6),n=>alphabet[n%32]).join("")}while(rooms.has(s));return s}
function send(p,m){const ws=p.ws;if(ws.readyState!==WebSocket.OPEN)return false;
 if(m.type==="state"&&!m.ended&&ws.bufferedAmount>65536){p.dropped++;return false}
 if(ws.bufferedAmount>262144){ws.close(1013,"Slow connection");return false}
 try{ws.send(JSON.stringify(m));return true}catch{return false}
}
function broadcast(r,m){for(const p of r.players.values())send(p,m)}
function reject(p,reason){send(p,{type:"reject",reason})}
function roster(r){const list=[...r.players.values()].sort((a,b)=>Number(b.id===r.owner)-Number(a.id===r.owner)).map(p=>({id:p.id,name:p.name,style:p.style,pref:p.spectator?"spectator":p.pref,ready:p.id===r.owner||p.ready,host:p.id===r.owner}));
 for(const p of r.players.values())send(p,{type:"roster",list,config:r.config,owner:r.owner,admin:p.id===r.owner,room:r.code});
}
function remove(p){const r=p.room;if(!r)return;p.room=null;r.players.delete(p.id);
 if(r.sim){r.sim.peers.delete(p.id);if(!p.spectator){r.sim.remoteInputs.delete(p.slot);r.sim.humanMatch=false}}
 if(!r.players.size){rooms.delete(r.code);return}
 if(r.owner===p.id){const next=[...r.players.values()].find(v=>!v.spectator);if(next){r.owner=next.id;next.ready=true}else{broadcast(r,{type:"closed",reason:"No drivers remaining"});for(const v of r.players.values())v.room=null;rooms.delete(r.code);return}}
 roster(r);
}
function enter(p,m,create){if(p.room)return reject(p,"Leave your current room first");let r;
 if(create){if(rooms.size>=MAX_ROOMS)return reject(p,"Server at room capacity");r={code:code(),owner:p.id,players:new Map(),config:config(m.config),sim:null,phase:"lobby",debt:0,last:performance.now()};rooms.set(r.code,r);p.spectator=false}
 else{const c=String(m.room||"").trim().toUpperCase();if(!/^[A-Z2-9]{6}$/.test(c)||!(r=rooms.get(c)))return reject(p,"Room not found");
 if(r.phase!=="lobby")return reject(p,"Match already started");p.spectator=m.spectator===true;
 if([...r.players.values()].filter(v=>v.spectator===p.spectator).length>=(p.spectator?4:12))return reject(p,"Room full")}
 p.name=nickname(m.name);p.pref=pref(m.pref);p.style=Math.floor(clamp(Number(m.style),0,3));p.ready=create;p.slot=-1;p.room=r;r.players.set(p.id,p);
 send(p,{type:"welcome",id:p.id,room:r.code,admin:p.id===r.owner,slot:-1,spectator:p.spectator,config:r.config});roster(r);
}
function start(p,r){if(r.owner!==p.id||r.phase==="playing")return;
 const drivers=[...r.players.values()].filter(v=>!v.spectator),n=K[r.config.mode][0];
 if(drivers.length<2)return reject(p,"Invite at least one friend");
 if(drivers.length>n)return reject(p,"Select a larger mode");
 if(r.config.humanOnly&&drivers.length!==n)return reject(p,"This match requires "+n+" human drivers");
 if(r.phase==="lobby"&&drivers.some(v=>v.id!==r.owner&&!v.ready))return reject(p,"Waiting for drivers to ready up");
 const slots=Array.from({length:n},(_,i)=>i);
 drivers.sort((a,b)=>Number(a.pref==="auto")-Number(b.pref==="auto")||Number(b.id===r.owner)-Number(a.id===r.owner));
 for(const v of drivers){let i=r.config.mode==="ffa"||v.pref==="auto"?-1:slots.findIndex(s=>s%2===(v.pref==="red"?1:0));if(i<0)i=0;v.slot=slots.splice(i,1)[0];v.lastInput=0}
 const members=[...r.players.values()].map(v=>({id:v.id,slot:v.slot,name:v.name,style:v.style,spectator:v.spectator,conn:{send:m=>send(v,m)}}));
 try{r.sim=createSimulation(r.config,members);r.phase="playing";r.debt=0;r.last=performance.now();
 for(const v of r.players.values())send(v,{type:"start",...r.config,slot:v.spectator?0:v.slot,spectator:v.spectator,hostTeam:0,admin:v.id===r.owner});
 r.sim.broadcastState(.1);
 }catch(e){console.error("simulation start failed",e);r.sim=null;r.phase="lobby";reject(p,"Server could not start the match")}
}
function message(p,m){if(!m||typeof m!=="object"||Array.isArray(m)||typeof m.type!=="string")return;
 if(m.type==="ping"){if(Number.isFinite(m.stamp))send(p,{type:"pong",stamp:m.stamp});return}
 if(m.type==="create"||m.type==="join")return enter(p,m,m.type==="create");
 if(m.type==="leave")return remove(p);
 const r=p.room;if(!r)return;const admin=p.id===r.owner;
 switch(m.type){
 case "hello":if(r.phase==="lobby"){p.name=nickname(m.name);p.style=Math.floor(clamp(Number(m.style),0,3));p.pref=pref(m.pref);roster(r)}break;
 case "ready":if(r.phase==="lobby"&&!p.spectator){p.ready=m.ready===true;roster(r)}break;
 case "configure":if(admin&&r.phase==="lobby"){r.config=config(m.config);roster(r)}break;
 case "start":if(admin){if(m.config&&r.phase!=="playing")r.config=config(m.config);start(p,r)}break;
 case "roomLobby":if(admin&&r.phase!=="playing"){r.phase="lobby";r.sim=null;for(const v of r.players.values())v.ready=v.id===r.owner;broadcast(r,{type:"roomLobby"});roster(r)}break;
 case "rematch":if(r.phase==="ended"){p.ready=true;roster(r)}break;
 case "input":
 if(r.phase!=="playing"||p.spectator||!r.sim||p.slot<0||!Number.isSafeInteger(m.seq)||m.seq<1||m.seq<=p.lastInput)return;
 p.lastInput=m.seq;
 r.sim.remoteInputs.set(p.slot,{t:clamp(m.t,-1,1),s:clamp(m.s,-1,1),b:m.b===true,f:m.f===true,d:m.d===true,trap:m.trap===true,assist:!r.config.competitive&&m.assist===true,at:performance.now(),seq:m.seq});break;
 }}
const server=http.createServer((req,res)=>{
 if(req.url==="/health"||req.url==="/"){res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify({status:"ok",service:"chaos-circuit-authoritative",protocol:1,rooms:rooms.size,active:[...rooms.values()].filter(r=>r.phase==="playing").length,tickHz:60,snapshotHz:20}));return}res.writeHead(404);res.end();
});
const wss=new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:false});
server.on("upgrade",(req,socket,head)=>{
 const o=req.headers.origin||"",allowed=o==="https://chaos-circuit-playtest.vercel.app"||/^https:\/\/chaos-circuit-playtest-[a-z0-9-]+-anuj-f57c\.vercel\.app$/.test(o)||!o;
 if(req.url!=="/ws"||!allowed||wss.clients.size>=MAX_CONNECTIONS){socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");socket.destroy();return}
 wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws));
});
wss.on("connection",ws=>{
 const p={id:randomUUID(),ws,room:null,alive:true,dropped:0,window:performance.now(),count:0};
 ws.on("pong",()=>p.alive=true);
 ws.on("message",(data,binary)=>{if(binary)return ws.close(1003,"JSON required");const now=performance.now();
 if(now-p.window>=1000){p.window=now;p.count=0}if(++p.count>90)return ws.close(1008,"Rate limit");
 let m;try{m=JSON.parse(data.toString())}catch{return}try{message(p,m)}catch(e){console.error("message error",e);reject(p,"Server message failed")}
 });ws.on("close",()=>remove(p));ws.on("error",()=>remove(p));
 ws.heartbeat=()=>{if(!p.alive)return ws.terminate();p.alive=false;ws.ping()};
 send(p,{type:"connected",protocol:1,id:p.id});
});
const heartbeat=setInterval(()=>{for(const ws of wss.clients)ws.heartbeat()},15000);heartbeat.unref();
const loop=setInterval(()=>{const now=performance.now();
 for(const r of rooms.values())if(r.phase==="playing"&&r.sim){try{
 const dt=Math.min(.1,Math.max(0,(now-r.last)/1000));r.last=now;r.debt=Math.min(.1,r.debt+dt);let steps=0;
 while(r.debt+1e-8>=STEP&&steps++<6&&r.sim.active){r.sim.update(STEP);r.debt-=STEP;r.sim.broadcastState(STEP)}
 if(!r.sim.active){r.phase="ended";r.debt=0;roster(r)}
 }catch(e){console.error("match tick failed",e);r.phase="lobby";r.sim=null;for(const p of r.players.values())p.ready=p.id===r.owner;broadcast(r,{type:"roomLobby",reason:"Server error"});roster(r)}}
},1000/60);loop.unref();
server.listen(Number(process.env.PORT||10000),"0.0.0.0",()=>console.log("Chaos Circuit authoritative server listening on "+server.address().port));
function shutdown(){clearInterval(loop);clearInterval(heartbeat);for(const ws of wss.clients)ws.terminate();wss.close();server.close()}
process.on("SIGTERM",shutdown);process.on("SIGINT",shutdown);
module.exports={server,wss,rooms,shutdown};
