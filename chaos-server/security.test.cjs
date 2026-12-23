"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {once}=require("node:events");
const {WebSocket}=require("ws");
const sec=require("./security.cjs");
const {createEconomy,rewardFor}=require("./economy.cjs");
const {createSimulation}=require("./engine.cjs");
test("strict inputs reject invalid axes and flags, ignore non-control properties",()=>{
 assert.equal(sec.input({t:100,s:0},false),null);
 assert.equal(sec.input({t:"1",s:0},false),null);
 assert.equal(sec.input({t:1,s:0,f:"true"},false),null);
 assert.equal(sec.input({t:1,s:Infinity},false),null);
 assert.deepEqual(sec.input({t:1,s:-1,hp:999,coins:9999,damage:500,assist:true},true),{t:1,s:-1,b:false,f:false,d:false,trap:false,assist:false});
 assert.equal(sec.nextSeq(999999999,1),false);
 assert.equal(sec.nextSeq(1,1),false);
 assert.equal(sec.epochOK({secure:true},{matchId:"new"},{match:"old"}),false);
 assert.equal(sec.roomCode({toString:4}),"");
});
test("secure wallet is disabled without credentials; protected RPC uses server credential and hashed player identity",async()=>{
 const disabled=createEconomy({url:"",key:""});
 assert.equal(disabled.enabled,false);
 await assert.rejects(disabled.open());
 let call;
 const e=createEconomy({url:"https://test.supabase.co",key:"mock-server-only-credential",fetcher:async(url,opts)=>{call={url,opts,body:JSON.parse(opts.body)};return {ok:true,json:async()=>({coins:0,owned:[0],selected:0})};}});
 const account=await e.open();
 assert.equal(account.token.length,64);
 assert.equal(call.body.p_account,sec.digest(account.token));
 assert.notEqual(call.body.p_account,account.token);
 assert.equal(call.body.p_create,true);
 await e.open(account.token);assert.equal(call.body.p_create,false);
 await assert.rejects(e.open("invalid"));
 await assert.rejects(e.purchase(account.account,900));
 await e.purchase(account.account,2);assert.deepEqual(call.body,{p_account:account.account,p_style:2});
});
test("only completed eligible matches compute bounded rewards from simulation",()=>{
 const c={k:2,team:0,participation:20,damageDone:0,captures:0,holdTime:0,shotsFired:5,shotsHit:2};
 const s={active:true,elapsed:180,mode:"duel",scores:[2,1],cars:[c]};
 assert.equal(rewardFor(s,c),null);s.active=false;
 assert.equal(rewardFor(s,{...c,participation:0}),null);
 assert.deepEqual(rewardFor(s,c),{coins:104,xp:155,win:true,kills:2,shots:5,hits:2});
});
test("cloak does not transmit live position to opponent but preserves own view",()=>{
 const snapshots=[[],[]];
 const s=createSimulation({map:"factory",mode:"duel",objective:"dm",duration:120,maxHealth:100,weaponRules:"all",classes:1,special:1,abilities:true},[0,1].map(slot=>({id:String(slot),slot,style:slot?2:0,conn:{send:m=>snapshots[slot].push(m)}})));
 const target=s.cars[1];s.broadcastState(.1);
 const before=snapshots[0].at(-1).cars[1].x;
 target.specialTime=4;target.specialCD=20;target.x+=10;
 s.broadcastState(.1);
 assert.equal(snapshots[0].at(-1).cars[1].x,before);
 assert.equal(snapshots[1].at(-1).cars[1].x,target.x);
 target.revealTime=.5;s.broadcastState(.1);
 assert.equal(snapshots[0].at(-1).cars[1].x,target.x);
});
test("real socket: wrong epoch, malformed axes, spoofed combat state, unauthorized configuration and replay cannot mutate state",{timeout:15000},async()=>{
 process.env.PORT="0";const {server,rooms,shutdown}=require("./server.cjs");
 if(!server.listening)await once(server,"listening");
 const url="ws://127.0.0.1:"+server.address().port+"/ws";
 const clients=[];
 function client(){const ws=new WebSocket(url);clients.push(ws);const q=[];ws.on("message",d=>q.push(JSON.parse(d.toString())));return {ws,send:m=>ws.send(JSON.stringify(m)),wait:async pred=>{for(let i=0;i<200;i++){const n=q.findIndex(pred);if(n>=0)return q.splice(n,1)[0];await new Promise(r=>setTimeout(r,15));}throw Error("missing message");}};}
 try {
 const a=client(),b=client();await Promise.all([a.wait(m=>m.type==="connected"),b.wait(m=>m.type==="connected")]);
 a.send({type:"create",name:"A",security:1,config:{mode:"duel",competitive:true}});const w=await a.wait(m=>m.type==="welcome");
 b.send({type:"join",room:w.room,name:"B",security:1});await b.wait(m=>m.type==="welcome");
 b.send({type:"configure",config:{maxHealth:150,mode:"legion"}});b.send({type:"ready",ready:true});
 await a.wait(m=>m.type==="roster"&&m.list.length===2&&m.list.every(p=>p.ready));
 a.send({type:"start"});const [sa,sb]=await Promise.all([a.wait(m=>m.type==="start"),b.wait(m=>m.type==="start")]);
 const room=rooms.get(w.room),car=room.sim.cars[sb.slot];assert.equal(room.config.maxHealth,100);
 b.send({type:"input",match:"stale",seq:1,t:1,s:0});
 b.send({type:"input",match:sb.match,seq:1,t:100,s:0});
 b.send({type:"state",hp:999,coins:999999,slot:sa.slot});
 b.send({type:"ability",match:sb.match,seq:1,action:"dash",energy:999});
 b.send({type:"input",match:sb.match,seq:1,t:0,s:0,hp:999,coins:999,slot:sa.slot,assist:true,damage:999,x:999});
 await b.wait(m=>m.type==="state"&&m.prediction?.ack===1);
 assert.equal(car.hp,100);assert.equal(car.dash,0);assert.equal(room.sim.remoteInputs.get(sb.slot).assist,false);assert.equal(room.sim.remoteInputs.get(sb.slot).t,0);
 b.send({type:"input",match:sb.match,seq:1,t:1,s:0});await new Promise(r=>setTimeout(r,100));assert.equal(room.sim.remoteInputs.get(sb.slot).t,0);
 }finally{for(const c of clients)c.terminate();shutdown();}
});
const collision=require("./combat.cjs");
test("swept contact catches crossing cars and keeps overlap resolution finite",()=>{
 const car=(i,x,prevX,vx)=>({i,x,y:0,z:0,prevX,prevY:0,prevZ:0,vx,vz:0,a:Math.PI/2,dead:0,style:0});
 const t={clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),LIMIT:100,vehicleBarrier:()=>false,terrainStep(){},recoverKart(){}};
 const a=car(0,4,-4,40),b=car(1,-4,4,-40);
 assert.equal(collision.resolvePair(t,a,b,true,false),true);
 assert.ok(a.x<b.x);assert.ok(a.vx<b.vx);
 assert.ok(Math.abs(a.speed-a.vx)<1e-8);
 const c=car(0,0,0,0),d=car(1,0,0,0);
 assert.equal(collision.resolvePair(t,c,d,true,false),true);
 assert.ok(Number.isFinite(c.x)&&Math.abs(c.x-d.x)>=2.3);
});
test("swept triggers catch thin crossings, ignore elevated cars, accept landings",()=>{
 const c={x:5,z:0,y:0,prevX:-5,prevZ:0,prevY:0};
 assert.equal(collision.sweptNear(c,0,0,.5,0),true);
 assert.equal(collision.sweptNear({...c,y:5,prevY:5},0,0,.5,0),false);
 assert.equal(collision.sweptNear({...c,x:0,prevX:0,prevY:5},0,0,.5,0),true);
 assert.ok(Number.isFinite(collision.movingHit(-5,0,10,0,.78,{x:0,z:5,y:0,prevX:0,prevZ:-5,prevY:0})));
});
test("vertical and planar overlap must coexist anywhere within the swept interval",()=>{
 const c={x:4,z:0,y:0,prevX:-4,prevZ:0,prevY:4};
 assert.equal(collision.sweptNear(c,0,0,1,0,2.5),true);
 assert.equal(collision.sweptNear(c,0,0,1,0,.5),false);
});

// Compare the exact same ray implementation with conservative culling enabled
// and disabled, including near-ground rays and all scaled arena geometries.
test("terrain ray early rejection exactly matches unculled height sampling",()=>{
 let seed=429;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const map of ["factory","desert","ice","neon"])for(const mode of ["duel","legion"]){
  const s=createSimulation({map,mode,objective:"dm",duration:120,maxHealth:100,weaponRules:"all",classes:1,special:1,abilities:true,random:rng},[]);
  const ground=s.groundAt;
  for(let i=0;i<2500;i++){
   const x=(rng()*2-1)*s.LIMIT,z=(rng()*2-1)*s.LIMIT,theta=rng()*Math.PI*2;
   const args=[x,z,Math.cos(theta),Math.sin(theta),i%2?ground(x,z)+.78:rng()*4, rng()*65];
   s.groundAt=ground;const fast=s.rayWall(...args);
   s.groundAt=(a,b)=>ground(a,b);const exact=s.rayWall(...args);
   assert.equal(fast,exact,`${map}/${mode} ray ${i}`);
  }
  s.groundAt=ground;
 }
});
