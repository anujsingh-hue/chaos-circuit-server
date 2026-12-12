"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {once}=require("node:events");
const {WebSocket}=require("ws");
const {createSimulation,K}=require("./engine.cjs");
test("existing arena, match-mode and objective combinations produce finite authoritative snapshots",()=>{
 let checked=0;
 for(const map of ["neon","desert","ice","factory"])for(const mode of Object.keys(K))for(const objective of mode==="ffa"?["dm"]:["dm","ctf","dom"]){
 const snapshots=[];const sim=createSimulation({map,mode,objective,duration:180,maxHealth:100,weaponRules:"all",difficulty:"normal",competitive:false},[{id:"driver",slot:0,name:"Driver",style:2,conn:{send:x=>snapshots.push(x)}}]);
 const c=sim.cars[0],x=c.x,z=c.z;
 for(let i=1;i<=120;i++){sim.remoteInputs.set(0,{t:1,s:.1,b:i>60,f:true,d:false,trap:i===1,at:performance.now(),seq:i});sim.update(1/60);sim.broadcastState(1/60)}
 assert.ok(sim.cars.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)),map+" "+mode+" "+objective);
 assert.ok(snapshots.some(v=>v.type==="state"&&v.prediction.ack>0));assert.ok(Math.hypot(c.x-x,c.z-z)>.1);checked++;
 }assert.equal(checked,52);
});
test("two real WebSocket clients play on the server; owner departure does not end match",{timeout:15000},async()=>{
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
 a.send({type:"create",name:"Owner",config:{mode:"duel",map:"factory",objective:"dm"}});
 const welcome=await a.wait(m=>m.type==="welcome");assert.equal(welcome.admin,true);
 b.send({type:"join",room:welcome.room,name:"Guest"});await b.wait(m=>m.type==="welcome");
 b.send({type:"ready",ready:true});await a.wait(m=>m.type==="roster"&&m.list.length===2&&m.list.every(p=>p.ready));
 a.send({type:"start"});const [sa,sb]=await Promise.all([a.wait(m=>m.type==="start"),b.wait(m=>m.type==="start")]);assert.notEqual(sa.slot,sb.slot);
 a.send({type:"input",seq:1,t:1,s:0,f:true});b.send({type:"input",seq:1,t:1,s:0});
 const [pa,pb]=await Promise.all([a.wait(m=>m.type==="state"&&m.prediction.ack===1),b.wait(m=>m.type==="state"&&m.prediction.ack===1)]);
 assert.equal(pa.cars.length,2);assert.equal(pb.cars.length,2);
 a.ws.close();await once(a.ws,"close");await b.wait(m=>m.type==="roster"&&m.admin===true);
 b.send({type:"input",seq:2,t:1,s:.5});const after=await b.wait(m=>m.type==="state"&&m.prediction.ack===2);
 assert.ok(after.stateSeq>pb.stateSeq);assert.equal(rooms.get(welcome.room).phase,"playing");
 b.send({type:"input",seq:1,t:-1,s:0});const later=await b.wait(m=>m.type==="state"&&m.stateSeq>after.stateSeq);assert.equal(later.prediction.ack,2);
 }finally{a?.ws.terminate();b?.ws.terminate();shutdown()}
});
