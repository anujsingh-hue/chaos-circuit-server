"use strict";
const weapons = {
  Blaster: {
    speed: 48,
    damage: 20,
    life: 1.25,
    delay: 0.27,
    ammo: Infinity,
    range: 16,
  },
  Rapid: {
    speed: 56,
    damage: 11,
    life: 1.25,
    delay: 0.115,
    ammo: 24,
    range: 17,
  },
  Scatter: {
    speed: 48,
    damage: 13,
    life: 1.25,
    delay: 0.65,
    ammo: 5,
    range: 6,
  },
  Rocket: { speed: 29, damage: 60, life: 2.7, delay: 0.85, ammo: 4, range: 12 },
};
// Keep normal spawns unless camped. Only consider valid team starts.
// A hidden opponent must not influence a respawn choice.
const handling = require("./handling.cjs");
function spawn(t, c, position) {
  const initial = position(c.i, c.team);
  function clearance(p) {
    let min = 18;
    for (const enemy of t.cars) {
      if (enemy === c || enemy.dead > 0 || handling.hidden(t, c, enemy))
        continue;
      const dist = Math.hypot(enemy.x - p[0], enemy.z - p[1]);
      if (dist < 3) return 0;
      if (t.enemy(c, enemy)) min = Math.min(min, dist);
    }
    return min;
  }
  let best = initial,
    score = clearance(initial);
  if (score < 12)
    for (const peer of t.cars) {
      if (peer === c || (t.mode !== "ffa" && peer.team !== c.team)) continue;
      const p = position(peer.i, c.team),
        d = clearance(p);
      if (d > score + 1) {
        score = d;
        best = p;
      }
    }
  return best;
}
function useful(t, c, f) {
  if (f.kind === "Repair") return c.hp < t.maxHealth;
  if (f.kind === "Shield") return c.shield < 4.95;
  if (weapons[f.kind])
    return c.weapon !== f.kind || c.ammo < weapons[f.kind].ammo;
  return c.defense !== f.kind || c.defAmmo < 2;
}
module.exports = { weapons, spawn, useful };
function rays(t) {
  function o(c, i, r, a, l, e) {
    let f = e;
    const endX=c+r*e,endZ=i+a*e;
    const minX=Math.min(c,endX)-1e-9,maxX=Math.max(c,endX)+1e-9;
    const minZ=Math.min(i,endZ)-1e-9,maxZ=Math.max(i,endZ)+1e-9;
    for (let u of t.obstacles) {
      if (l >= u[4] + 0.1) continue;
      const halfX=u[2]*.5+.15,halfZ=u[3]*.5+.15;
      if(u[0]+halfX<minX||u[0]-halfX>maxX||u[1]+halfZ<minZ||u[1]-halfZ>maxZ)continue;
      f = box(
        c - u[0],
        i - u[1],
        r,
        a,
        -u[2] * 0.5 - 0.15,
        u[2] * 0.5 + 0.15,
        -u[3] * 0.5 - 0.15,
        u[3] * 0.5 + 0.15,
        f,
      );
    }
    for (let u of t.ramps) {
      const extent=u.l+u.w*.5+1e-9;
      if(l>u.h+.06||u.x+extent<minX||u.x-extent>maxX||u.z+extent<minZ||u.z-extent>maxZ)continue;
      let y = t.bridgeLocal(u, c, i),
        b = r * Math.cos(u.a) - a * Math.sin(u.a),
        m = r * Math.sin(u.a) + a * Math.cos(u.a),
        w = -u.l + 2 * u.l * t.clamp((l - 0.06) / u.h, 0, 1);
      f = box(y.u, y.v, b, m, -u.w * 0.5, u.w * 0.5, w, u.l, f);
    }
    // Physical deck and columns. A ray below a deck can pass between
    // supports; a ray through a column or the deck slab cannot.
    for(const u of t.bridges||[]) {
      const extent=u.flat+u.run+u.w*.5+1;
      if(l>u.h+.08||u.x+extent<minX||u.x-extent>maxX||u.z+extent<minZ||u.z-extent>maxZ)continue;
      const loc=t.bridgeLocal(u,c,i),co=Math.cos(u.a),si=Math.sin(u.a),
        dx=r*co-a*si,dz=r*si+a*co,half=u.w*.5;
      if(l<u.h+.08) for(let side=-1;side<=1;side+=2) for(let end=-1;end<=1;end+=2) {
        const x=side*(half-.45),z=end*(u.flat-1);
        f=box(loc.u,loc.v,dx,dz,x-.55,x+.55,z-.55,z+.55,f);
      }
      // horizontal slice through thin elevated deck and sloping approach slab
      if(l>=u.h-.36&&l<=u.h+.08)
        f=box(loc.u,loc.v,dx,dz,-half,half,-u.flat,u.flat,f);
      if(l>=-.08&&l<=u.h+.08) {
        const low=u.flat+u.run*(1-t.clamp((l+.36)/u.h,0,1));
        const high=u.flat+u.run*(1-t.clamp((l-.08)/u.h,0,1));
        f=box(loc.u,loc.v,dx,dz,-half,half,low,high,f);
        f=box(loc.u,loc.v,dx,dz,-half,half,-high,-low,f);
      }
    }
    // Heightfield is smooth, so bracket intersections then refine.
    if(t.groundAt && l<4.5 && f>0 &&
       (!t.groundAt.upperBound || t.groundAt.upperBound(c,i,c+r*f,i+a*f)+1e-10>l+.025)) {
      const solid=d=>t.groundAt(c+r*d,i+a*d)>l+.025;
      if(solid(0)) f=0;
      else {
        const steps=Math.max(1,Math.ceil(f/.45)),stride=f/steps;
        for(let j=1;j<=steps;j++) if(solid(j*stride)){
          let lo=(j-1)*stride,hi=j*stride;
          for(let k=0;k<6;k++){const mid=(lo+hi)*.5;if(solid(mid))hi=mid;else lo=mid;}
          f=hi;break;
        }
      }
    }
    if (Math.abs(r) > 1e-8)
      f = Math.min(f, ((r > 0 ? t.LIMIT + 2 : -t.LIMIT - 2) - c) / r);
    if (Math.abs(a) > 1e-8)
      f = Math.min(f, ((a > 0 ? t.LIMIT + 2 : -t.LIMIT - 2) - i) / a);
    return f;
  }
  function n(c, i, r, a, l) {
    let e = l.x - c,
      f = l.z - i,
      u = e * r + f * a,
      y = e * e + f * f - u * u;
    if (y > 1.4 * 1.4 || u < -1.4) return 1 / 0;
    let b = Math.sqrt(Math.max(0, 1.4 * 1.4 - y));
    return u + b < 0 ? 1 / 0 : Math.max(0, u - b);
  }

  t.rayWall = o;
  t.rayEnemy = n;
}
// Slab intersection in local coordinates. No per-ray axis arrays.
function box(x, z, dx, dz, x0, x1, z0, z1, limit) {
  let lo = 0,
    hi = limit;
  if (Math.abs(dx) < 1e-8) {
    if (x < x0 || x > x1) return limit;
  } else {
    const a = (x0 - x) / dx,
      b = (x1 - x) / dx;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) return limit;
  }
  if (Math.abs(dz) < 1e-8) {
    if (z < z0 || z > z1) return limit;
  } else {
    const a = (z0 - z) / dz,
      b = (z1 - z) / dz;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  return lo <= hi ? lo : limit;
}
module.exports.rays = rays;

