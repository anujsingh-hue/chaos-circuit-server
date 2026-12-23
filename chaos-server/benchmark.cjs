// Reproducible headless benchmark: node --v8-pool-size=1 --max-opt=2 benchmark.cjs
// Optionally pass the directory containing a different revision's engine.cjs.
// This measures simulation and JSON encoding, not network RTT or GPU FPS.
const {performance}=require("node:perf_hooks");
const {createSimulation,K}=require(require("node:path").resolve(process.argv[2]||__dirname,"engine.cjs"));
function prng(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);}
const q=(a,p)=>a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))];
function run(mode,map,seed,humans,objective){
 let clock=0,bytes=0,packets=0;
 const r=prng(seed);Math.random=r;
 const players=Array.from({length:humans?K[mode][0]:0},(_,i)=>({id:''+i,slot:i,style:i%4,name:'P'+i,conn:{send(m){bytes+=Buffer.byteLength(JSON.stringify(m));packets++}}}));
 const s=createSimulation({map,mode,objective,difficulty:'normal',duration:180,maxHealth:100,weaponRules:'all',classes:1,special:1,abilities:true,arsenal:1,random:r,lootRandom:r},players,()=>clock);
 const ticks=[],snapshots=[];let checks=0,invalid=0;
 for(let k=0;k<3600;k++){
   clock+=1000/60;
   if(humans)for(let i=0;i<players.length;i++){
     const inp=s.remoteInputs.get(i);
     if(inp){inp.t=1;inp.s=Math.sin(k/55+i)*.7;inp.f=k%90<50;inp.b=k%240>215;inp.d=k%300<40;inp.trap=k%180===0;inp.at=clock;inp.seq=k;}
   }
   const start=performance.now();s.update(1/60);const end=performance.now();
   if(k>=600)ticks.push(end-start);
   if(humans&&k%3===0){const t=performance.now();s.broadcastState(1/20);if(k>=600)snapshots.push(performance.now()-t);}
   if(k%60===0){checks++;if(s.cars.some(c=>!Number.isFinite(c.x+c.y+c.z)))invalid++}
 }
 return {mode,map,humans,objective,seed,n:s.cars.length,elapsed:s.elapsed,mean:ticks.reduce((a,b)=>a+b,0)/ticks.length,p95:q(ticks,.95),snapshot:snapshots.length?snapshots.reduce((a,b)=>a+b,0)/snapshots.length:0,snapshotP95:snapshots.length?q(snapshots,.95):0,bytesPerMessage:packets?bytes/packets:0,checks,invalid};
}
for(const seed of [43,89])for(const [mode,map,humans,objective] of [['duel','factory',false,'dm'],['duo','factory',false,'dm'],['squad','factory',false,'dm'],['legion','factory',false,'dm'],['legion','desert',false,'dm'],['legion','ice',false,'dm'],['legion','neon',false,'dm'],['legion','factory',true,'dom'],['duo','factory',true,'dom']])console.log(JSON.stringify(run(mode,map,seed,humans,objective)));
