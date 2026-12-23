"use strict";
const security = require("./security.cjs");
const prices = Object.freeze([0,600,1200,2000]);
function rewardFor(sim,c) {
  if (!sim || sim.active || !c || (sim.competitive && !sim.humanMatch) || sim.elapsed < 45 ||
      ((c.participation || 0) < 15 && !c.damageDone && !c.captures)) return null;
  const highest = Math.max(...sim.cars.map(v=>v.k));
  const win = sim.mode==="ffa" ? c.k===highest : sim.scores[c.team]>sim.scores[1-c.team];
  const draw = sim.mode==="ffa" ? win && sim.cars.filter(v=>v.k===highest).length>1 : sim.scores[0]===sim.scores[1];
  const coins=Math.min(220,35+Math.floor(Math.min(300,sim.elapsed)/6)+Math.min(60,c.k*7)+Math.min(40,c.captures*12+Math.floor(c.holdTime/5))+(win&&!draw?25:draw?10:0));
  const xp=Math.min(300,45+Math.floor(sim.elapsed/3)+Math.min(80,c.k*10)+Math.min(40,c.captures*10)+(win&&!draw?30:0));
  return {coins,xp,win:win&&!draw,kills:c.k,shots:c.shotsFired,hits:c.shotsHit};
}
// Only this trusted process may call privileged RPCs. No key enters browser assets.
// Explicitly disabled if credentials are absent. No insecure client fallback.
function createEconomy({url=process.env.CC_SUPABASE_URL,key=process.env.CC_SUPABASE_SERVICE_KEY,fetcher=fetch}={}) {
  const enabled=typeof url==="string" && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) && typeof key==="string" && key.length>20;
  async function rpc(fn,args) {
    if (!enabled) throw Error("Secure progression unavailable");
    const res=await fetcher(url+"/rest/v1/rpc/"+fn,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,...(key.startsWith("sb_secret_")?{}:{Authorization:"Bearer "+key})},body:JSON.stringify(args),signal:AbortSignal.timeout(5000)});
    if (!res.ok) throw Error("Secure progression storage unavailable");
    return res.json();
  }
  async function open(token) {
    const fresh=token===undefined || token===null || token==="";
    if (!fresh && !security.profileToken(token)) throw Error("Invalid profile credential");
    const secret=fresh?security.newProfileToken():token, account=security.digest(secret);
    const profile=await rpc("cc_profile_open",{p_account:account,p_create:fresh});
    if (!profile) throw Error("Profile credential not recognized");
    return {account,profile,...(fresh?{token:secret}:{})};
  }
  async function purchase(account,style) {
    if (!Number.isInteger(style)||style<0||style>=prices.length) throw Error("Invalid vehicle");
    return rpc("cc_profile_purchase",{p_account:account,p_style:style});
  }
  async function award(account,match,result) {
    if (!result) return null;
    return rpc("cc_profile_award",{p_account:account,p_match:match,p_coins:result.coins,p_xp:result.xp,p_win:result.win,p_kills:result.kills,p_shots:result.shots,p_hits:result.hits});
  }
  return {enabled,open,purchase,award};
}
module.exports={createEconomy,rewardFor,prices};