// Motion history is internal simulation state, never accepted from a client.
function remember(c) { c.prevX=c.x; c.prevY=c.y||0; c.prevZ=c.z; }
function syncSpeed(c) {
  c.speed=Math.sin(c.a||0)*(c.vx||0)+Math.cos(c.a||0)*(c.vz||0);
  c.slip=Math.cos(c.a||0)*(c.vx||0)-Math.sin(c.a||0)*(c.vz||0);
}
// First intersection of a translating point with a stationary circle in relative coordinates.
function contactTime(x,z,dx,dz,r) {
  const c=x*x+z*z-r*r;
  if(c<=0) return 0;
  const a=dx*dx+dz*dz,b=x*dx+z*dz;
  if(a<1e-12||b>=0) return Infinity;
  const d=b*b-a*c;
  if(d<0) return Infinity;
  const u=(-b-Math.sqrt(d))/a;
  return u>=0&&u<=1?u:Infinity;
}
function moveDistance(c) { return Math.hypot(c.x-(c.prevX??c.x),c.z-(c.prevZ??c.z)); }
// Intersect horizontal and vertical time intervals (not only first planar contact).
function sweptNear(c,x,z,r,y,tolerance=1.1) {
  const x0=(c.prevX??c.x)-x,z0=(c.prevZ??c.z)-z;
  const dx=c.x-x-x0,dz=c.z-z-z0, y0=(c.prevY??c.y??0)-y,dy=(c.y||0)-y-y0;
  let lo=0,hi=1;
  if(Math.abs(dy)<1e-10) { if(Math.abs(y0)>tolerance)return false; }
  else {
    const a=(-tolerance-y0)/dy,b=(tolerance-y0)/dy;
    lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
    if(lo>hi)return false;
  }
  const d2=dx*dx+dz*dz;
  const u=d2>1e-12?Math.max(lo,Math.min(hi,-(x0*dx+z0*dz)/d2)):lo;
  return (x0+dx*u)**2+(z0+dz*u)**2<=r*r;
}
function movingHit(px,pz,dx,dz,y,c,fraction=1,muzzle=0) {
  const x0=c.prevX??c.x,z0=c.prevZ??c.z, y0=c.prevY??c.y??0;
  const u=muzzle ? contactTime(px-c.x,pz-c.z,dx,dz,1.4) :
    contactTime(px-x0,pz-z0,dx-(c.x-x0)*fraction,dz-(c.z-z0)*fraction,1.4);
  return Number.isFinite(u)&&Math.abs((muzzle?(c.y||0):y0+((c.y||0)-y0)*u*fraction)+.78-y)<=1.2?u*Math.hypot(dx,dz):Infinity;
}
function interpolateHeight(c,u) { const y=c.prevY??c.y??0;return y+((c.y||0)-y)*u; }
function resolvePair(t,a,b,sweep=true,damage=true) {
  if(a.dead>0||b.dead>0) return false;
  let x=a.x-b.x,z=a.z-b.z,d2=x*x+z*z,nx,nz;
  if(!sweep&&d2>=2.3**2)return false;
  const ax=a.prevX??a.x,az=a.prevZ??a.z,bx=b.prevX??b.x,bz=b.prevZ??b.z;
  const sx=ax-bx,sz=az-bz;
  let d;
  if(d2>=2.3**2) {
    const q=sweep?contactTime(sx,sz,x-sx,z-sz,2.3):Infinity;
    if(!Number.isFinite(q)||q===0||Math.abs(interpolateHeight(a,q)-interpolateHeight(b,q))>1.1) return false;
    // Stop at the first crossing, rather than teleporting through each other.
    const rewind=(c,px,pz)=>{c.x=px+(c.x-px)*q;c.z=pz+(c.z-pz)*q;t.terrainStep(c,0);};
    rewind(a,ax,az);rewind(b,bx,bz);
    x=a.x-b.x;z=a.z-b.z;d=Math.hypot(x,z);
  } else { if(Math.abs((a.y||0)-(b.y||0))>1.1)return false; d=Math.sqrt(d2); }
  if(d>.001){nx=x/d;nz=z/d;}else{
    const rx=(a.vx||0)-(b.vx||0),rz=(a.vz||0)-(b.vz||0),rv=Math.hypot(rx,rz);
    nx=rv>1e-6?-rx/rv:(a.i<=b.i?1:-1);nz=rv>1e-6?-rz/rv:0;
  }
  if(damage) handling.collide(t,a,b,nx,nz);
  if(a.dead>0||b.dead>0) return true;
  const wa=1/handling.profile(t,a).mass,wb=1/handling.profile(t,b).mass;
  const rel=(a.vx-b.vx)*nx+(a.vz-b.vz)*nz;
  if(rel<0){
    const j=-(1+.18)*rel/(wa+wb);
    a.vx+=j*wa*nx;a.vz+=j*wa*nz;b.vx-=j*wb*nx;b.vz-=j*wb*nz;
    const tx=-nz,tz=nx,vt=(a.vx-b.vx)*tx+(a.vz-b.vz)*tz;
    const friction=t.clamp(-vt/(wa+wb),-j*.18,j*.18);
    a.vx+=friction*wa*tx;a.vz+=friction*wa*tz;b.vx-=friction*wb*tx;b.vz-=friction*wb*tz;
  }
  const overlap=Math.max(0,2.3-d)+.006;
  function shift(c,dist) {
    const x=t.clamp(c.x+nx*dist,-t.LIMIT,t.LIMIT),z=t.clamp(c.z+nz*dist,-t.LIMIT,t.LIMIT);
    if(t.vehicleBarrier(c,x,z)) return false;
    c.x=x;c.z=z;t.terrainStep(c,0);t.recoverKart(c);return true;
  }
  const aa=overlap*wa/(wa+wb),bb=overlap*wb/(wa+wb);
  if(!shift(a,aa)) shift(b,-overlap);
  else if(!shift(b,-bb)) shift(a,bb);
  syncSpeed(a);syncSpeed(b);return true;
}
function pairs(t) {
  const cars=t.cars,n=cars.length;
  // A second separation pass helps crowded pileups. Reverse order on alternate ticks.
  const reverse=(Math.round(t.elapsed*60)&1)===1;
  let contact=false;
  for(let i=0;i<n;i++) {
    const a=cars[reverse?n-1-i:i];
    for(let j=i+1;j<n;j++)
      if(resolvePair(t,a,cars[reverse?n-1-j:j],true,true))contact=true;
  }
  // If no pair changed state, a second overlap-only pass cannot find a
  // new intersection. Preserve the original order whenever contact occurred.
  if(!contact)return;
  for(let i=0;i<n;i++) {
    const a=cars[reverse?n-1-i:i];
    for(let j=i+1;j<n;j++)resolvePair(t,a,cars[reverse?n-1-j:j],false,false);
  }
}
function pad(t,c) {
  if(!(c.padCD<=0))return false;
  const x0=c.prevX??c.x,z0=c.prevZ??c.z;
  const minX=Math.min(x0,c.x)-2.400000001,maxX=Math.max(x0,c.x)+2.400000001;
  const minZ=Math.min(z0,c.z)-2.400000001,maxZ=Math.max(z0,c.z)+2.400000001;
  for(const f of t.boostPads||[]) if(f.x>=minX&&f.x<=maxX&&f.z>=minZ&&f.z<=maxZ&&sweptNear(c,f.x,f.z,2.4,t.groundAt(f.x,f.z),.8)) {
    c.padCD=4;c.driftKick=t.works&&t.time<=t.elapsed?2:1.2;c.nitro=Math.min(100,c.nitro+20);
    return true;
  }
  return false;
}
module.exports.remember=remember;
module.exports.syncSpeed=syncSpeed;
module.exports.moveDistance=moveDistance;
module.exports.sweptNear=sweptNear;
module.exports.movingHit=movingHit;
module.exports.resolvePair=resolvePair;
module.exports.pairs=pairs;
module.exports.pad=pad;
