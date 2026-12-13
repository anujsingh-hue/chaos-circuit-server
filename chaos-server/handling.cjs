"use strict";
const abilities = [
  ["Hyperdrive", "Hyper", 3, 15, "+25% speed cap · +35% acceleration"],
  ["Aegis Shield", "Aegis", 4, 22, "50% less incoming damage"],
  ["Ghost Protocol", "Ghost", 4, 20, "Cloak · attacks break it · hits reveal"],
  ["Rampage", "Ram", 4, 18, "+50% ram damage · 35% less impact damage"],
].map(([name, short, duration, cooldown, effect]) =>
  Object.freeze({ name, short, duration, cooldown, effect }),
);
const neutral = Object.freeze({
  speed: 1,
  accel: 1,
  turn: 1,
  grip: 1,
  armor: 1,
  fire: 1,
  mass: 1,
  ability: null,
});
const profiles = Object.freeze(
  [
    ["Velocity", 1.12, 1.15, 1, 1.05, 0.92, 0.98, 0.87],
    ["Titan", 0.88, 0.85, 0.86, 0.92, 1.12, 1.05, 1.16],
    ["Phantom", 1.04, 1.04, 1.15, 1.17, 0.9, 1.03, 0.84],
    ["Beast", 0.98, 1.1, 0.94, 0.98, 1.04, 0.94, 1.18],
  ].map(([name, speed, accel, turn, grip, armor, fire, mass], i) =>
    Object.freeze({
      name,
      speed,
      accel,
      turn,
      grip,
      armor,
      fire,
      mass,
      ability: abilities[i],
    }),
  ),
);
const hyper = Object.freeze({
  ...profiles[0],
  speed: profiles[0].speed * 1.25,
  accel: profiles[0].accel * 1.35,
});
function enabled(t) {
  if (t.competitive || t.matchCompetitive) return false;
  return (
    t.role === "offline" ||
    (t.classVersion === 1 && (t.cloud || t.authoritative))
  );
}
function supported(t) {
  return (
    t.overdrive &&
    enabled(t) &&
    (t.role === "offline" || t.specialVersion === 1)
  );
}
function profile(t, c) {
  if (!enabled(t) || !Number.isInteger(c?.style)) return neutral;
  if (c.style === 0 && c.specialTime > 0 && supported(t)) return hyper;
  return profiles[c.style] || neutral;
}
function canUse(t, c) {
  return (
    supported(t) &&
    !!profiles[c.style] &&
    !(
      c.dead > 0 ||
      c.emp > 0 ||
      c.specialTime > 0 ||
      c.specialCD > 0 ||
      c.dash > 0 ||
      c.pulse > 0 ||
      c.clock > 0
    )
  );
}
function interrupt(c) {
  c.specialTime = c.revealTime = 0;
  c.pendingAbility = "";
}
function attack(c) {
  if (c.style === 2 && c.specialTime > 0) interrupt(c);
}
function hidden(t, observer, c) {
  return (
    c.style === 2 &&
    c.specialTime > 0 &&
    !(c.revealTime > 0) &&
    observer &&
    t.enemy(observer, c)
  );
}
function activate(t, c) {
  if (!canUse(t, c)) return false;
  const ability = profiles[c.style].ability;
  c.specialTime = ability.duration;
  c.specialCD = ability.cooldown;
  c.abilitySerial = (c.abilitySerial || 0) + 1;
  c.lastAbility = "special";
  return true;
}
function decay(v, dt) {
  return v > dt + 1e-8 ? v - dt : 0;
}
function step(t, c, dt, action) {
  if (!supported(t)) return false;
  c.specialCD = decay(c.specialCD, dt);
  c.specialTime = decay(c.specialTime, dt);
  c.revealTime = decay(c.revealTime, dt);
  if (c.dead > 0 || c.emp > 0) {
    interrupt(c);
    return false;
  }
  return action === "special" && activate(t, c);
}
function bot(t, c, distance2) {
  if (!canUse(t, c) || c.shield > 0) return;
  if (
    [
      distance2 > 324 && c.speed > 6,
      distance2 < 256,
      distance2 < 400 && distance2 > 49,
      distance2 < 169 && c.speed > 6,
    ][c.style]
  )
    activate(t, c);
}
function impact(t, a, b) {
  return enabled(t)
    ? (2 * profile(t, b).mass) / (profile(t, a).mass + profile(t, b).mass)
    : 1;
}
function damage(t, target, attacker, base, shot, ram = false) {
  if (!enabled(t)) return base;
  let value =
    (base * (shot ? profile(t, attacker).fire : 1)) / profile(t, target).armor;
  if (supported(t)) {
    if (target.style === 1 && target.specialTime > 0) value *= 0.5;
    if (target.style === 2 && target.specialTime > 0) target.revealTime = 0.65;
    if (ram && target.style === 3 && target.specialTime > 0) value *= 0.65;
    if (ram && attacker.style === 3 && attacker.specialTime > 0) value *= 1.5;
  }
  return Math.max(1, Math.round(value));
}
// Project approach speed onto the collision normal. Scrapes, allies and sustained contact do not score.
function collide(t, a, b, nx, nz) {
  if (!supported(t) || !t.enemy(a, b) || a.shield > 0 || b.shield > 0) return;
  const u = -(a.vx * nx + a.vz * nz),
    v = b.vx * nx + b.vz * nz;
  if (!(u + v > 9 && Math.max(u, v) > 7)) return;
  const key = Math.min(a.i, b.i) * 16 + Math.max(a.i, b.i);
  const pairs = (t.ramPairs ??= new Map());
  if (t.elapsed < (pairs.get(key) || 0)) return;
  pairs.set(key, t.elapsed + 0.85);
  const attacker = u >= v ? a : b,
    target = attacker === a ? b : a;
  t.damage(
    target,
    Math.min(18, Math.round((u + v - 7) * 1.25)),
    attacker,
    false,
    true,
  );
}
module.exports = {
  profile,
  damage,
  impact,
  profiles,
  step,
  canUse,
  hidden,
  bot,
  attack,
  interrupt,
  collide,
  supported,
  decay,
};
