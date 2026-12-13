"use strict";
// Version 1 is negotiated for casual dedicated matches only. No per-account modifiers.
const neutral=Object.freeze({speed:1,accel:1,turn:1,grip:1,armor:1,fire:1,mass:1,ability:null});
const profiles=[
 ['Velocity',1.12,1.15,1,1.05,.92,.98,.87],
 ['Titan',.88,.85,.86,.92,1.12,1.05,1.16],
 ['Phantom',1.04,1.04,1.15,1.17,.9,1.03,.84],
 ['Beast',.98,1.1,.94,.98,1.04,.94,1.18]
].map(([name,speed,accel,turn,grip,armor,fire,mass])=>Object.freeze({name,speed,accel,turn,grip,armor,fire,mass,ability:null}));
function enabled(t){return t.role==='offline'||t.classVersion===1&&(t.cloud||t.authoritative)}
function profile(t,c){return enabled(t)&&Number.isInteger(c?.style)?profiles[c.style]||neutral:neutral}
function impact(t,a,b){return enabled(t)?2*profile(t,b).mass/(profile(t,a).mass+profile(t,b).mass):1}
function damage(t,target,attacker,base,shot){
 if(!enabled(t))return base
 return Math.max(1,Math.round(base*(shot?profile(t,attacker).fire:1)/profile(t,target).armor))
}
module.exports={profile,damage,impact,profiles:Object.freeze(profiles)};
