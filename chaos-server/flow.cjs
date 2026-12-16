"use strict";
// The echo is a delivery hint only. It can only slow its own socket.
// A steady long RTT advances the echo normally. Require fresh inputs
// carrying the same echo before considering a downstream stall.
function feedback(p, seq, now) {
  if (!Number.isSafeInteger(seq) || seq < 1 || seq > p.lastWorld) return;
  if (!p.echo || seq > p.echo) {
    p.echo = seq;
    p.progressAt = now;
  } else if (
    seq === p.echo &&
    now - p.progressAt >= 220 &&
    p.lastWorld - seq >= 4 &&
    now - p.inputAt < 180
  ) {
    p.slowUntil = now + 250;
  }
  p.inputAt = now;
}
function skip(p, bytes, now) {
  // About 150 ms of unsent world states at 20 Hz. No throttling
  // of controls, terminal snapshots or reliable room messages.
  const size = Math.max(1024, Math.min(8192, p.worldBytes || 2048));
  if (bytes >= size) p.slowUntil = now + 350;
  return (
    bytes >= size * 3 ||
    (p.resumeEnabled && now < p.slowUntil && now - p.lastStateAt < 95)
  );
}
function reset(p) {
  p.lastWorld =
    p.echo =
    p.inputAt =
    p.progressAt =
    p.lastStateAt =
    p.slowUntil =
    p.worldBytes =
      0;
}
module.exports = { feedback, skip, reset };
