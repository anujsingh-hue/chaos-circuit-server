"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {once}=require("node:events");
const {WebSocket}=require("ws");
const {createSimulation,K}=require("./engine.cjs");
test("existing arena, match-mode and objective combinations produce finite authoritative snapshots",()=>{
 let checked=0;
 for(const map of ["neon","desert","ice","factory"])for(const mode of Object.keys(K))for(const objective of mode==="ffa"?["dm"]:["dm","ctf","dom"]){
 const snapshots=[];const sim=createSimulation({map,mode,objective,duration:180,maxHealth:100,weaponRules:"all",difficulty:"normal",competitive:false,abilities:true},[{id:"driver",slot:0,name:"Driver",style:2,conn:{send:x=>snapshots.push(x)}}]);
 const c=sim.cars[0],x=c.x,z=c.z;
 for(let i=1;i<=120;i++){sim.remoteInputs.set(0,{t:1,s:.1,b:i>60,f:true,d:false,trap:i===1,at:performance.now(),seq:i});sim.update(1/60);sim.broadcastState(1/60)}
 assert.ok(sim.cars.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)),map+" "+mode+" "+objective);
 assert.ok(snapshots.some(v=>v.type==="state"&&v.prediction.ack>0&&v.abilityState.length===sim.cars.length));assert.ok(Math.hypot(c.x-x,c.z-z)>.1);checked++;
 }assert.equal(checked,52);
});
test("ability charge, duration, per-driver isolation and rejection across four maps",()=>{
 for(const map of ["neon","desert","ice","factory"]){
 const sim=createSimulation({map,mode:"duel",objective:"dm",duration:180,maxHealth:100,weaponRules:"all",difficulty:"normal",competitive:false,abilities:true},[0,1].map(slot=>({id:String(slot),slot,name:"Driver"+slot,style:0,conn:{send(){}}})));
 const [a,b]=sim.cars;a.shield=b.shield=0;
 a.pendingAbility="dash";sim.update(1/60);assert.equal(a.dash,0);assert.equal(a.energy,0);
 sim.damage(b,50,a);assert.ok(Math.abs(a.energy-19)<.001);assert.equal(b.energy,0);
 a.energy=100;a.pendingAbility="dash";sim.update(1/60);assert.equal(a.energy,70);assert.ok(a.dash>0);assert.equal(b.dash,0);
 a.pendingAbility="dash";sim.update(1/60);assert.equal(a.energy,70);
 a.pendingAbility="pulse";sim.update(1/60);assert.equal(a.energy,25);assert.ok(a.pulse>0);
 b.energy=100;b.emp=1;b.pendingAbility="clock";sim.update(1/60);assert.equal(b.clock,0);assert.equal(b.energy,100);
 b.emp=0;b.pendingAbility="clock";sim.update(1/60);assert.equal(b.energy,0);assert.equal(b.clock,5);
 b.dead=2;b.pendingAbility="dash";sim.update(1/60);assert.equal(b.clock,0);assert.equal(b.dash,0);
 }
});
test("two real WebSocket clients play on the server; owner departure and authenticated reconnection preserve matches",{timeout:30000},async()=>{
 process.env.PORT="0";const {server,shutdown,rooms}=require("./server.cjs");
 if(!server.listening)await once(server,"listening");
 const url="ws://127.0.0.1:"+server.address().port+"/ws";
 function connect(){const ws=new WebSocket(url);const pending=[];let wake;
 ws.on("message",d=>{pending.push(JSON.parse(d.toString()));wake?.()});
 const wait=async predicate=>{const end=Date.now()+5000;while(Date.now()<end){
 const i=pending.findIndex(predicate);if(i>=0)return pending.splice(i,1)[0];
 await new Promise(resolve=>{const t=setTimeout(resolve,50);wake=()=>{clearTimeout(t);resolve()}});wake=null;
 }throw Error("Expected message missing: "+pending.map(m=>m.type).join(","))};
 return {ws,wait,send:m=>ws.send(JSON.stringify(m))};
 }
 let a,b;
 try{
 a=connect();b=connect();await Promise.all([a.wait(m=>m.type==="connected"),b.wait(m=>m.type==="connected")]);
 a.send({type:"create",name:"Owner",classes:1,config:{mode:"duel",map:"factory",objective:"dm"}});
 const welcome=await a.wait(m=>m.type==="welcome");assert.equal(welcome.admin,true);
 b.send({type:"join",room:welcome.room,name:"Guest"});await b.wait(m=>m.type==="welcome");
 b.send({type:"ready",ready:true});await a.wait(m=>m.type==="roster"&&m.list.length===2&&m.list.every(p=>p.ready));
 a.send({type:"start"});const [sa,sb]=await Promise.all([a.wait(m=>m.type==="start"),b.wait(m=>m.type==="start")]);assert.notEqual(sa.slot,sb.slot);assert.equal(sa.classes,0);assert.equal(sb.classes,0);
 a.send({type:"input",seq:1,t:1,s:0,f:true});b.send({type:"input",seq:1,t:1,s:0});
 const [pa,pb]=await Promise.all([a.wait(m=>m.type==="state"&&m.prediction.ack===1),b.wait(m=>m.type==="state"&&m.prediction.ack===1)]);
 assert.equal(pa.cars.length,2);assert.equal(pb.cars.length,2);
 a.ws.close();await once(a.ws,"close");await b.wait(m=>m.type==="roster"&&m.admin===true);
 b.send({type:"input",seq:2,t:1,s:.5});const after=await b.wait(m=>m.type==="state"&&m.prediction.ack===2);
 assert.ok(after.stateSeq>pb.stateSeq);assert.equal(rooms.get(welcome.room).phase,"playing");
 b.send({type:"input",seq:1,t:-1,s:0});const later=await b.wait(m=>m.type==="state"&&m.stateSeq>after.stateSeq);assert.equal(later.prediction.ack,2);

 // A new opted-in client resumes within grace, without restarting the game.
 const x=connect(),y=connect();await Promise.all([x.wait(m=>m.type==="connected"),y.wait(m=>m.type==="connected")]);
 x.send({type:"create",name:"Reconnect owner",resume:1,wire:3,classes:1,abilities:1,config:{mode:"duel",map:"neon"}});
 const wx=await x.wait(m=>m.type==="welcome");assert.equal(typeof wx.resumeToken,"string");
 y.send({type:"join",room:wx.room,name:"Reconnect guest",resume:1,wire:3,classes:1,abilities:1});await y.wait(m=>m.type==="welcome");
 y.send({type:"ready",ready:true});await x.wait(m=>m.type==="roster"&&m.list.length===2&&m.list.every(p=>p.ready));
 x.send({type:"start"});const sx=await x.wait(m=>m.type==="start");await y.wait(m=>m.type==="start");assert.equal(sx.abilities,true);assert.equal(sx.classes,1);
 const sim=rooms.get(wx.room).sim,car=sim.cars[sx.slot];car.energy=100;
 x.send({type:"ability",seq:1,action:"dash",energy:9999,slot:1-sx.slot});const ability=await y.wait(m=>m.type==="state"&&m.abilityState?.[sx.slot]?.[4]===1);assert.equal(ability.abilityState[sx.slot][0],70);assert.equal(ability.abilityState[1-sx.slot][4],0);
 x.send({type:"ability",seq:1,action:"pulse"});
 x.send({type:"input",seq:1,t:1,s:.2});const px=await x.wait(m=>m.type==="state"&&m.prediction.ack===1);
 const py=await y.wait(m=>m.type==="state"&&m.stateSeq===px.stateSeq);assert.equal(py.prediction.ack,0);assert.deepEqual(py.cars,px.cars);
 x.ws.close();await once(x.ws,"close");await y.wait(m=>m.type==="roster"&&m.list.some(p=>p.id===wx.id&&p.connected===false));
 assert.equal(rooms.get(wx.room).owner,wx.id);
 const z=connect();await z.wait(m=>m.type==="connected");
 z.send({type:"resume",room:wx.room,id:wx.id,token:"wrong"});
 await z.wait(m=>m.type==="reject");
 z.send({type:"resume",room:wx.room,id:wx.id,token:wx.resumeToken});
 const rz=await z.wait(m=>m.type==="resumed");assert.equal(rz.id,wx.id);assert.equal(rz.slot,sx.slot);assert.equal(rz.lastInput,1);assert.equal(rz.lastAbilitySeq,1);assert.equal(rz.config.abilities,true);assert.equal(rz.config.classes,1);assert.equal(rz.phase,"playing");
 z.send({type:"input",seq:2,t:1,s:-.3});const pz=await z.wait(m=>m.type==="state"&&m.prediction.ack===2);assert.ok(pz.stateSeq>px.stateSeq);assert.equal(pz.compact,3);assert.equal(typeof pz.streak,"number");
 z.send({type:"leave"});y.send({type:"leave"});z.ws.close();y.ws.close();

 }finally{a?.ws.terminate();b?.ws.terminate();shutdown()}
});

test("negotiated classes affect drivers and bots equally, with neutral legacy and competitive fallback",()=>{
 const h=require('./handling.cjs');
 function race(style,classes,competitive=false){
  const sim=createSimulation({mode:'duo',map:'neon',objective:'dm',duration:180,competitive,classes,maxHealth:100,difficulty:'normal',weaponRules:'all'},[{id:'p',name:'p',slot:0,style,conn:{send(){}}}])
  const car=sim.cars[0];car.a=0;car.vx=car.vz=0;sim.drive(car,1,0,false,1/60,false)
  assert.equal(h.profile(sim,sim.cars[1]).speed,classes&&!competitive?.88:1)
  return car.vz
 }
 assert.ok(race(0,1)>race(1,1))
 assert.equal(race(0,0),race(1,0))
 assert.equal(race(0,1,true),race(1,1,true))
 const t={classVersion:1,authoritative:true},a={style:0},b={style:1}
 assert.ok(h.damage(t,a,b,20,true)>h.damage(t,b,a,20,true))
 assert.equal(h.impact(t,a,b)+h.impact(t,b,a),2)
})
